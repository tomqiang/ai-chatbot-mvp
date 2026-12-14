import { NextResponse } from 'next/server'
import { withUser } from '@/features/workout/lib/api'
import { readPhoto } from '@/features/workout/lib/photos'
import { getEntry } from '@/features/workout/lib/storage'

export const dynamic = 'force-dynamic'

// The route photo of one entry, only for the person who saved it.
export async function GET(request: Request, { params }: { params: { id: string } }) {
  return withUser(async (user) => {
    const entry = await getEntry(user, params.id)
    if (!entry?.photo) return NextResponse.json({ error: '没有照片。' }, { status: 404 })
    const result = await readPhoto(entry.photo, request.headers.get('if-none-match') ?? undefined)
    if (!result) return NextResponse.json({ error: '照片找不到了。' }, { status: 404 })
    if (result.statusCode === 304) {
      return new NextResponse(null, { status: 304, headers: { ETag: result.blob.etag, 'Cache-Control': 'private, no-cache' } })
    }
    return new NextResponse(result.stream, {
      headers: {
        'Content-Type': result.blob.contentType ?? 'image/jpeg',
        'X-Content-Type-Options': 'nosniff',
        ETag: result.blob.etag,
        'Cache-Control': 'private, no-cache',
      },
    })
  })
}
