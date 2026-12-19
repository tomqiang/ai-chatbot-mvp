import { timingSafeEqual } from 'node:crypto'
import { runNight } from '@/features/adventure/store'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET?.trim()
  const auth = Buffer.from(request.headers.get('authorization') ?? '')
  const expected = Buffer.from('Bearer ' + secret)
  if (!secret || auth.length !== expected.length || !timingSafeEqual(auth, expected)) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 })
  }
  // Use only currently invited accounts which have opened the diary.
  const users = new Set(
    (process.env.WEBSITE_LAB_ALLOWED_EMAILS ?? '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  )
  const now = new Date()
  const results = await Promise.allSettled([...users].map((user) => runNight(user, now)))
  const failed = results.filter((r) => r.status === 'rejected').length
  const written = results.filter((r) => r.status === 'fulfilled' && r.value === 'written').length
  return Response.json({ written, failed }, { status: failed ? 503 : 200 })
}
