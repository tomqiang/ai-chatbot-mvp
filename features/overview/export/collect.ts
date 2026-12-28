import { ownerKey } from '@/features/workout/lib/auth'
import { getGoals, getSettings, library, listEntries, redis } from '@/features/workout/lib/storage'
import { getRounds, getWant } from '@/features/golf/lib/storage'
import { getLines } from '@/features/climb/lib/storage'
import { getLog as getSkiLog } from '@/features/ski/lib/storage'
import { getLog as getSwingLog } from '@/features/swing/lib/storage'
import { getProgress, getVocab } from '@/features/japanese/lib/storage'
import { listAssets } from '@/features/blender/lib/store'
import { getData } from '@/features/sports/lib/storage'
import { getBests } from '@/features/lianliankan/lib/storage'
import { getScores } from '@/features/maze/lib/storage'
import { getStats } from '@/features/animal-bomb-party/lib/storage'
import { listStories, loadStoryEntries } from '@/features/story/lib/kvStorage'

// 把一个账号在各个 app 里的东西收到一起。只读，不改任何东西；每个 app 用它自己的读法，
// 某一个读不出来只记进 problems，不影响别的。
export const SCHEMA = 'bubuqishi-export'
export const VERSION = 1

const parsed = (hash: Record<string, string>) =>
  Object.fromEntries(
    Object.entries(hash).flatMap(([k, v]) => {
      try {
        return [[k, JSON.parse(v)]]
      } catch {
        return []
      }
    })
  )

async function diary(user: string) {
  const db = await redis()
  const key = 'adventure:' + ownerKey(user)
  const [moments, book, photos] = await Promise.all([db.hGetAll(key + ':moments'), db.hGetAll(key + ':book'), db.hGetAll(key + ':photoIds')])
  return diaryRows(moments, book, photos)
}

export function diaryRows(moments: Record<string, string>, book: Record<string, string>, photos: Record<string, string>) {
  const chapters = parsed(book) as Record<string, { title?: string; chapter?: string }>
  const dates = [...new Set([...Object.keys(moments), ...Object.keys(chapters), ...Object.keys(photos)])].sort()
  return dates.map((date) => ({
    date,
    moment: moments[date] ?? '',
    title: chapters[date]?.title ?? '',
    chapter: chapters[date]?.chapter ?? '',
    photo: photos[date] ? `${date}.jpg` : null,
  }))
}

async function stories() {
  const list = await listStories()
  const out = []
  for (const s of list) {
    const chapters = await loadStoryEntries(s.storyId)
    out.push({
      id: s.storyId,
      world: s.worldId,
      createdAt: s.createdAt,
      updatedAt: s.updatedAt,
      summary: s.lastSummary ?? '',
      chapters: chapters.map(({ day, title, userEvent, storyText, createdAt }) => ({ day, title: title ?? '', event: userEvent, text: storyText, createdAt })),
    })
  }
  return out
}

async function cottage(user: string) {
  const db = await redis()
  const me = ownerKey(user)
  const [wallet, room] = await db.mGet(['cottage:wallet:' + me, 'cottage:room:' + me])
  const { guest: _guest, code: _code, ...home } = room ? JSON.parse(room) : ({} as Record<string, unknown>)
  return { spent: wallet ? (JSON.parse(wallet).spent ?? 0) : 0, room: room ? home : null }
}

const SOURCES = {
  workout: async (user: string) => {
    const [entries, goals, settings, routines, measurements] = await Promise.all([
      listEntries(user, '1970-01-01', '9999-12-31'),
      getGoals(user),
      getSettings(user),
      library(user, 'routines'),
      library(user, 'measurements'),
    ])
    return { entries, goals, settings, routines, measurements }
  },
  coach: async (user: string) => {
    const { raw: _raw, notes: _notes, ...data } = await getData(user)
    return data
  },
  golf: async (user: string) => {
    const [rounds, want] = await Promise.all([getRounds(user), getWant(user)])
    return { rounds, want }
  },
  climb: async (user: string) => ({ lines: await getLines(user) }),
  ski: getSkiLog,
  swing: getSwingLog,
  japanese: async (user: string) => {
    const [progress, words] = await Promise.all([getProgress(user), getVocab(user)])
    return { progress, words }
  },
  diary,
  story: stories,
  cottage,
  blender: async (user: string) => ({ assets: await listAssets(user) }),
  games: async (user: string) => {
    const [lianliankan, maze, bombParty] = await Promise.all([getBests(user), getScores(user), getStats(user)])
    return { lianliankan, maze, bombParty }
  },
}

type Sources = typeof SOURCES
export type ExportApps = { [K in keyof Sources]?: Awaited<ReturnType<Sources[K]>> }
export interface ExportData {
  schema: typeof SCHEMA
  version: number
  exportedAt: string
  apps: ExportApps
  problems: string[]
}

// 照片的存放地址和内部关联不导出：别人拿到文件也打不开、用不上。
const PRIVATE = new Set(['url', 'pathname', 'delivery', 'syncId', 'fingerprint'])
export function clean<T>(value: T): T {
  if (Array.isArray(value)) return value.map(clean) as T
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(
    Object.entries(value)
      .filter(([k]) => !PRIVATE.has(k))
      .map(([k, v]) => [k, clean(v)])
  ) as T
}

export async function collect(user: string, now = new Date()): Promise<ExportData> {
  const apps: Record<string, unknown> = {}
  const problems: string[] = []
  for (const [name, read] of Object.entries(SOURCES)) {
    try {
      apps[name] = clean(await read(user))
    } catch (error) {
      console.error('导出时读不出来:', name, error)
      problems.push(name)
    }
  }
  // 全都读不出来就是数据库断了，别给一份空的
  if (problems.length === Object.keys(SOURCES).length) throw new Error('数据库暂时读不到')
  return { schema: SCHEMA, version: VERSION, exportedAt: now.toISOString(), apps: apps as ExportApps, problems }
}

/** 日记的照片，一张一张读。 */
export async function* diaryPhotos(user: string) {
  const db = await redis()
  const key = 'adventure:' + ownerKey(user)
  const ids = await db.hGetAll(key + ':photoIds')
  for (const date of Object.keys(ids).sort()) {
    const photo = await db.hGet(key + ':photos', ids[date])
    const base64 = photo?.split(',')[1]
    if (base64) yield { name: `日记照片/${date}.jpg`, data: Buffer.from(base64, 'base64') }
  }
}
