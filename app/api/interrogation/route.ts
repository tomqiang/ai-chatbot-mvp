import { z } from 'zod'
import { getOpenAI } from '@/features/story/llm/client'
import { callLLMWithLog } from '@/features/story/logging/llmLogger'
import { getWorkoutUser } from '@/features/workout/lib/auth'
import { AiLimitError, takeAiCall } from '@/shared/lib/aiLimit'
import { recordAiUsage } from '@/shared/lib/aiUsage'
import { chatParams, modelFromEnv } from '@/shared/lib/aiModel'
import {
  MAX_TURNS,
  buildSystemPrompt,
  buildTurnPrompt,
  enforceTruthLock,
  type GameState,
  type Question,
} from '@/features/interrogation/lib/engine'

// 《双人审讯室》的真实大模型模式：老陈这一回合的回答。
// API Key 只在服务器上（环境变量 OPENAI_API_KEY），页面拿不到。
// 不管模型说什么，回答都要经过 enforceTruthLock，真相和线索门控由游戏规则决定。

export const maxDuration = 30

const role = z.enum(['A', 'B'])
const clue = z.enum(['clue_watch', 'clue_mud'])
const emotion = z.enum(['calm', 'nervous', 'angry', 'broken'])

const input = z
  .object({
    question: z.object({
      role,
      text: z.string().trim().min(1).max(200),
      evidenceId: z.string().max(40).nullable().optional(),
    }),
    state: z.object({
      turn: z.number().int().min(0).max(MAX_TURNS - 1),
      stress: z.number().int().min(0).max(100),
      unlocked: z.array(clue).max(2),
      lastRole: role.nullable(),
      log: z
        .array(
          z.object({
            id: z.number().int(),
            who: z.enum(['A', 'B', 'suspect']),
            text: z.string().max(400),
            evidenceId: z.string().max(40).nullable().optional(),
            emotion: emotion.optional(),
          })
        )
        .max(12),
    }),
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
    await takeAiCall(user, 'interrogation')
  } catch (error) {
    if (error instanceof AiLimitError) return Response.json({ error: error.message }, { status: 429 })
    return Response.json({ error: '暂时没法记录调用次数，这一回合改用离线模式。' }, { status: 503 })
  }

  const { question, state: s } = parsed.data
  const state: GameState = {
    turn: s.turn,
    stress: s.stress,
    emotion: 'calm',
    unlocked: [...new Set(s.unlocked)],
    status: 'playing',
    speaker: question.role,
    lastRole: s.lastRole,
    log: s.log,
    memo: [],
    nextId: 0,
  }
  const q: Question = question
  // 不回退 OPENAI_MODEL：故事模型升级时游戏成本不该静默跟着涨。
  const model = modelFromEnv('INTERROGATION_MODEL')
  const system = buildSystemPrompt(state, q)
  const prompt = buildTurnPrompt(state, q)

  try {
    const raw = await callLLMWithLog(
      { op: 'interrogation', route: '/api/interrogation', model, input: prompt },
      async (log) => {
        const res = await getOpenAI().chat.completions.create({
          model,
          ...chatParams(model, 180, 0.8),
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: system },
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
    return Response.json({ turn: enforceTruthLock(json, state, q) }, { headers: { 'Cache-Control': 'no-store' } })
  } catch {
    return Response.json({ error: '大模型暂时没有回应，这一回合改用离线模式。' }, { status: 502 })
  }
}
