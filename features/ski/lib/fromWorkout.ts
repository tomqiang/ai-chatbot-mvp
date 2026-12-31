// 在健身记录里直接记、改、删滑雪。
// 趟数只有一份，在滑雪日记里，一天一份；健身记录里那条由日记写过去（workoutSync.ts）。
// 滑雪 app、手表和健身记录三处写的都是同一天，所以不会变成两条，也不会各加一遍。
import { ownerKey } from '@/features/workout/lib/auth'
import { isSki } from '@/features/workout/lib/kind'
import type { Entry, SaveRequest, SkiBody, StoredBody, StoredEntry } from '@/features/workout/lib/schema'
import { asShown, LEVEL_IDS, mergeSki, skiWorkoutBody, tidy } from '@/features/workout/lib/ski'
import { addEntries, deleteEntry, getEntry, getStored, listStored, redis, updateEntry } from '@/features/workout/lib/storage'
import { rowKey } from '@/features/watch/details'
import { randomUUID } from 'node:crypto'
import { getLog, SkiDay, SkiError, updateLog, type SkiLog } from './storage'
import type { Terrain } from './words'
import { settle } from './workoutSync'

const SEEN = 60
const onDay = (log: SkiLog, date: string) => log.days.find((d) => d.date === date)
const byRow = (log: SkiLog, id: string) => log.days.find((d) => d.workoutId === id && !d.gone)
const sorted = (days: SkiDay[]) => [...days].sort((a, b) => a.date.localeCompare(b.date))

export function bodyOfDay(d: SkiDay): SkiBody {
  return { sport: 'ski', minutes: d.minutes ?? null, note: d.note || null, ski: tidy({ area: d.area ?? null, runs: d.runs ?? null, levels: d.levelRuns ?? {}, vertical: d.vertical ?? null }) }
}

/** 把健身记录里填的几样写进那天，日记里别的内容不动。 */
function fill(day: Partial<SkiDay> & { date: string }, body: SkiBody): SkiDay {
  const { area, runs, levels, vertical } = tidy(body.ski)
  const slid = LEVEL_IDS.filter((l) => levels[l]).map((l): Terrain => (l === 'double' ? 'black' : l))
  const terrain = [...new Set([...(day.terrain ?? []), ...slid])].slice(0, 5)
  const next = SkiDay.safeParse({
    ...day,
    note: body.note?.trim() ?? '',
    area,
    minutes: body.minutes == null ? null : Math.round(body.minutes),
    runs,
    levelRuns: Object.keys(levels).length ? levels : undefined,
    vertical,
    ...(terrain.length ? { terrain } : {}),
  })
  if (!next.success) {
    const what = next.error.issues[0]?.path[0]
    throw new SkiError(what === 'note' ? '备注太长了，最多 200 个字。' : '滑雪的数字不对，看一下趟数、时长和落差。')
  }
  return next.data
}

/** 只在健身记录里记过、日记里没另外写过东西的一天。 */
const OWN = new Set(['date', 'note', 'area', 'minutes', 'runs', 'levelRuns', 'vertical', 'terrain', 'workoutId', 'syncId', 'owed', 'gone', 'made'])
const plain = (d: SkiDay) =>
  d.made === 'workout' && Object.entries(d).every(([k, v]) => OWN.has(k) || v == null || v === '' || v === false || (Array.isArray(v) && !v.length))

/** 那天还没连着日记的「滑雪」，以前手打的。新记的接到它上面，不另起一条。 */
async function looseRow(user: string, date: string, log: SkiLog): Promise<StoredEntry | null> {
  const linked = new Set(log.days.flatMap((d) => (d.workoutId ? [d.workoutId] : [])))
  return (await listStored(user, date, date)).find((e) => isSki(e) && !linked.has(e.id)) ?? null
}

type How = { mode: SaveRequest['ski']; raw: string; source: Entry['source']; delivery?: SaveRequest['delivery'] }

/** 记一次滑雪。返回健身记录里那条；重发时那条已经被删掉就返回 null。 */
export async function saveSki(user: string, date: string, body: SkiBody, how: How): Promise<Entry | null> {
  const { delivery } = how
  const before = await getLog(user)
  const kept = onDay(before, date)
  // 健身记录里那条被删过：重新记就是要一条新的
  const lost = !!kept?.workoutId && !(await getStored(user, kept.workoutId))
  const loose = await looseRow(user, date, before)
  const syncId = randomUUID()
  const log = await updateLog(user, (now) => {
    if (delivery && now.seen?.includes(delivery.id)) return now
    const old = onDay(now, date)
    const fresh = !old || old.gone || (lost && old.workoutId === kept?.workoutId)
    const base = old ?? { date, made: 'workout' as const }
    const { gone: _gone, workoutId, syncId: oldSync, ...rest } = base as SkiDay
    const row = fresh ? loose?.id : workoutId
    const had = old ? bodyOfDay(old) : loose ? (asShown([loose], [])[0] as SkiBody) : null
    const day = fill({ ...rest, workoutId: row, syncId: fresh ? syncId : (oldSync ?? syncId), owed: true }, mergeSki(had, body, how.mode))
    return { ...now, days: sorted([...now.days.filter((d) => d !== old), day]), ...(delivery ? { seen: [...(now.seen ?? []), delivery.id].slice(-SEEN) } : {}) }
  })
  const day = onDay(log, date)
  if (!day) return null
  // 新的一条带上用户写的原话；用的是同一个送达编号，下面 settle 再写时认得，不会多一条
  if (day.owed && !day.workoutId && day.syncId)
    await addEntries(user, date, how.raw, how.source, [skiWorkoutBody(day.area, day.minutes ?? null, day.note)], undefined, { id: day.syncId, owner: ownerKey(user), at: delivery?.at ?? new Date().toISOString() })
  const done = onDay(await settle(user, log), date)
  if (done?.owed) throw new Error('滑雪记好了，健身记录这边还没写成，再试一次。')
  return done?.workoutId && !done.gone ? getEntry(user, done.workoutId) : null
}

/** 改健身记录里的一条滑雪，或者把别的记录改成滑雪。填什么就是什么。 */
export async function editSki(user: string, id: string, date: string, body: SkiBody): Promise<Entry | null> {
  if (!(await getStored(user, id))) return null
  const first = await getLog(user)
  const mine = byRow(first, id)
  const there = onDay(first, date)
  if (!mine && there && !there.gone && there.workoutId !== id) {
    // 这天的日记连着另一条。这条是以前手打的，只能改时长和备注，趟数记在那一条上
    const { area, runs, vertical, levels } = tidy(body.ski)
    const row = (await getStored(user, id))!
    if (!isSki(row) || area || runs || vertical || Object.keys(levels).length) throw new SkiError(`${date} 已经有一条滑雪，请改那一条。`)
    await updateEntry(user, id, date, { ...skiWorkoutBody(null, body.minutes ?? null, ''), note: body.note ?? null })
    return getEntry(user, id)
  }
  const log = await updateLog(user, (now) => {
    const old = byRow(now, id)
    const target = onDay(now, date)
    if (target && target !== old && (old || !target.gone)) throw new SkiError(`${date} 已经有一条滑雪，请改那一条。`)
    const { gone: _gone, ...rest } = old ?? target ?? ({ date, made: 'workout' } as SkiDay)
    const day = fill({ ...rest, date, workoutId: id, syncId: rest.syncId ?? randomUUID(), owed: true }, body)
    return { ...now, days: sorted([...now.days.filter((d) => d !== old && d !== target), day]) }
  })
  const done = onDay(await settle(user, log), date)
  if (done?.owed) throw new Error('滑雪记好了，健身记录这边还没写成，再试一次。')
  return done?.gone ? null : getEntry(user, id)
}

/**
 * 健身记录里那条滑雪要没了（删掉，或者改成别的运动），日记怎么办：
 * 只在健身记录里记过的，跟着删；日记里另外写过东西的，或者手表也记过的，日记留着，只断开。
 */
async function letGo(user: string, id: string, watched: boolean): Promise<void> {
  await updateLog(user, (now) => {
    const old = byRow(now, id)
    if (!old) return now
    const { workoutId: _row, owed: _owed, ...rest } = old
    return { ...now, days: plain(old) && !watched ? now.days.filter((d) => d !== old) : now.days.map((d) => (d === old ? { ...rest, gone: true } : d)) }
  })
}
const onWatch = async (user: string, id: string) => (await (await redis()).sCard(rowKey(ownerKey(user), id))) > 0

export async function removeEntry(user: string, id: string): Promise<void> {
  const row = await getStored(user, id)
  const watched = !!row && isSki(row) && (await onWatch(user, id))
  await deleteEntry(user, id)
  if (row && isSki(row)) await letGo(user, id, watched)
}

/** 改成滑雪以外的运动。原来是滑雪的话，日记那边先断开，免得下次同步又写回来。 */
export async function editOther(user: string, id: string, date: string, body: StoredBody): Promise<Entry | null> {
  const row = await getStored(user, id)
  if (!row) return null
  if (isSki(row)) await letGo(user, id, await onWatch(user, id))
  return updateEntry(user, id, date, body)
}
