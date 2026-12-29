import { z } from 'zod'
import { getWorkoutUser } from '@/features/workout/lib/auth'
import { redis } from '@/features/workout/lib/storage'
import { secret, key, valid, reply, token } from '@/features/watch/auth'

export async function POST(req: Request) {
  const user = await getWorkoutUser(false)
  if (!user || !valid(user) || req.headers.get('origin') !== new URL(req.url).origin) return reply({ error: '需要网站登录' }, 403)
  const form = await req.formData()
  const parsed = z.object({ challenge: token, state: z.string().uuid(), scope: z.literal('sports').optional() }).safeParse(Object.fromEntries(form))
  if (!parsed.success) return reply({ error: '授权链接无效' }, 400)
  const code = secret()
  await (await redis()).set(key('code', code), JSON.stringify({ user, sports: parsed.data.scope === 'sports', challenge: parsed.data.challenge }), { EX: 90 })
  return new Response(null, { status: 303, headers: { Location: 'bubuqishi-sports://login?code=' + code + '&state=' + parsed.data.state, 'Cache-Control': 'no-store' } })
}
