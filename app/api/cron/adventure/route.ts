import { timingSafeEqual } from 'node:crypto'
import { runNight } from '@/features/adventure/store'
import { recordFilesDaily } from '@/features/overview/resourceStore'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET?.trim()
  const auth = Buffer.from(request.headers.get('authorization') ?? '')
  const expected = Buffer.from('Bearer ' + secret)
  if (!secret || auth.length !== expected.length || !timingSafeEqual(auth, expected)) {
    return Response.json({ error: '没有权限。' }, { status: 401 })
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
  // 顺便每天记一次文件占了多少空间，应用总览画走势要用。记不上不影响日记。
  await recordFilesDaily(now).catch((error) => console.error('记录文件空间失败:', error))
  return Response.json({ written, failed }, { status: failed ? 503 : 200 })
}
