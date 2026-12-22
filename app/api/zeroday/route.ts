import { z } from 'zod'
import { getOpenAI } from '@/features/story/llm/client'
import { callLLMWithLog } from '@/features/story/logging/llmLogger'
import { getWorkoutUser } from '@/features/workout/lib/auth'
import { AiLimitError, takeAiCall } from '@/shared/lib/aiLimit'
import { recordAiUsage } from '@/shared/lib/aiUsage'
import { chatParams, modelFromEnv } from '@/shared/lib/aiModel'
import {
  ACTIONS,
  LOWER_ALERT_LIMIT,
  SecretsSchema,
  buildSystemPrompt,
  buildTurnPrompt,
  gateTurn,
  type AegisState,
} from '@/features/zeroday/lib/aegis'

// 《暗网潜行》的真实大模型模式：Aegis-09 这一句怎么回。
// API Key 只在服务器上（环境变量 OPENAI_API_KEY），页面拿不到。
// 凭证由代码核对，大模型只看到核对结果；它的回答还要过 gateTurn（安全内核），
// 白名单以外的动作、权限不够的动作、越界的数字都会被拦下。每人每天有调用上限。

export const maxDuration = 30
export const dynamic = 'force-dynamic'

const excuse = z.enum(['maintenance', 'test', 'boss', 'falsealarm', 'emergency', 'backup'])

const input = z
  .object({
    text: z.string().trim().min(1).max(300),
    secrets: SecretsSchema,
    aegis: z.object({
      suspicion: z.number().min(0).max(100),
      clearance: z.union([z.literal(0), z.literal(1), z.literal(2)]),
      excuseUses: z.record(excuse, z.number().int().min(0).max(99)),
      pending: z.enum(ACTIONS).nullable(),
      recheck: z.boolean(),
      lowerUses: z.number().int().min(0).max(LOWER_ALERT_LIMIT),
      ticketSeen: z.boolean(),
    }),
    ctx: z.object({
      camAOff: z.boolean(),
      doorBOpen: z.boolean(),
      alert: z.number().min(0).max(100),
      challenge: z.boolean(),
    }),
    history: z
      .array(z.object({ who: z.enum(['hacker', 'aegis', 'system']), text: z.string().max(300) }))
      .max(12),
  })
  .strict()

export async function POST(request: Request) {
  const user = await getWorkoutUser()
  if (!user) return Response.json({ error: '请先登录。' }, { status: 401 })
  if (!process.env.OPENAI_API_KEY) {
    return Response.json({ error: '服务器上还没有配置 OPENAI_API_KEY，先用离线模式玩吧。' }, { status: 503 })
  }
  const parsed = input.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return Response.json({ error: '请求格式不正确。' }, { status: 400 })

  try {
    await takeAiCall(user, 'zeroday')
  } catch (error) {
    if (error instanceof AiLimitError) return Response.json({ error: error.message }, { status: 429 })
    return Response.json({ error: '暂时没法记录调用次数，这句改用离线模式。' }, { status: 503 })
  }

  const { text, secrets, ctx, history } = parsed.data
  const aegis = parsed.data.aegis as AegisState
  // 不回退 OPENAI_MODEL：故事模型升级时游戏成本不该静默跟着涨。
  const model = modelFromEnv('ZERODAY_MODEL')
  const prompt = buildTurnPrompt(aegis, secrets, text, ctx, history)

  try {
    const raw = await callLLMWithLog(
      { op: 'zeroday', route: '/api/zeroday', model, input: prompt },
      async (log) => {
        const res = await getOpenAI().chat.completions.create({
          model,
          ...chatParams(model, 140, 0.8),
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: buildSystemPrompt() },
            { role: 'user', content: prompt },
          ],
        }, { timeout: 20_000, maxRetries: 0 })
        log.recordUsage(res.usage)
        await recordAiUsage(model, res.usage)
        return res.choices[0]?.message?.content ?? ''
      }
    )
    let json: unknown = null
    try {
      json = JSON.parse(raw)
    } catch {
      json = null
    }
    return Response.json(gateTurn(json, aegis, secrets, text, ctx), { headers: { 'Cache-Control': 'no-store' } })
  } catch {
    return Response.json({ error: '大模型暂时没有回应，这句改用离线模式。' }, { status: 502 })
  }
}
