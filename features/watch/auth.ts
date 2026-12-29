import { createHash, randomBytes } from 'node:crypto'
import { NextResponse } from 'next/server'
import { isAllowedEmail, isAuthConfigured } from '@/features/website-lab/auth/access'
import { ownerKey } from '@/features/workout/lib/auth'
import { redis } from '@/features/workout/lib/storage'
import { sportsTicket } from './web'
import { z } from 'zod'

export const reply = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } })
export const secret = () => randomBytes(32).toString('hex')
export const digest = (s: string) => createHash('sha256').update(s).digest('hex')
export const valid = (user: string) => isAuthConfigured() && isAllowedEmail(user)
export const key = (kind: string, token: string) => 'watch:' + kind + ':' + digest(token)
export const token = z.string().regex(/^[a-f0-9]{64}$/)
export async function grant(user: string, webHandle?: string) {
  const access = secret(), refresh = secret()
  const web = webHandle ? await sportsTicket(webHandle) : undefined
  const tx = (await redis()).multi()
    .set(key('access', access), user, { EX: 900 })
    .set(key('refresh', refresh), JSON.stringify({ user, webHandle, access: key('access', access) }), { EX: 30 * 86400 })
  if (webHandle) tx.set(key('web', webHandle), user, { EX: 30 * 86400 })
  await tx.exec()
  return { access, refresh, web, owner: ownerKey(user) }
}
export async function identity(req: Request) {
  const match = /^Bearer ([a-f0-9]{64})$/.exec(req.headers.get('authorization') ?? '')
  if (!match || !isAuthConfigured()) return null
  const user = await (await redis()).get(key('access', match[1]))
  return user && valid(user) ? user : null
}
