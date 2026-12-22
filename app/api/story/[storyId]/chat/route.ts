import { getStoryMeta } from '@/app/lib/storyState'
import { NextRequest, NextResponse } from 'next/server'
import { getWorkoutUser } from '@/features/workout/lib/auth'
import { AiLimitError, takeAiCall } from '@/shared/lib/aiLimit'
import {
  loadStoryState,
  saveChapter,
  getStoryEntryByDay,
  
  withStoryLock,
  StoryBusyError,
} from '@/app/lib/storyState'
import { generateChapterBundle, storyDeadline } from '@/app/lib/openaiHelper'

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

    const { message } = body
    // Only a real boolean true turns this on (a string like "false" is truthy).
    const allowFinal = body?.allowFinal === true

    // Validate input
    if (!message || typeof message !== 'string') {
      return NextResponse.json(
        { error: 'Message (today\'s event) is required' },
        { status: 400 }
      )
    }

    const userEvent = message.trim()
    if (userEvent.length === 0) {
      return NextResponse.json(
        { error: 'Message cannot be empty' },
        { status: 400 }
      )
    }

    if (userEvent.length > 200) {
      return NextResponse.json(
        { error: 'Message is too long (max 200 characters)' },
        { status: 400 }
      )
    }

    // Hold a per-story lock from reading the state to saving the new day,
    // so a double submit can't overwrite a chapter.
    return await withStoryLock(storyId, async () => {
      const signal = storyDeadline()
      // Load current story state
      const state = await loadStoryState(storyId)
      const currentDay = state.day + 1

      console.log(`Generating story for ${storyId}, Day ${currentDay}, allowFinal: ${allowFinal}`)

      // Generate request ID for logging
      const requestId = `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`

      await takeAiCall(user, 'story')

      // 带上上一章结尾，连续性比只靠 2-3 句摘要好得多（多约 300 字输入）。
      const latestEntry = state.day > 0 ? await getStoryEntryByDay(storyId, state.day) : null
      const bundle = await generateChapterBundle(
        state.summary,
        userEvent,
        latestEntry?.storyText,
        allowFinal,
        { day: currentDay, requestId, storyId, worldId: state.worldId, signal }
      )

      // Save story entry
      const entry = {
        day: currentDay,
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
        createdAt: new Date().toISOString(),
      }
      state.day = currentDay
      state.summary = bundle.next_story_state_summary
      await saveChapter(storyId, entry, state)

      // Return the new story entry with updated state
      return NextResponse.json({
        day: currentDay,
        title: bundle.title,
        storyText: bundle.chapter,
        summary: bundle.next_story_state_summary,
        anchors: {
          a: bundle.anchors.A,
          b: bundle.anchors.B,
          c: bundle.anchors.C,
        },
        suggestions: bundle.tomorrow_suggestions.map(s => s.text),
        updatedAt: new Date().toISOString(),
      })
    })
  } catch (error: unknown) {
    console.error('Error generating story:', error)

    if (error instanceof AiLimitError) return NextResponse.json({ error: error.message }, { status: 429 })

    if (error instanceof StoryBusyError) {
      return NextResponse.json(
        { error: '上一章还在生成中，请稍等。' },
        { status: 409 }
      )
    }

    if (error instanceof Error) {
      return NextResponse.json(
        { 
          error: '故事没生成出来，请稍后重试。',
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
