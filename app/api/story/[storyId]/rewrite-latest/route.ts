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
  cachedSummaryBeforeDay,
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
      return NextResponse.json({ error: '这个故事找不到了。' }, { status: 404 })
    }

    // Validate API key
    if (!process.env.OPENAI_API_KEY) {
      return NextResponse.json(
        { error: 'AI 还没配置好，暂时生成不了。' },
        { status: 500 }
      )
    }

    // Parse and validate request body
    let body
    try {
      body = await request.json()
    } catch (error) {
      return NextResponse.json(
        { error: '请求格式不对。' },
        { status: 400 }
      )
    }

    const { newEvent } = body

    // Validate input
    if (!newEvent || typeof newEvent !== 'string') {
      return NextResponse.json(
        { error: '先写一句新的内容。' },
        { status: 400 }
      )
    }

    const userEvent = newEvent.trim()
    if (userEvent.length === 0) {
      return NextResponse.json(
        { error: '先写一句新的内容。' },
        { status: 400 }
      )
    }

    if (userEvent.length > 200) {
      return NextResponse.json(
        { error: '这句话太长了，最多 200 字。' },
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
          { error: '还没有章节可以重写，先生成一章。' },
          { status: 400 }
        )
      }

      // Load latest entry
      const latestEntry = await getStoryEntryByDay(storyId, lastDay)
      if (!latestEntry) {
        return NextResponse.json(
          { error: '这一章的状态对不上，请刷新后再试。' },
          { status: 500 }
        )
      }

      console.log(`Rewriting ${storyId}, Day ${lastDay} with new event: ${userEvent}`)

      // Generate request ID for logging
      const requestId = `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`

      // 前一章落库时带了 summaryAfter 就直接用，不再调 AI 重算摘要；
      // 只有老章节没这个字段（或第 1 天短路）才决定要不要多扣一次限额。
      const allEntries = await loadStoryEntries(storyId)
      const cachedSummary = lastDay > 1 ? cachedSummaryBeforeDay(allEntries, lastDay) : null
      await takeAiCall(user, 'story')
      if (lastDay > 1 && !cachedSummary) await takeAiCall(user, 'story')

      const summaryUpToPrevDay = cachedSummary ?? await generateSummaryUpToDay(
        allEntries.map(e => ({ day: e.day, userEvent: e.userEvent, storyText: e.storyText, summaryAfter: e.summaryAfter })),
        lastDay,
        state.worldId,
        signal
      )
      // 老章节重算出的摘要回填到前一章，下次重写就不用再付这一次。
      if (!cachedSummary && lastDay > 1) {
        try {
          await updateStoryEntry(storyId, lastDay - 1, { summaryAfter: summaryUpToPrevDay })
        } catch (error) {
          console.error('回填 summaryAfter 失败（不影响重写）:', error)
        }
      }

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
        summaryAfter: bundle.next_story_state_summary,
        revision: currentRevision + 1,
        updatedAt: now,
      })

      // Update story state
      state.summary = bundle.next_story_state_summary
      await saveStoryState(storyId, state, bundle.title)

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
      { error: '出了点问题，请稍后再试。' },
      { status: 500 }
    )
  }
}
