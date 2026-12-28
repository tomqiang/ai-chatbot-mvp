// 「开始滑雪」数趟数：一次滑雪的计数，存在这台手机上（localStorage），
// 刷新、没信号、切出去再回来都还在。点「结束」才写进那天的滑雪记录。
import type { DayMore } from './storage'
import type { AreaId } from './pass'
import { type Level, LEVELS, type Terrain } from './words'

export interface Run {
  at: number // 按下 +1 的时间（ms）
  level: Level
}
export interface Session {
  date: string // 开始那天（西雅图时间），记进这一天
  start: number
  area: AreaId | null
  level: Level // 下一趟默认的难度
  runs: Run[]
  pausedAt: number | null
  pausedMs: number
}

export const FORGOT_MS = 45 * 60_000 // 最后一趟后这么久还没点结束，就当那时候已经结束了

export function startSession(date: string, now: number, area: AreaId | null, level: Level = 'blue'): Session {
  return { date, start: now, area, level, runs: [], pausedAt: null, pausedMs: 0 }
}

export function addRun(s: Session, now: number): Session {
  const last = s.runs.at(-1)?.at ?? s.start
  if (now - last < 1500) return s // 手抖连按两下只算一趟
  return { ...resume(s, now), runs: [...s.runs, { at: now, level: s.level }] }
}

export function undoRun(s: Session): Session {
  return { ...s, runs: s.runs.slice(0, -1) }
}

export function setLevel(s: Session, level: Level): Session {
  return { ...s, level }
}

export function togglePause(s: Session, now: number): Session {
  return s.pausedAt === null ? { ...s, pausedAt: now } : resume(s, now)
}

function resume(s: Session, now: number): Session {
  return s.pausedAt === null ? s : { ...s, pausedAt: null, pausedMs: s.pausedMs + Math.max(0, now - s.pausedAt) }
}

/** 结束的时间点：忘了点结束，就算到最后一趟后不久。 */
export function endAt(s: Session, now: number): number {
  const last = s.runs.at(-1)?.at
  const end = s.pausedAt ?? now
  return last !== undefined && end - last > FORGOT_MS ? last : end
}

/** 开滑多久（不算暂停），ms。 */
export function elapsedMs(s: Session, now: number): number {
  const end = endAt(s, now)
  const paused = s.pausedMs + (s.pausedAt !== null ? Math.max(0, end - s.pausedAt) : 0)
  return Math.max(0, end - s.start - paused)
}

/** 上一趟和平均一趟用了多久（从上一次按到这一次，第一趟从开始算），ms。 */
export function runTimes(s: Session): { last: number | null; avg: number | null } {
  if (!s.runs.length) return { last: null, avg: null }
  const gaps = s.runs.map((r, i) => r.at - (i ? s.runs[i - 1].at : s.start))
  return { last: gaps.at(-1)!, avg: Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length) }
}

export function countLevels(runs: Run[]): Partial<Record<Level, number>> {
  const out: Partial<Record<Level, number>> = {}
  for (const r of runs) out[r.level] = (out[r.level] ?? 0) + 1
  return out
}

export function levelText(counts: Partial<Record<Level, number>> | undefined): string {
  if (!counts) return ''
  return (Object.keys(LEVELS) as Level[]).filter((l) => counts[l]).map((l) => `${LEVELS[l]} ${counts[l]}`).join(' · ')
}

const SERVER_KEYS = new Set(['date', 'workoutId', 'syncId', 'owed', 'gone', 'photos'])

export interface OldDay extends DayMore {
  note?: string
  area?: AreaId | null
  minutes?: number | null
}

/**
 * 结束时写进那天的记录：那天已经记过的就加上去（趟数、各难度、时长），
 * 日记里别的内容都不动。total 是结束页上改过的总趟数（不改就是本次加上原来的）。
 */
export function mergeIntoDay(old: OldDay | undefined, s: Session, now: number, total?: number) {
  const mine = countLevels(s.runs)
  const levels: Partial<Record<Level, number>> = { ...old?.levelRuns }
  for (const l of Object.keys(mine) as Level[]) levels[l] = Math.min(200, (levels[l] ?? 0) + mine[l]!)
  const runs = Math.min(200, Math.max(0, total ?? (old?.runs ?? 0) + s.runs.length))
  const minutes = Math.min(1440, (old?.minutes ?? 0) + Math.round(elapsedMs(s, now) / 60_000)) || null
  const terrain = [...new Set([...(old?.terrain ?? []), ...(Object.keys(mine) as Level[]).map((l): Terrain => (l === 'double' ? 'black' : l))])].slice(0, 5)
  const { note, area, minutes: _m, ...rest } = old ?? {}
  // 日记里别的内容照原样带回去；同步健身记录、照片这些服务器自己管的不带
  const more = Object.fromEntries(Object.entries(rest).filter(([k]) => !SERVER_KEYS.has(k))) as DayMore
  return {
    action: 'add' as const,
    date: s.date,
    note: note ?? '',
    area: area ?? s.area,
    minutes,
    more: { ...more, runs: runs || null, levelRuns: Object.keys(levels).length ? levels : undefined, terrain },
  }
}

export function clock(ms: number): string {
  const m = Math.floor(ms / 60_000)
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`
}
export function mins(ms: number): string {
  return `${Math.max(1, Math.round(ms / 60_000))} 分`
}
