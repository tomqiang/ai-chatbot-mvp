import { redis } from '@/features/workout/lib/storage'
import { getUsage } from '@/features/blender/lib/store'
import { siteLoginRequired } from '@/features/website-lab/auth/access'
import { lastLaDates, readSiteAi } from '@/shared/lib/aiUsage'
import { dbKey } from '@/shared/lib/dbMeter'
import { laDate } from '@/shared/lib/laDate'
import type { Day, Flow, Report } from './resources'

// 全站资源的用量。只有总数，不分是谁用的，所以受邀的人都能看。
//   overview:res:db:{YYYY-MM}  每天的数据库次数，shared/lib/dbMeter.ts 写
//   overview:res:ai            每天的 AI 花费，shared/lib/aiUsage.ts 写
//   overview:res:files         哈希，字段 = 日期，值 = 当天文件一共多少字节

const FILES = 'overview:res:files'
const KEEP_DAYS = 60
const AI_SINCE = '2026-12-22' // AI 用量从这天开始记

const toDays = (hash: Record<string, string>): Day[] =>
  Object.entries(hash)
    .map(([date, value]) => ({ date, value: Number(value) }))
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d.date) && Number.isFinite(d.value))
    .sort((a, b) => (a.date < b.date ? -1 : 1))

const lastMonth = (month: string) => {
  const [y, m] = month.split('-').map(Number)
  return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7)
}

async function readDb(today: string): Promise<Flow> {
  const db = await redis()
  const month = today.slice(0, 7)
  const [before, current] = await Promise.all([db.hGetAll(dbKey(lastMonth(month))), db.hGetAll(dbKey(month))])
  const days = [...toDays(before), ...toDays(current)]
  return { since: days[0]?.date ?? today, days }
}

async function saveFiles(today: string, bytes: number): Promise<Day[]> {
  const db = await redis()
  const days = toDays(await db.hGetAll(FILES)).filter((d) => d.date !== today)
  await db.hSet(FILES, today, String(bytes))
  const old = days.slice(0, Math.max(0, days.length - KEEP_DAYS)).map((d) => d.date)
  if (old.length > 0) await db.hDel(FILES, old)
  return days
}

async function readFiles(today: string): Promise<Report['files']> {
  const usage = await getUsage()
  if (usage.others === null) return null // 列不出文件，就不知道一共多大
  const bytes = usage.mine + usage.others
  return { bytes, ops: usage.ops, days: await saveFiles(today, bytes) }
}

function siteUsers(): string[] {
  if (!siteLoginRequired()) return ['local']
  const list = (process.env.WEBSITE_LAB_ALLOWED_EMAILS ?? '').split(',').map((s) => s.trim().toLowerCase())
  return [...new Set(list.filter(Boolean))]
}

async function readAi(today: string, now: Date): Promise<Report['ai']> {
  const dates = lastLaDates(31, now).filter((date) => date >= AI_SINCE)
  const byDate = await readSiteAi(siteUsers(), dates)
  const month = today.slice(0, 7)
  let calls = 0
  let unknown = 0
  const days: Day[] = []
  for (const date of [...dates].reverse()) {
    const day = byDate[date]
    if (!day) continue
    days.push({ date, value: day.costMicro / 1_000_000 })
    if (!date.startsWith(month)) continue
    calls += day.calls
    unknown += day.unknown
  }
  return { since: AI_SINCE, days, calls, unknown }
}

// 一样读不到，不连累其他几样。
export async function readReport(now = new Date()): Promise<Report> {
  const today = laDate(now)
  const safe = <T>(name: string, job: Promise<T>) =>
    job.catch((error) => {
      console.error(`全站资源：${name} 读不到:`, error)
      return null
    })
  const [db, files, ai] = await Promise.all([
    safe('数据库', readDb(today)),
    safe('文件', readFiles(today)),
    safe('AI', readAi(today, now)),
  ])
  return { today, db, files, ai }
}

// 定时任务每小时来一次，一天只真的记一次；其余时候只花一条命令。
export async function recordFilesDaily(now = new Date()): Promise<boolean> {
  const today = laDate(now)
  if (await (await redis()).hExists(FILES, today)) return false
  return (await readFiles(today)) !== null
}
