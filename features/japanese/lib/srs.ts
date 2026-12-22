// 听词的复习安排：按记忆曲线（遗忘曲线）算下次什么时候复习。
// 用的是开源的 FSRS-6 算法和它的默认参数（墨墨背单词公开的实验也用 FSRS 系列算法）。
// 每个词记三个数：难度 d（1～10）、稳定性 s（记忆能保持多少天）、上次复习的时间。
// 记住的概率随时间下降：R = (1 + FACTOR·t/s)^DECAY，掉到 90% 时安排复习。

export type Rating = 1 | 2 | 3 // 1 忘记，2 模糊，3 认识

export interface Card {
  known?: boolean // 熟知：已经会了，不再安排复习
  s: number // 稳定性（天）
  d: number // 难度 1～10
  due: number // 下次复习时间（毫秒）
  last: number // 上次复习时间（毫秒）
  first: number // 第一次学的时间（毫秒）
  reps: number
  lapses: number // 忘记的次数
}

const W = [
  0.212, 1.2931, 2.3065, 8.2956, 6.4133, 0.8334, 3.0194, 0.001, 1.8722, 0.1666, 0.796, 1.4835, 0.0614, 0.2629, 1.6483,
  0.6014, 1.8729, 0.5425, 0.0912, 0.0658, 0.1542,
]
const DECAY = -W[20]
const FACTOR = Math.pow(0.9, 1 / DECAY) - 1
export const RETENTION = 0.9
const MAX_DAYS = 36500
export const DAY = 24 * 60 * 60 * 1000

const clampD = (d: number) => Math.min(10, Math.max(1, d))
const round = (x: number) => Math.round(x * 1000) / 1000

// 隔了 t 天还记得的概率
export function retrievability(s: number, t: number): number {
  return Math.pow(1 + (FACTOR * Math.max(0, t)) / s, DECAY)
}

// 稳定性为 s 时，多少天后记住的概率降到 RETENTION
export function intervalDays(s: number): number {
  const days = (s / FACTOR) * (Math.pow(RETENTION, 1 / DECAY) - 1)
  return Math.min(MAX_DAYS, Math.max(1, Math.round(days)))
}

const initD = (r: number) => W[4] - Math.exp(W[5] * (r - 1)) + 1

function nextD(d: number, r: Rating): number {
  const delta = -W[6] * (r - 3)
  const damped = d + ((10 - d) * delta) / 9
  return clampD(W[7] * initD(4) + (1 - W[7]) * damped)
}

function recallS(s: number, d: number, R: number, r: Rating): number {
  const hard = r === 2 ? W[15] : 1
  return s * (1 + Math.exp(W[8]) * (11 - d) * Math.pow(s, -W[9]) * (Math.exp((1 - R) * W[10]) - 1) * hard)
}

function forgetS(s: number, d: number, R: number): number {
  const long = W[11] * Math.pow(d, -W[12]) * (Math.pow(s + 1, W[13]) - 1) * Math.exp((1 - R) * W[14])
  return Math.min(long, s / Math.exp(W[17] * W[18]))
}

// 同一天里又见到这个词（比如刚才忘了，过一会儿再听）
function sameDayS(s: number, r: Rating): number {
  let inc = Math.exp(W[17] * (r - 3 + W[18])) * Math.pow(s, -W[19])
  if (r === 3) inc = Math.max(inc, 1)
  return s * inc
}

function startOfDay(ms: number): number {
  const d = new Date(ms)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

// 从今天 0 点起加 n 个日历天（夏令时切换日一天不是 24 小时，不能加毫秒）。
export function startOfDayPlus(now: number, days: number): number {
  const date = new Date(startOfDay(now))
  date.setDate(date.getDate() + days)
  date.setHours(0, 0, 0, 0)
  return date.getTime()
}

// 打分以后的新状态。忘记和模糊的词今天还要再听，所以 due 是现在；认识的按记忆曲线排到以后某一天。
export function review(card: Card | undefined, r: Rating, now = Date.now()): Card {
  let s: number
  let d: number
  if (!card) {
    s = W[r - 1]
    d = clampD(initD(r))
  } else {
    const t = (now - card.last) / DAY
    if (startOfDay(now) === startOfDay(card.last)) {
      s = sameDayS(card.s, r)
    } else {
      const R = retrievability(card.s, t)
      s = r === 1 ? forgetS(card.s, card.d, R) : recallS(card.s, card.d, R, r)
    }
    d = nextD(card.d, r)
  }
  s = Math.max(0.01, s)
  const due = r === 3 ? startOfDayPlus(now, intervalDays(s)) : now
  return {
    s: round(s),
    d: round(d),
    due,
    last: now,
    first: card?.first ?? now,
    reps: (card?.reps ?? 0) + 1,
    lapses: (card?.lapses ?? 0) + (r === 1 && card ? 1 : 0),
  }
}

// 标为熟知：一百年内不再复习。以前学过的词保留难度和次数，取消熟知时从今天重新复习。
export function markKnown(card: Card | undefined, now = Date.now()): Card {
  return {
    s: MAX_DAYS,
    d: card?.d ?? 1,
    due: startOfDayPlus(now, MAX_DAYS),
    last: now,
    first: card?.first ?? now,
    reps: card?.reps ?? 0,
    lapses: card?.lapses ?? 0,
    known: true,
  }
}

// 取消熟知。没学过就标熟知的词（reps 是 0）返回 undefined，当回新词；学过的今天重新复习。
export function unmarkKnown(card: Card, now = Date.now()): Card | undefined {
  if (card.reps === 0) return undefined
  return { ...card, s: 1, due: now, last: now, known: false }
}

// 目标日期已经过了（当天不算）。过了就不再按它赶进度。
export function goalPassed(goal: string, now = Date.now()): boolean {
  return new Date(goal + 'T00:00:00').getTime() < startOfDay(now)
}

// 设了目标日期时，每天学几个新词：剩下的新词平均分到剩下的天里（含今天），至少 5 个，最多 100 个。
// learnedToday 是今天已经学过的新词，算进今天的份额里，这样一天之内这个数不会变来变去。
export function goalPerDay(goal: string, remaining: number, learnedToday: number, now = Date.now()): number {
  const end = new Date(goal + 'T00:00:00')
  const days = Math.max(1, Math.round((end.getTime() - startOfDay(now)) / DAY) + 1)
  return Math.min(100, Math.max(5, Math.ceil((remaining + learnedToday) / days)))
}

// 按每天 perDay 个新词，剩下的词哪天能学完（返回那天 0 点的时间）。
export function finishDay(remaining: number, perDay: number, learnedToday: number, now = Date.now()): number {
  const leftToday = Math.max(0, perDay - learnedToday)
  if (remaining <= leftToday) return startOfDay(now)
  return startOfDayPlus(now, Math.ceil((remaining - leftToday) / perDay))
}

export const isDue = (c: Card, now = Date.now()) => c.due <= now
// 稳定性超过三周算「记牢了」
export const isSolid = (c: Card) => c.s >= 21

export function sameDay(a: number, b: number) {
  return startOfDay(a) === startOfDay(b)
}

export { startOfDay }
