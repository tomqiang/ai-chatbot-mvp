import { NextResponse } from 'next/server'
import { listStories } from '@/app/lib/storyState'

// Without this, Next.js treats this GET handler as static (it reads no
// request data) and freezes the story list at build time, so stories created
// after a deploy never showed up in the library.
export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const stories = await listStories()
    return NextResponse.json({ stories })
  } catch (error) {
    console.error('Error loading stories:', error)
    return NextResponse.json(
      { error: 'Failed to load stories' },
      { status: 500 }
    )
  }
}
