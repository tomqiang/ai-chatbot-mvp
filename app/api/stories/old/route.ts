import { NextResponse } from 'next/server'
import { getWorkoutUser, ownerKey } from '@/features/workout/lib/auth'
import { listOldStories, takeOldStories } from '@/features/story/lib/oldStories'

export const dynamic = 'force-dynamic'

const signIn = () => NextResponse.json({ error: '请先登录。' }, { status: 401 })
const failed = (error: unknown) => {
  console.error('Old stories:', error)
  return NextResponse.json({ error: '暂时连不上故事库，旧故事都还在，请稍后重试。' }, { status: 500 })
}

export async function GET() {
  const user = await getWorkoutUser()
  if (!user) return signIn()
  try {
    return NextResponse.json({ stories: await listOldStories(ownerKey(user)) })
  } catch (error) {
    return failed(error)
  }
}

export async function POST() {
  const user = await getWorkoutUser()
  if (!user) return signIn()
  try {
    const added = await takeOldStories(ownerKey(user))
    if (added === null) return NextResponse.json({ error: '这些旧故事已经放进另一个账号了。' }, { status: 409 })
    return NextResponse.json({ added })
  } catch (error) {
    return failed(error)
  }
}
