import { NextResponse } from 'next/server'
import { getWorkoutUser } from '@/features/workout/lib/auth'
import { readReport } from '@/features/overview/resourceStore'

export const dynamic = 'force-dynamic'

// 全站资源的总用量。受邀的人都能看，里面没有按人分的数。
export async function GET() {
  if (!(await getWorkoutUser())) return NextResponse.json({ error: '请先登录。' }, { status: 401 })
  return NextResponse.json(await readReport(), { headers: { 'Cache-Control': 'private, no-store' } })
}
