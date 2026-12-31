import { AREAS } from '@/features/ski/lib/pass'
import type { SkiDay } from '@/features/ski/lib/storage'
import { LEVELS, type Level } from '@/features/ski/lib/words'
import { isSki, SKI_NAME } from './kind'
import type { Entry, EntryBody, SkiBody, SkiData, StoredBody, StoredEntry } from './schema'

// 滑雪在健身记录里怎么显示、怎么合。趟数和难度只有滑雪日记那一份，这里只算，不读不写。

export const LEVEL_IDS = Object.keys(LEVELS) as Level[]
export const areaName = (id: SkiData['area'] | undefined) => AREAS.find((a) => a.id === id)?.name ?? ''
export const levelSum = (levels: SkiData['levels']) => LEVEL_IDS.reduce((n, l) => n + (levels[l] ?? 0), 0)
export const EMPTY_SKI: SkiData = { area: null, runs: null, levels: {}, vertical: null }

/** 健身记录里存的那条：练了「滑雪」，不记组数，带上时长、区域和备注。手表和滑雪 app 写的也是这样。 */
export function skiWorkoutBody(area: SkiDay['area'], minutes: number | null, note: string): StoredBody {
  const text = [areaName(area), note.trim()].filter(Boolean).join(' · ')
  return {
    sport: 'gym',
    gym: { exercise: SKI_NAME, sets: [], weightUnit: 'lb', session: true },
    minutes: minutes ?? null,
    note: (text ? `The Summit · ${text}` : 'The Summit').slice(0, 300),
  }
}

/** 总趟数至少是各难度加起来那么多；为 0 的难度不留。 */
export function tidy(ski: SkiData): SkiData {
  const levels = Object.fromEntries(LEVEL_IDS.flatMap((l) => (ski.levels[l] ? [[l, ski.levels[l]]] : []))) as SkiData['levels']
  const sum = levelSum(levels)
  return { ...ski, levels, runs: ski.runs === null ? sum || null : Math.max(ski.runs, sum) }
}

/** 存着的条目换成页面上的样子：滑雪归成单独一项，明细从日记里那天取。 */
export function asShown(entries: StoredEntry[], days: SkiDay[]): Entry[] {
  const byRow = new Map(days.flatMap((d) => (d.workoutId && !d.gone ? [[d.workoutId, d] as const] : [])))
  return entries.map((e): Entry => {
    if (e.sport !== 'gym' || !isSki(e)) return e
    const { gym: _gym, ...rest } = e
    const day = byRow.get(e.id)
    if (!day) return { ...rest, sport: 'ski', ski: EMPTY_SKI, diary: false }
    // 备注没在别处改过，就显示日记里自己写的那句，不带「The Summit · 区域」
    const plain = e.note === skiWorkoutBody(day.area, day.minutes ?? null, day.note).note
    return {
      ...rest,
      sport: 'ski',
      ski: tidy({ area: day.area ?? null, runs: day.runs ?? null, levels: day.levelRuns ?? {}, vertical: day.vertical ?? null }),
      minutes: e.minutes ?? day.minutes ?? null,
      note: plain ? day.note || null : e.note,
      diary: true,
    }
  })
}

/** 收到的内容里的滑雪，包括旧页面和离线队列里还写成健身条目的。不是滑雪就返回 null。 */
export function skiOf(body: EntryBody): SkiBody | null {
  if (!isSki(body)) return null
  return body.sport === 'ski' ? body : { sport: 'ski', ski: EMPTY_SKI, minutes: body.minutes, note: body.note }
}

const plus = (a: number | null | undefined, b: number | null | undefined) => (a == null && b == null ? null : (a ?? 0) + (b ?? 0))

/**
 * 这次记的，和这天已有的合成一份。
 *   update：这次写了的就按这次的，没写的保持原样，趟数不会加两遍。
 *   add：又滑了一场，趟数、时长和落差加上去。
 */
export function mergeSki(old: SkiBody | null, now: SkiBody, mode: 'update' | 'add'): SkiBody {
  const next = tidy(now.ski)
  if (!old) return { ...now, ski: next }
  const was = tidy(old.ski)
  const said = now.note?.trim() ?? ''
  const had = old.note?.trim() ?? ''
  const note = !said || had.includes(said) ? had : had ? `${had}；${said}` : said
  if (mode === 'add')
    return {
      sport: 'ski',
      minutes: plus(old.minutes, now.minutes),
      note: note || null,
      ski: tidy({
        area: was.area ?? next.area,
        runs: plus(was.runs, next.runs),
        levels: Object.fromEntries(LEVEL_IDS.map((l) => [l, (was.levels[l] ?? 0) + (next.levels[l] ?? 0)])) as SkiData['levels'],
        vertical: plus(was.vertical, next.vertical),
      }),
    }
  // 只说了总数时，原来的分难度还对得上才留着
  const levels = levelSum(next.levels) ? next.levels : next.runs === null || levelSum(was.levels) <= next.runs ? was.levels : {}
  return {
    sport: 'ski',
    minutes: now.minutes ?? old.minutes ?? null,
    note: note || null,
    ski: tidy({ area: next.area ?? was.area, runs: next.runs ?? was.runs, levels, vertical: next.vertical ?? was.vertical }),
  }
}

/** 一次交上来的几条，滑雪单独拿出来合成一条（at 是原来的位置，照片按它认）。names 是滑雪在旧页面里当动作名交上来的，不进动作表。 */
export function splitSki(entries: EntryBody[]) {
  let ski: SkiBody | null = null
  const others: { body: StoredBody; at: number }[] = []
  const names: string[] = []
  entries.forEach((e, at) => {
    const one = skiOf(e)
    if (one) ski = ski ? mergeSki(ski, one, 'add') : one
    else others.push({ body: e as StoredBody, at })
    if (one && e.sport === 'gym') names.push(e.gym.exercise)
  })
  return { ski: ski as SkiBody | null, others, names }
}

/** 同一天的几条合成一份来看：连着日记的那条就是全天的，没有才用手打的。 */
export function skiOfDay(entries: Entry[]): Extract<Entry, { sport: 'ski' }> | null {
  const ski = entries.flatMap((e) => (e.sport === 'ski' ? [e] : []))
  return ski.find((e) => e.diary) ?? ski.at(-1) ?? null
}

/** 「8 趟 · 3 小时」里的趟数和难度，写给小结、分析用。 */
export function skiFacts(ski: SkiData): string {
  const levels = LEVEL_IDS.filter((l) => ski.levels[l]).map((l) => `${LEVELS[l]} ${ski.levels[l]} 趟`)
  return [areaName(ski.area), ski.runs !== null && `一共 ${ski.runs} 趟`, ...levels, ski.vertical !== null && `落差 ${ski.vertical} 英尺`].filter(Boolean).join('，')
}
