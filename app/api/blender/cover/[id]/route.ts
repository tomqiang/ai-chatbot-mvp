import { NextResponse } from 'next/server'
import { withLibrary } from '@/features/blender/lib/api'
import { readCover } from '@/features/blender/lib/store'

export const dynamic = 'force-dynamic'

// The address carries the cover's version, so the browser can keep it for good.
export async function GET(_request: Request, { params }: { params: { id: string } }) {
  return withLibrary(async (user) => {
    const cover = await readCover(user, params.id)
    if (!cover) return NextResponse.json({ error: '没有封面。' }, { status: 404 })
    return new NextResponse(new Uint8Array(cover), {
      headers: { 'Content-Type': 'image/jpeg', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, max-age=31536000, immutable' },
    })
  })
}
