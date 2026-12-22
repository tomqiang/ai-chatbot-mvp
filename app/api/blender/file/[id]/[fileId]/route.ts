import { NextResponse } from 'next/server'
import { withLibrary } from '@/features/blender/lib/api'
import { downloadLink } from '@/features/blender/lib/store'

export const dynamic = 'force-dynamic'

export async function GET(_request: Request, { params }: { params: { id: string; fileId: string } }) {
  return withLibrary(async (user) => NextResponse.json({ url: await downloadLink(user, params.id, params.fileId) }))
}
