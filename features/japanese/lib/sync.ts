import { type Rewards } from './rewards'
import type { Study } from './journey'
import type { Card, Rating } from './srs'

// 存进度的规则：没存上的改动先留在这台设备上，联网后和服务器上的合在一起再存，
// 不让服务器的旧进度盖掉本机刚做的，也不让本机的旧进度盖掉别的设备做的。

export interface Progress extends Study {
  learned: string[]
  listen: Record<string, { level: number; at: number }>
  vocabNew?: number
  vocabStar?: string[] // 生词本
  vocabGoal?: string // 目标学完日期 YYYY-MM-DD
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

// 列表：在服务器那份上，补上本机加的，去掉本机删的。
function mergeList(base: string[] = [], local: string[] = [], server: string[] = []) {
  const removed = new Set(base.filter((x) => !local.includes(x)))
  const kept = server.filter((x) => !removed.has(x))
  const added = local.filter((x) => !base.includes(x) && !kept.includes(x))
  return [...kept, ...added]
}

// 每个字、每句话：本机改过的才拿出来比，两边都改过就用更晚的。
function mergeMarks<T extends { at: number }>(base: Record<string, T>, local: Record<string, T>, server: Record<string, T>) {
  const out = { ...server }
  for (const [key, mark] of Object.entries(local)) {
    if (same(mark, base[key])) continue
    if (!out[key] || same(out[key], base[key]) || mark.at >= out[key].at) out[key] = mark
  }
  return out
}

const dayNumber = (day: string) => {
  const [y = 0, m = 0, d = 0] = day.split('-').map(Number)
  return y * 10000 + m * 100 + d
}

function mergeRewards(base?: Rewards, local?: Rewards, server?: Rewards): Rewards | undefined {
  // 保存成功但响应丢失后重试时 server 已经等于 local，再合并会把 XP/答题数翻倍。
  if (same(local, server)) return server
  if (!local || same(local, base)) return server
  if (!server || same(server, base)) return local
  const latest = dayNumber(local.day) >= dayNumber(server.day) ? local : server
  const today = (r: Rewards | undefined, k: 'answers' | 'shadows') => (r && r.day === latest.day ? r[k] : 0)
  const count = (k: 'answers' | 'shadows') => today(server, k) + Math.max(0, today(local, k) - today(base, k))
  const streak = local.day === server.day ? Math.max(local.streak, server.streak) : latest.streak
  return {
    xp: Math.max(0, server.xp + local.xp - (base?.xp ?? 0)),
    day: latest.day,
    answers: count('answers'),
    shadows: count('shadows'),
    streak,
    best: Math.max(local.best, server.best, streak),
  }
}

function mergeJourney(base: Study['journey'], local: Study['journey'], server: Study['journey']) {
  if (!local || same(local, base)) return server
  if (!server || same(server, base)) return local
  if (local.day !== server.day) return dayNumber(local.day) > dayNumber(server.day) ? local : server
  return local.cursor >= server.cursor ? local : server
}

// base 是上次确认存在服务器上的，local 是本机现在的，server 是服务器现在的。
export function mergeProgress(base: Progress, local: Progress, server: Progress): Progress {
  if (same(local, server)) return server
  const pick = <K extends 'vocabNew' | 'vocabGoal'>(k: K) => (local[k] === base[k] ? server[k] : local[k])
  return {
    journey: mergeJourney(base.journey, local.journey, server.journey),
    rewards: mergeRewards(base.rewards, local.rewards, server.rewards),
    learned: mergeList(base.learned, local.learned, server.learned),
    listen: mergeMarks(base.listen, local.listen, server.listen),
    kana: mergeMarks(base.kana, local.kana, server.kana),
    vocabNew: pick('vocabNew'),
    vocabStar: mergeList(base.vocabStar, local.vocabStar, server.vocabStar),
    vocabGoal: pick('vocabGoal'),
  }
}

// ---------- 听词：一次打分一条，按顺序补存 ----------

export interface WordOp {
  id: string
  card?: Card // 没有就是删掉这个词的记录
  rating: Rating | 0 | 4
  at: number
  correction: boolean
}

// 把还没存上的打分放回刚从服务器读来的词上。别的设备后来又背过的词，用那边的。
export function applyWords(cards: Record<string, Card>, ops: WordOp[]): Record<string, Card> {
  const next = { ...cards }
  for (const op of ops) {
    const now = next[op.id]
    if (now && now.last > (op.card && op.rating !== 0 ? op.card.last : op.at)) continue
    if (op.card) next[op.id] = op.card
    else delete next[op.id]
  }
  return next
}

// ---------- 留在这台设备上 ----------

export function keep(key: string, value: unknown) {
  try {
    if (value === undefined) window.localStorage.removeItem(key)
    else window.localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // 存储满了或被浏览器禁用：这次开着页面时仍会补存
  }
}

export function kept<T>(key: string): T | undefined {
  try {
    const raw = window.localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : undefined
  } catch {
    return undefined
  }
}
