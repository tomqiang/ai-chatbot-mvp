import { getStoryMeta } from '@/app/lib/storyState'
import { NextRequest, NextResponse } from 'next/server'
import { getWorkoutUser } from '@/features/workout/lib/auth'
import { AiLimitError, takeAiCall } from '@/shared/lib/aiLimit'
import { 
  loadStoryState, 
  saveStoryState, 
  loadStoryEntries,
  updateStoryEntry,
  getStoryEntryByDay,
  withStoryLock,
  StoryBusyError,
} from '@/app/lib/storyState'
import { 
  generateChapterBundle,
  generateSummaryUpToDay,
  storyDeadline
} from '@/app/lib/openaiHelper'

export const maxDuration = 60

export async function POST(
  request: NextRequest,
  { params }: { params: { storyId: string } }
) {
  try {
    const user = await getWorkoutUser()
    if (!user) return NextResponse.json({ error: '请先登录。' }, { status: 401 })
    const { storyId } = params
    if (!(await getStoryMeta(storyId))) {
      return NextResponse.json({ error: 'Story not found' }, { status: 404 })
    }

    // Validate API key
    if (!process.env.OPENAI_API_KEY) {
      return NextResponse.json(
        { error: 'OpenAI API key is not configured' },
        { status: 500 }
      )
    }

    // Parse and validate request body
    let body
    try {
      body = await request.json()
    } catch (error) {
      return NextResponse.json(
        { error: 'Invalid JSON in request body' },
        { status: 400 }
      )
    }

    const { newEvent } = body

    // Validate input
    if (!newEvent || typeof newEvent !== 'string') {
      return NextResponse.json(
        { error: 'newEvent is required' },
        { status: 400 }
      )
    }

    const userEvent = newEvent.trim()
    if (userEvent.length === 0) {
      return NextResponse.json(
        { error: 'newEvent cannot be empty' },
        { status: 400 }
      )
    }

    if (userEvent.length > 200) {
      return NextResponse.json(
        { error: 'newEvent is too long (max 200 characters)' },
        { status: 400 }
      )
    }

    // Same per-story lock as the chat route: a rewrite and a new chapter
    // must not run at the same time.
    return await withStoryLock(storyId, async () => {
      const signal = storyDeadline() // shared by the summary and the chapter call
      // Load current story state
      const state = await loadStoryState(storyId)
      const lastDay = state.day

      // Validate: only rewrite latest day
      if (lastDay === 0) {
        return NextResponse.json(
          { error: 'No story entries to rewrite. Please generate a chapter first.' },
          { status: 400 }
        )
      }

      // Load latest entry
      const latestEntry = await getStoryEntryByDay(storyId, lastDay)
      if (!latestEntry) {
        return NextResponse.json(
          { error: 'State mismatch: latest entry missing.' },
          { status: 500 }
        )
      }

      console.log(`Rewriting ${storyId}, Day ${lastDay} with new event: ${userEvent}`)

      // Generate request ID for logging
      const requestId = `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`

      // 重写实际调两次 AI（重算摘要 + 生成新章），限额按真实次数扣；
      // 第 1 天摘要短路不调用，只扣一次。
      await takeAiCall(user, 'story')
      if (lastDay > 1) await takeAiCall(user, 'story')

      // Generate summary up to previous day (for authoritative context)
      const allEntries = await loadStoryEntries(storyId)
      const summaryUpToPrevDay = await generateSummaryUpToDay(
        allEntries.map(e => ({ day: e.day, userEvent: e.userEvent, storyText: e.storyText })),
        lastDay,
        state.worldId,
        signal
      )

      // Get previous day's chapter text (if exists) for context
      const previousDayEntry = lastDay > 1 
        ? await getStoryEntryByDay(storyId, lastDay - 1)
        : null
      const latestChapterText = previousDayEntry?.storyText

      // Generate complete chapter bundle in a single LLM call
      const bundle = await generateChapterBundle(
        summaryUpToPrevDay,
        userEvent,
        latestChapterText,
        false, // Never allow final on rewrite
        { day: lastDay, revision: latestEntry.revision || 1, requestId, storyId, worldId: state.worldId, signal }
      )

      // Update latest entry
      const currentRevision = latestEntry.revision || 1
      const now = new Date().toISOString()
    
      await updateStoryEntry(storyId, lastDay, {
        userEvent,
        storyText: bundle.chapter,
        title: bundle.title,
        anchors: {
          a: bundle.anchors.A,
          b: bundle.anchors.B,
          c: bundle.anchors.C,
        },
        suggestions: bundle.tomorrow_suggestions.map(s => s.text),
        event_keywords: bundle.event_keywords,
        revision: currentRevision + 1,
        updatedAt: now,
      })

      // Update story state
      state.summary = bundle.next_story_state_summary
      await saveStoryState(storyId, state)

      // Return the rewritten entry
      return NextResponse.json({
        day: lastDay,
        revision: currentRevision + 1,
        storyText: bundle.chapter,
        summary: bundle.next_story_state_summary,
        title: bundle.title,
        anchors: {
          a: bundle.anchors.A,
          b: bundle.anchors.B,
          c: bundle.anchors.C,
        },
        suggestions: bundle.tomorrow_suggestions.map(s => s.text),
        updatedAt: now,
      })
    })
  } catch (error: unknown) {
    console.error('Error rewriting story:', error)

    if (error instanceof AiLimitError) return NextResponse.json({ error: error.message }, { status: 429 })

    if (error instanceof StoryBusyError) {
      return NextResponse.json(
        { error: '这个故事正在生成中，请稍等。' },
        { status: 409 }
      )
    }

    if (error instanceof Error) {
      return NextResponse.json(
        { 
          error: '这一章没重写出来，请稍后重试。',
        },
        { status: 500 }
      )
    }

    return NextResponse.json(
      { error: 'An unexpected error occurred' },
      { status: 500 }
    )
  }
}
