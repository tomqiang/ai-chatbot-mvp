import { z } from 'zod'
import { takeAiCall } from '@/shared/lib/aiLimit'
import { aiReady, askPrompt, factsKey, reviewPrompt, writeWith } from '@/features/sports/lib/aiReview'
import { withSports } from '@/features/sports/lib/api'
import { weekStart } from '@/features/sports/lib/dates'
import { loadAll } from '@/features/sports/lib/load'
import { DateString } from '@/features/sports/lib/schema'
import { saveNote, SportsError } from '@/features/sports/lib/storage'
import { compact, weekReview } from '@/features/sports/lib/weekReview'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const Ask = z.object({ week: DateString, question: z.string().trim().min(2, '写一下想问什么').max(200).optional() })

// 点了按钮才来：写这周的小结，或者回答一个问题。数据和问题都没变时直接用存的，不调 AI。
export async function POST(request: Request) {
  return withSports(async (user) => {
    const { week, question } = Ask.parse(await request.json().catch(() => null))
    if (!aiReady()) throw new SportsError('这个网站还没配 AI，上面的复盘不靠它。')
    const all = await loadAll(user)
    const from = weekStart(week <= all.today ? week : all.today)
    const facts = compact(all, weekReview(all, from))
    const slot = question ? 'ask' : from
    const key = factsKey(question ? { facts, question } : facts)
    const kept = all.data.notes[slot]
    if (kept?.key === key) return { text: kept.text, question: kept.question, cached: true }
    await takeAiCall(user, 'sports')
    let text: string
    try {
      text = await writeWith(question ? askPrompt : reviewPrompt, `${JSON.stringify(facts)}${question ? `\n\n问题：${question}` : ''}`)
    } catch (error) {
      console.error('Sports AI failed:', error)
      return Response.json({ error: 'AI 这次没写出来，过一会儿再试。上面的复盘不受影响。' }, { status: 502 })
    }
    await saveNote(user, slot, { key, text, at: new Date().toISOString(), question: question ?? '' })
    return { text, question: question ?? '', cached: false }
  })
}
