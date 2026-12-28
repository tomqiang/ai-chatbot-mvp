import { NextRequest, NextResponse } from 'next/server'
import { getStoryMeta, renameStory } from '@/app/lib/storyState'
import { MAX_TITLE } from '@/features/story/lib/kvStorage'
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
        { error: '这个故事找不到了。' },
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

// 起名字：{ title }，空的就是去掉名字
export async function PATCH(request: NextRequest, { params }: { params: { storyId: string } }) {
  if (!(await getWorkoutUser())) return NextResponse.json({ error: '请先登录。' }, { status: 401 })
  const body = await request.json().catch(() => null)
  const title = typeof body?.title === 'string' ? body.title.trim() : null
  if (title === null || title.length > MAX_TITLE) return NextResponse.json({ error: `名字最多 ${MAX_TITLE} 个字。` }, { status: 400 })
  try {
    if (!(await getStoryMeta(params.storyId))) return NextResponse.json({ error: '这个故事找不到了。' }, { status: 404 })
    await renameStory(params.storyId, title)
    return NextResponse.json({ title })
  } catch (error) {
    console.error('Error renaming story:', error)
    return NextResponse.json({ error: '名字没存上，请稍后重试。' }, { status: 500 })
  }
}
