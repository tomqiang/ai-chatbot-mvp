import { NextResponse } from 'next/server'
import { listStories } from '@/app/lib/storyState'
import { getWorkoutUser } from '@/features/workout/lib/auth'

// Without this, Next.js treats this GET handler as static (it reads no
// request data) and freezes the story list at build time, so stories created
// after a deploy never showed up in the library.
export const dynamic = 'force-dynamic'

export async function GET() {
  if (!(await getWorkoutUser())) return NextResponse.json({ error: '请先登录。' }, { status: 401 })
  try {
    const stories = await listStories()
    return NextResponse.json({ stories })
  } catch (error) {
    console.error('Error loading stories:', error)
    return NextResponse.json(
      { error: '暂时连不上故事库，故事都还在，请稍后重试。' },
      { status: 500 }
    )
  }
}
