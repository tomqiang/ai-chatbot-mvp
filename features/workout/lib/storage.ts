import { randomUUID } from 'crypto'
import { createClient, WatchError } from 'redis'
import { describeRedisError, redisSocketOptions, toRedisFailure } from '@/shared/lib/redisErrors'
import { DEFAULT_EXERCISES, DEFAULT_GYMS, type Exercise } from './constants'
import { dayScore } from './dates'
import { Measurement, Routine } from './training'
import { Goal, Settings, type SaveRequest, type Entry, type StoredBody, type StoredEntry } from './schema'
import { asShown } from './ski'
import { isSki } from './kind'
import { forgetRow } from '@/features/watch/details'
import { ownerKey } from './auth'
import { goalProgress, markReached, type GoalProgress } from './goals'

// Redis layout, all under one signed-in user:
//   wk:{user}:entries      sorted set, member = entry id, score = YYYYMMDD
//   wk:{user}:entry:{id}   the entry as JSON
//   wk:{user}:settings     units and the exercise list as JSON
//   wk:{user}:summary:{monday}  the weekly AI summary as JSON
//   wk:{user}:goals        the goals as a JSON list

type Client = ReturnType<typeof createClient>
let client: Client | null = null
let connecting: Promise<Client> | null = null

export async function redis(): Promise<Client> {
  if (client?.isOpen) return client
  if (!connecting) {
    connecting = (async () => {
      const url = process.env.REDIS_URL
      if (!url) throw new Error('REDIS_URL 没有设置。')
      const c = createClient({ url, socket: redisSocketOptions })
      c.on('error', (err: Error) => console.error('Workout Redis error:', describeRedisError(err)))
      try {
        await c.connect()
      } catch (error) {
        c.disconnect().catch(() => {})
        throw error
      }
      client = c
      return c
    })()
      .catch((error) => {
        client = null
        throw toRedisFailure('无法连接 Redis', error)
      })
      .finally(() => {
        connecting = null
      })
  }
  return connecting
}

const k = {
  index: (u: string) => `wk:${u}:entries`,
  entry: (u: string, id: string) => `wk:${u}:entry:${id}`,
  settings: (u: string) => `wk:${u}:settings`,
}

export const DEFAULT_SETTINGS: Settings = { weightUnit: 'lb', distanceUnit: 'yd', exercises: DEFAULT_EXERCISES, gyms: DEFAULT_GYMS }

export async function getSettings(user: string): Promise<Settings> {
  const raw = await (await redis()).get(k.settings(user))
  if (!raw) return DEFAULT_SETTINGS
  // 读不懂就抛错，不要当默认设置：learnExercises 会把默认设置写回去，
  // 用户的单位、动作表、攀岩馆就全丢了。
  return Settings.parse(JSON.parse(raw))
}

export async function saveSettings(user: string, settings: Settings): Promise<void> {
  await (await redis()).set(k.settings(user), JSON.stringify(Settings.parse(settings)))
}

function sameName(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase()
}

// Find the exercise a name refers to, by its name or one of its aliases.
export function matchExercise(list: Exercise[], name: string): Exercise | null {
  return list.find((ex) => sameName(ex.name, name) || ex.aliases.some((a) => sameName(a, name))) ?? null
}

// Add new exercises and new aliases that the user confirmed on the card.
export async function learnExercises(user: string, newExercises: string[], aliases: { alias: string; to: string }[]): Promise<void> {
  if (newExercises.length === 0 && aliases.length === 0) return
  const settings = await getSettings(user)
  const list = settings.exercises.map((ex) => ({ ...ex, aliases: [...ex.aliases] }))
  for (const name of newExercises) {
    if (!matchExercise(list, name)) list.push({ name: name.trim(), aliases: [] })
  }
  for (const { alias, to } of aliases) {
    const target = matchExercise(list, to)
    if (target && !matchExercise(list, alias)) target.aliases.push(alias.trim())
  }
  await saveSettings(user, { ...settings, exercises: list })
}

export async function addEntries(
  user: string,
  date: string,
  raw: string,
  source: Entry['source'],
  bodies: StoredBody[],
  // photos by position in bodies
  photos: Map<number, NonNullable<Entry['photo']>> = new Map(),
  delivery?: SaveRequest['delivery']
): Promise<StoredEntry[]> {
  const c = await redis()
  const now = delivery?.at ?? new Date().toISOString()
  const entries: StoredEntry[] = bodies.map((body, i) => ({
    ...body,
    id: randomUUID(),
    sequence: i,
    date,
    createdAt: now,
    raw,
    source,
    ...(photos.has(i) ? { photo: photos.get(i) } : {}),
  }))
  const write = async (db: Client, receipt?: string) => {
    const multi = db.multi()
    for (const entry of entries) {
      multi.set(k.entry(user, entry.id), JSON.stringify(entry))
      multi.zAdd(k.index(user), { score: dayScore(date), value: entry.id })
    }
    if (receipt) multi.set(receipt, JSON.stringify(entries.map((e) => e.id)))
    await multi.exec()
    return entries
  }
  if (!delivery) return write(c)
  // Commit the receipt and its rows together. WATCH runs on a dedicated connection.
  const receipt = 'wk:' + user + ':delivery:' + delivery.id
  // 并发重复提交：WATCH 冲突就重读回执，幂等返回已存的那份，不报 500。
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      return await c.executeIsolated(async (db) => {
        await db.watch(receipt)
        try {
          const existing = await db.get(receipt)
          if (existing) {
            const values = await db.mGet((JSON.parse(existing) as string[]).map((id) => k.entry(user, id)))
            return values.flatMap((v) => (v ? [JSON.parse(v) as StoredEntry] : []))
          }
          return await write(db as Client, receipt)
        } finally {
          await db.unwatch().catch(() => {})
        }
      })
    } catch (error) {
      if (!(error instanceof WatchError) || attempt === 4) throw error
    }
  }
  throw new Error('保存冲突，请重试。')
}

/** 数据库里原来的样子，滑雪是健身条目。 */
export async function getStored(user: string, id: string): Promise<StoredEntry | null> {
  const raw = await (await redis()).get(k.entry(user, id))
  return raw ? (JSON.parse(raw) as StoredEntry) : null
}

export async function getEntry(user: string, id: string): Promise<Entry | null> {
  const entry = await getStored(user, id)
  return entry && (await showSki(user, [entry]))[0]
}

// 滑雪条目归成单独一项，趟数、难度这些从滑雪日记里取。日记读不出来时照样列出，只是没有明细。
async function showSki(user: string, entries: StoredEntry[]): Promise<Entry[]> {
  if (!entries.some(isSki)) return entries
  const raw = await (await redis()).get(`ski:${user}:log`)
  try {
    return asShown(entries, raw ? JSON.parse(raw).days : [])
  } catch (error) {
    console.error('Ski log unreadable:', error)
    return asShown(entries, [])
  }
}

export async function updateEntry(user: string, id: string, date: string, body: StoredBody): Promise<StoredEntry | null> {
  const c = await redis()
  // WATCH 这条记录：并发删除后不能把已删的记录写回来复活。
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      return await c.executeIsolated(async (db) => {
        await db.watch(k.entry(user, id))
        try {
          const raw = await db.get(k.entry(user, id))
          if (!raw) return null
          const old = JSON.parse(raw) as StoredEntry
          const entry: StoredEntry = {
            ...body,
            id,
            date,
            createdAt: old.createdAt,
            sequence: old.sequence,
            updatedAt: new Date().toISOString(),
            raw: old.raw,
            source: old.source,
            ...(old.photo ? { photo: old.photo } : {}),
          }
          await db.multi().set(k.entry(user, id), JSON.stringify(entry)).zAdd(k.index(user), { score: dayScore(date), value: id }).exec()
          return entry
        } finally {
          await db.unwatch().catch(() => {})
        }
      })
    } catch (error) {
      if (!(error instanceof WatchError) || attempt === 4) throw error
    }
  }
  throw new Error('保存冲突，请重试。')
}

export async function deleteEntry(user: string, id: string): Promise<boolean> {
  const c = await redis()
  const [removed] = await c.multi().zRem(k.index(user), id).del(k.entry(user, id)).exec()
  // 手表带来的明细跟着删。
  await forgetRow(c, ownerKey(user), id, (row) => k.entry(user, row))
  return Number(removed) > 0
}

// Entries between two days (both included), oldest day first, and within a
// day in the order they were logged.
export async function listEntries(user: string, from: string, to: string): Promise<Entry[]> {
  return showSki(user, await listStored(user, from, to))
}

export async function listStored(user: string, from: string, to: string): Promise<StoredEntry[]> {
  const c = await redis()
  const ids = await c.zRangeByScore(k.index(user), dayScore(from), dayScore(to))
  if (ids.length === 0) return []
  const entries: StoredEntry[] = []
  for (let i = 0; i < ids.length; i += 200) {
    const chunk = ids.slice(i, i + 200)
    const raws = await c.mGet(chunk.map((id) => k.entry(user, id)))
    for (const raw of raws) {
      if (!raw) continue
      try {
        entries.push(JSON.parse(raw) as StoredEntry)
      } catch {
        // skip a broken record rather than failing the whole page
      }
    }
  }
  return entries.sort((a, b) =>
    a.date === b.date ? a.createdAt.localeCompare(b.createdAt) || (a.sequence ?? 0) - (b.sequence ?? 0) : a.date.localeCompare(b.date)
  )
}

// The newest day before `before` that has anything logged, for paging the history.
export async function previousLoggedDay(user: string, before: string): Promise<string | null> {
  const c = await redis()
  const res = await c.zRangeWithScores(k.index(user), `(${dayScore(before)}`, '-inf', {
    BY: 'SCORE',
    REV: true,
    LIMIT: { offset: 0, count: 1 },
  })
  const score = res[0]?.score
  if (!score) return null
  const s = String(score)
  return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`
}

// The cottage needs only calendar days, never the contents or photos of a workout.
export async function workoutDays(user: string, today: string) {
  const rows = await (await redis()).zRangeWithScores(k.index(user), 19700101, dayScore(today), { BY: 'SCORE' })
  return new Set(rows.map(row => row.score)).size
}

// Everything logged up to a day (both ends included), for records.
export async function listUpTo(user: string, to: string): Promise<Entry[]> {
  return listEntries(user, '1970-01-01', to)
}

// The weekly AI summary, kept so it is written once per week.
export interface WeeklySummary {
  week: string // Monday, YYYY-MM-DD
  text: string
  createdAt: string
  entries: number // how many entries it was based on
}

const summaryKey = (u: string, week: string) => `wk:${u}:summary:${week}`

export async function getSummary(user: string, week: string): Promise<WeeklySummary | null> {
  const raw = await (await redis()).get(summaryKey(user, week))
  if (!raw) return null
  try {
    return JSON.parse(raw) as WeeklySummary
  } catch {
    return null
  }
}

export async function saveSummary(user: string, summary: WeeklySummary): Promise<void> {
  // kept for a year; older summaries are not shown anywhere
  await (await redis()).set(summaryKey(user, summary.week), JSON.stringify(summary), { EX: 60 * 60 * 24 * 400 })
}

// The AI analysis of one entry, kept until the entry changes.
export interface EntryAnalysis {
  fingerprint: string
  text: string
  facts: string
  createdAt: string
}

const analysisKey = (u: string, id: string) => `wk:${u}:analysis:${id}`

export async function getAnalysis(user: string, id: string): Promise<EntryAnalysis | null> {
  const raw = await (await redis()).get(analysisKey(user, id))
  if (!raw) return null
  try {
    return JSON.parse(raw) as EntryAnalysis
  } catch {
    return null
  }
}

export async function saveAnalysis(user: string, id: string, analysis: EntryAnalysis): Promise<void> {
  await (await redis()).set(analysisKey(user, id), JSON.stringify(analysis), { EX: 60 * 60 * 24 * 400 })
}

export async function deleteAnalysis(user: string, id: string): Promise<void> {
  await (await redis()).del(analysisKey(user, id))
}

// Goals, kept as one list.
const goalsKey = (u: string) => `wk:${u}:goals`
export const MAX_GOALS = 20

// Edit one routine or measurement at a time so separate devices don't replace each other's data.
type Collection = 'routines' | 'measurements'
export async function library(user: string, kind: Collection) {
  const values = await (await redis()).hVals('wk:' + user + ':' + kind)
  return values.map((v) => (kind === 'routines' ? Routine : Measurement).parse(JSON.parse(v)))
}

export async function changeItem(user: string, kind: Collection, id: string, value?: Routine | Measurement) {
  const key = 'wk:' + user + ':' + kind
  const db = await redis()
  if (value) await db.hSet(key, id, JSON.stringify(value))
  else await db.hDel(key, id)
  return library(user, kind)
}

export async function getGoals(user: string): Promise<Goal[]> {
  const raw = await (await redis()).get(goalsKey(user))
  if (!raw) return []
  try {
    const list = JSON.parse(raw)
    return Array.isArray(list)
      ? list.flatMap((g) => {
          const ok = Goal.safeParse(g)
          return ok.success ? [ok.data] : []
        })
      : []
  } catch {
    return []
  }
}

export async function saveGoals(user: string, goals: Goal[]): Promise<void> {
  await (await redis()).set(goalsKey(user), JSON.stringify(goals.slice(0, MAX_GOALS)))
}

// Where every goal stands, marking the ones just reached. "hits" are the goals
// reached for the first time (the weekly one: first time this week).
export async function checkGoals(user: string, today: string): Promise<{ progress: GoalProgress[]; hits: GoalProgress[] }> {
  const goals = await getGoals(user)
  if (goals.length === 0) return { progress: [], hits: [] }
  const [entries, settings] = await Promise.all([listUpTo(user, today), getSettings(user)])
  const progress = goals.map((g) => goalProgress(g, entries, settings, today))
  const { goals: marked, hits } = markReached(progress, today)
  if (hits.length > 0) await saveGoals(user, marked)
  const byId = new Map(marked.map((g) => [g.id, g]))
  return { progress: progress.map((p) => ({ ...p, goal: byId.get(p.goal.id) ?? p.goal })), hits }
}
