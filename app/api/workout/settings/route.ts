import { NextResponse } from 'next/server'
import { withUser } from '@/features/workout/lib/api'
import { ownerKey } from '@/features/workout/lib/auth'
import { Settings } from '@/features/workout/lib/schema'
import { getSettings, saveSettings } from '@/features/workout/lib/storage'

export const dynamic = 'force-dynamic'

export async function GET() {
  return withUser(async (user) => NextResponse.json({ ...await getSettings(user), owner: ownerKey(user) }))
}

export async function PUT(request: Request) {
  return withUser(async (user) => {
    const settings = Settings.parse(await request.json().catch(() => null))
    await saveSettings(user, settings)
    return NextResponse.json(settings)
  })
}
