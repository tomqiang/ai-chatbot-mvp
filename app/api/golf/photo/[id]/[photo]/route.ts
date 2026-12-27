import { NextResponse } from 'next/server'
import { withUser } from '@/features/workout/lib/api'
import { openPhoto } from '@/features/golf/lib/storage'

export const dynamic = 'force-dynamic'

// 日记里的照片，只给存它的人看。
export async function GET(request: Request, { params }: { params: { id: string; photo: string } }) {
  return withUser(async (user) => {
    const result = await openPhoto(user, params.id, params.photo, request.headers.get('if-none-match') ?? undefined)
    if (!result) return NextResponse.json({ error: '照片找不到了。' }, { status: 404 })
    // 照片存好就不会变，换照片会换地址
    const headers = { ETag: result.blob.etag, 'Cache-Control': 'private, max-age=604800' }
    if (result.statusCode === 304) return new NextResponse(null, { status: 304, headers })
    return new NextResponse(result.stream, {
      headers: { ...headers, 'Content-Type': 'image/jpeg', 'X-Content-Type-Options': 'nosniff' },
    })
  })
}
