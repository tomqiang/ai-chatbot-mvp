import { NextResponse } from 'next/server'
import { getWorkoutUser, ownerKey } from '@/features/workout/lib/auth'
import { redis } from '@/features/workout/lib/storage'
import { buildFiles } from '@/features/overview/export/build'
import { collect, diaryPhotos } from '@/features/overview/export/collect'
import { zip } from '@/features/overview/export/zip'
import { laDate } from '@/shared/lib/laDate'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const WAIT = 20 // 秒。导一次要把每个 app 都读一遍，别连着点

// 导出自己的数据。GET /api/overview/export?part=all|json|photos
export async function GET(request: Request) {
  const user = await getWorkoutUser()
  if (!user) return NextResponse.json({ error: '请先登录。' }, { status: 401 })
  const part = new URL(request.url).searchParams.get('part') ?? 'all'
  if (!['all', 'json', 'photos'].includes(part)) return NextResponse.json({ error: '没有这一种导出。' }, { status: 400 })
  try {
    const free = await (await redis()).set(`overview:export:${ownerKey(user)}:${part}`, '1', { NX: true, EX: WAIT })
    if (!free) return NextResponse.json({ error: `刚导出过一次，等 ${WAIT} 秒再点。` }, { status: 429 })

    const day = laDate()
    const send = (body: ReadableStream<Uint8Array>, name: string, type: string) =>
      new Response(body, {
        headers: {
          'Content-Type': type,
          'Content-Disposition': `attachment; filename="bubuqishi-${day}${name}"; filename*=UTF-8''bubuqishi-${day}${encodeURIComponent(name)}`,
          'Cache-Control': 'private, no-store',
        },
      })
    if (part === 'photos') return send(stream(zip(diaryPhotos(user))), '-photos.zip', 'application/zip')
    const data = await collect(user)
    if (part === 'json') {
      const text = new TextEncoder().encode(JSON.stringify(data, null, 2))
      return send(stream((async function* () { yield text })()), '.json', 'application/json; charset=utf-8')
    }
    return send(stream(zip(buildFiles(data))), '.zip', 'application/zip')
  } catch (error) {
    console.error('导出失败:', error)
    return NextResponse.json({ error: '暂时导不出来，数据都还在，过一会儿再试。' }, { status: 503 })
  }
}

// 一边做一边发：不用等整包做好，也不受一次返回大小的限制
function stream(parts: AsyncGenerator<Uint8Array>): ReadableStream<Uint8Array> {
  return new ReadableStream({
    async pull(controller) {
      try {
        const { done, value } = await parts.next()
        if (done) controller.close()
        else controller.enqueue(value)
      } catch (error) {
        controller.error(error)
      }
    },
    async cancel() {
      await parts.return(undefined)
    },
  })
}
