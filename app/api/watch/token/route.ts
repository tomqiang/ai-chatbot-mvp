import { z } from 'zod'
import { redis } from '@/features/workout/lib/storage'
import { token, reply, digest, grant, secret, key, valid } from '@/features/watch/auth'

const request = z.union([z.object({ code: token, verifier: token }), z.object({ refresh: token, revoke: z.boolean().optional() })])
export async function POST(req: Request) {
  const input = request.safeParse(await req.json().catch(() => null))
  if (!input.success) return reply({ error: '无效授权' }, 400)
  const data = input.data
  const db = await redis()
  const raw = await db.getDel('code' in data ? key('code', data.code) : key('refresh', data.refresh))
  if (!raw) return reply({ error: '请重新登录' }, 401)
  const saved = JSON.parse(raw)
  if ('code' in data) {
    if (digest(data.verifier) !== saved.challenge) return reply({ error: '授权不匹配' }, 401)
  } else {
    await db.del(saved.access)
    if (data.revoke) {
      if (saved.webHandle) await db.del(key('web', saved.webHandle))
      return reply({ revoked: true })
    }
  }
  if (!valid(saved.user)) return reply({ error: '请重新登录' }, 401)
  // Scope comes only from the system-browser consent, never from the exchange body.
  const handle = 'code' in data ? (saved.sports ? secret() : undefined) : saved.webHandle
  return reply(await grant(saved.user, handle))
}
