import { z } from 'zod'
import { identity, reply } from '@/features/watch/auth'
import { HistoryRequest, syncHistory } from '@/features/watch/history'
import { Conflict } from '@/features/watch/model'
import { ownerKey } from '@/features/workout/lib/auth'

// Bearer only. This route cannot choose an account or access browser-only watch receipts.
export async function POST(request: Request) {
  const user = await identity(request)
  if (!user) return reply({ error: '请重新登录' }, 401)
  if (Number(request.headers.get('content-length')) > 300_000) return reply({ error: '请求过大' }, 413)
  const body = HistoryRequest.safeParse(await request.json().catch(() => null))
  if (!body.success || body.data.owner !== ownerKey(user)) return reply({ error: '请核对账号和记录' }, 422)
  try {
    return reply(await syncHistory(user, body.data))
  } catch (error) {
    if (error instanceof Conflict || error instanceof z.ZodError) return reply({ error: '记录已更改，请核对' }, 409)
    return reply({ error: '稍后重试' }, 503)
  }
}
