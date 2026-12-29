import { runBackup } from '@/features/backup/run'
import { secretsMatch } from '@/shared/lib/secrets'

export const dynamic = 'force-dynamic'
export const maxDuration = 300

// 每晚由 Vercel 的定时任务叫一次，GitHub 的定时任务一天再来几次，补没成的那次。
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET?.trim()
  if (!secret || !secretsMatch(request.headers.get('authorization'), 'Bearer ' + secret)) {
    return Response.json({ error: '没有权限。' }, { status: 401 })
  }
  try {
    const result = await runBackup()
    return Response.json({ result }, { status: result === 'failed' ? 503 : 200 })
  } catch (error) {
    console.error('自动备份没跑起来:', error)
    return Response.json({ result: 'failed' }, { status: 503 })
  }
}
