import { NextResponse } from 'next/server'
import { withUser } from '@/features/workout/lib/api'
import { readPhoto } from '@/features/workout/lib/photos'
import { getLine } from '@/features/climb/lib/storage'

export const dynamic = 'force-dynamic'

// 一条线的墙面照片，只给存它的人看。
export async function GET(request: Request, { params }: { params: { id: string } }) {
  return withUser(async (user) => {
    const line = await getLine(user, params.id)
    const result = line?.photo && (await readPhoto(line.photo, request.headers.get('if-none-match') ?? undefined))
    if (!result) return NextResponse.json({ error: '照片找不到了。' }, { status: 404 })
    const headers = { ETag: result.blob.etag, 'Cache-Control': 'private, no-cache' }
    if (result.statusCode === 304) return new NextResponse(null, { status: 304, headers })
    return new NextResponse(result.stream, {
      headers: { ...headers, 'Content-Type': 'image/jpeg', 'X-Content-Type-Options': 'nosniff' },
    })
  })
}
