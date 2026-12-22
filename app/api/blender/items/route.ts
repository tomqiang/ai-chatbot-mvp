import { NextResponse } from 'next/server'
import { withLibrary } from '@/features/blender/lib/api'
import { Change } from '@/features/blender/lib/library'
import { changeLibrary, getUsage, listAssets } from '@/features/blender/lib/store'

export const dynamic = 'force-dynamic'

// Blender 素材库，按登录的 Google 账号分开存。
export async function GET() {
  return withLibrary(async (user) => {
    const [assets, usage] = await Promise.all([listAssets(user), getUsage()])
    return NextResponse.json({ assets, usage })
  })
}

export async function POST(request: Request) {
  return withLibrary(async (user) => {
    const change = Change.parse(await request.json().catch(() => null))
    return NextResponse.json(await changeLibrary(user, change))
  })
}
