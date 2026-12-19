import { NextResponse } from 'next/server'
import { withUser } from '@/features/workout/lib/api'
import { ownerKey } from '@/features/workout/lib/auth'

export const dynamic = 'force-dynamic'

// The workout and game clients only need an opaque identifier for local storage.
export function GET() {
  return withUser(async (user) =>
    NextResponse.json({ owner: ownerKey(user) }, { headers: { 'Cache-Control': 'private, no-store' } })
  )
}
