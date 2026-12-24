import { badRequest, withUser } from '@/features/workout/lib/api'
import { db, privateDb } from '@/shared/online/redis'
import { isId, seatOf, stream } from '@/shared/online/room'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 60

// 双人游戏：搭档的消息从这里一条条推下来（Server-Sent Events）。
export async function GET(request: Request) {
  return withUser(async () => {
    const q = new URL(request.url).searchParams
    const client = q.get('client')
    const id = q.get('room')
    if (!isId(client) || !isId(id)) return badRequest('房间编号不对。')
    const seat = await seatOf(db, id, client)
    if (seat === null) return new Response(null, { status: 404 })
    const reader = await privateDb()
    const stop = new AbortController()
    const quit = () => {
      stop.abort()
      reader.close()
    }
    request.signal.addEventListener('abort', quit)
    const text = new TextEncoder()
    const body = new ReadableStream<Uint8Array>({
      async start(out) {
        try {
          await stream(reader, id, seat, {
            after: q.get('after') ?? '0-0',
            signal: stop.signal,
            send(event, data, entry) {
              out.enqueue(text.encode(`${entry ? `id: ${entry}\n` : ''}event: ${event}\ndata: ${data}\n\n`))
            },
          })
        } catch (error) {
          if (!stop.signal.aborted) console.error('Online stream error:', error instanceof Error ? error.message : error)
        } finally {
          quit()
          try {
            out.close()
          } catch {
            // 对方已经关了
          }
        }
      },
      cancel: quit,
    })
    return new Response(body, {
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'private, no-cache, no-transform',
        'X-Accel-Buffering': 'no',
      },
    })
  })
}
