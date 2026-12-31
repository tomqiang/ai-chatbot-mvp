import type { Entry, StoredBody } from '@/features/workout/lib/schema'
import { sameCourse } from '@/public/golf/format.mjs'
import type { Round, Wrote } from './schema'

// 一篇球场日记在健身记录里是一条「打了一场」。
export const MARK = '球场日记：'

export const facts = (r: Round): Wrote => ({ date: r.date, score: r.score, holes: r.holes, course: r.name, minutes: r.minutes })

type OldRound = Extract<Entry, { sport: 'golf' }> & { golf: { mode: 'round' } }
export const isRound = (e: Entry | null | undefined): e is OldRound => e?.sport === 'golf' && e.golf.mode === 'round'

export function workoutEntry(r: Round, old: Entry | null, was: Wrote | null): { date: string; body: StoredBody } {
  const now = facts(r)
  const said = r.note || r.good || r.next
  const own = said ? (MARK + said).slice(0, 300) : null
  if (!isRound(old))
    return { date: now.date, body: { sport: 'golf', golf: { mode: 'round', score: now.score, holes: now.holes, course: now.course }, note: own, minutes: now.minutes } }
  // 日记这边没改过的项，以健身那边为准（可能在那边补过时长、改过杆数）。
  // 第一次接上时两边都有就听日记的，日记空着就留原来的。
  const keep = <T>(mine: T, before: T | undefined, theirs: T): T => (was ? (mine === before ? theirs : mine) : (mine ?? theirs))
  return {
    date: keep(now.date, was?.date, old.date),
    body: {
      sport: 'golf',
      golf: {
        mode: 'round',
        score: keep(now.score, was?.score, old.golf.score),
        holes: keep(now.holes, was?.holes, old.golf.holes),
        course: keep<string | null>(now.course, was?.course, old.golf.course),
      },
      note: old.note && !old.note.startsWith(MARK) ? old.note : own,
      minutes: keep<number | null>(now.minutes, was?.minutes, old.minutes ?? null),
    },
  }
}

// 同一天已经在健身里随手记过这一场时，接上那条，不再多加一条。拿不准（有两条都像）就不接。
export function twin(r: Round, entries: Entry[], taken: Set<string>): Entry | null {
  const like = entries.filter(
    (e) =>
      isRound(e) &&
      e.date === r.date &&
      !taken.has(e.id) &&
      (e.golf.score === null || r.score === null || e.golf.score === r.score) &&
      (e.golf.holes === null || r.holes === null || e.golf.holes === r.holes) &&
      (e.golf.course === null || sameCourse(e.golf.course, r.course, r.name))
  )
  return like.length === 1 ? like[0] : null
}
