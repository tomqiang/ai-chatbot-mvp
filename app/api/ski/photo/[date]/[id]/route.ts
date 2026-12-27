import { NextResponse } from 'next/server'
import { openPhoto } from '@/features/ski/lib/storage'
import { withUser } from '@/features/workout/lib/api'

export const dynamic = 'force-dynamic'

// 滑雪日记里的照片，只给存它的人看。
export async function GET(request: Request, { params }: { params: { date: string; id: string } }) {
  return withUser(async (user) => {
    const result = await openPhoto(user, params.date, params.id, request.headers.get('if-none-match') ?? undefined)
    if (!result) return NextResponse.json({ error: '照片找不到了。' }, { status: 404 })
    const headers = { ETag: result.blob.etag, 'Cache-Control': 'private, max-age=604800' }
    if (result.statusCode === 304) return new NextResponse(null, { status: 304, headers })
    return new NextResponse(result.stream, { headers: { ...headers, 'Content-Type': 'image/jpeg', 'X-Content-Type-Options': 'nosniff' } })
  })
}
