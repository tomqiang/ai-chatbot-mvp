import { NextResponse } from 'next/server'
import { takeAiCall } from '@/shared/lib/aiLimit'
import { buildAnalysisFacts, writeAnalysis } from '@/features/workout/lib/analysis'
import { createHash } from 'crypto'
import { withUser } from '@/features/workout/lib/api'
import { getAnalysis, getEntry, getSettings, listUpTo, saveAnalysis } from '@/features/workout/lib/storage'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

// POST -> the AI analysis of one entry. A saved one is returned while the
// entry is unchanged (no AI call); ?refresh=1 writes it again.
export async function POST(request: Request, { params }: { params: { id: string } }) {
  return withUser(async (user) => {
    const entry = await getEntry(user, params.id)
    if (!entry) return NextResponse.json({ error: '这条记录已经不在了。' }, { status: 404 })
    const refresh = new URL(request.url).searchParams.get('refresh') === '1'
    const [all, settings] = await Promise.all([listUpTo(user, entry.date), getSettings(user)])
    const facts = buildAnalysisFacts(entry, all, settings)
    // 指纹算在 facts 上：历史记录或设置变了，缓存分析自动失效。
    const fingerprint = createHash('sha256').update(facts).digest('hex').slice(0, 16)
    if (!refresh) {
      const saved = await getAnalysis(user, entry.id)
      if (saved && saved.fingerprint === fingerprint) return NextResponse.json({ ...saved, cached: true })
    }
    // 没配 key 时别白扣每日次数（与 parse/coach/gym-chart 对齐）。
    if (!process.env.OPENAI_API_KEY) return NextResponse.json({ error: 'AI 还没配置好（OPENAI_API_KEY），暂时用不了。' }, { status: 500 })
    await takeAiCall(user, 'analysis')
    let text: string
    try {
      text = await writeAnalysis(facts)
    } catch (error) {
      console.error('Workout analysis failed:', error)
      return NextResponse.json({ error: 'AI 分析没写出来，稍后再试。' }, { status: 502 })
    }
    const analysis = { fingerprint, text, facts, createdAt: new Date().toISOString() }
    await saveAnalysis(user, entry.id, analysis)
    return NextResponse.json({ ...analysis, cached: false })
  })
}
