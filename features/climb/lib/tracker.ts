import type { ClimbProblem, Entry, StoredBody } from '@/features/workout/lib/schema'
import { goes, isSend, stepName, summary } from './plan'
import { whyName } from './plan'
import type { Line } from './schema'

// 一条线一天在健身记录里是一条抱石记录，次数和完成都从这里来，不用再记一遍。
const MARK = '磕线：'

export function trackerBody(line: Line, day: string, old?: Entry | null, oldName = line.name): StoredBody | null {
  const today = { holds: line.holds, tries: line.tries.filter((t) => t.day === day) }
  if (today.tries.length === 0) return null
  const s = summary(today)
  const sent = goes(today).some((g) => isSend(g, s.top))
  const problem: ClimbProblem = {
    project: line.name,
    grade: line.grade,
    color: line.color,
    angle: line.angle,
    attempts: today.tries.length,
    sent,
  }
  const facts = sent
    ? '完成'
    : [s.best ? `最高到${stepName(s.best, s.top)}` : '只练了中间几步', s.whys[0] ? `多半因为${whyName(s.whys[0].why)}` : ''].filter(Boolean).join('，')
  // 在健身记录里补过的时长、备注和别的线都留着
  if (old?.sport === 'climb') {
    const at = old.climb.problems.findIndex((p) => p.project === oldName)
    // 找不到这条线时（比如在健身记录里改过名字）就加上，别盖掉别人的线。
    const problems = at >= 0 ? old.climb.problems.map((p, i) => (i === at ? problem : p)) : [...old.climb.problems, problem]
    const note = old.note && !old.note.startsWith(MARK) ? old.note : MARK + facts
    return { sport: 'climb', climb: { gym: line.gym, problems }, note, minutes: old.minutes ?? null }
  }
  return { sport: 'climb', climb: { gym: line.gym, problems: [problem] }, note: MARK + facts, minutes: null }
}
