import { NextRequest, NextResponse } from 'next/server'
import { getStoryMeta } from '@/app/lib/storyState'
import { getWorkoutUser } from '@/features/workout/lib/auth'

export async function GET(
  request: NextRequest,
  { params }: { params: { storyId: string } }
) {
  if (!(await getWorkoutUser())) return NextResponse.json({ error: '请先登录。' }, { status: 401 })
  try {
    const { storyId } = params
    const meta = await getStoryMeta(storyId)
    
    if (!meta) {
      return NextResponse.json(
        { error: 'Story not found' },
        { status: 404 }
      )
    }

    return NextResponse.json(meta)
  } catch (error) {
    console.error('Error loading story meta:', error)
    return NextResponse.json(
      { error: '暂时读不到这个故事，内容还在，请稍后重试。' },
      { status: 500 }
    )
  }
}
