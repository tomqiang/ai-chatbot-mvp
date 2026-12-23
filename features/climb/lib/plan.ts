import { addDays } from '@/features/workout/lib/dates'
import type { Hold, Try } from './schema'

// 为什么掉。顺序就是按钮的顺序。放在这里而不是 schema.ts，
// 页面打包时就不会把 zod 带进首屏。
export const WHYS = [
  { id: 'foot', name: '脚掉了' },
  { id: 'hand', name: '手脱了' },
  { id: 'swing', name: '甩出去了' },
  { id: 'reach', name: '够不到' },
  { id: 'pump', name: '没劲了' },
  { id: 'fear', name: '没敢出手' },
] as const
export type Why = (typeof WHYS)[number]['id']
export const whyName = (id: Why) => WHYS.find((w) => w.id === id)!.name

// 从尝试里算出：卡在哪一步、为什么掉、下次怎么试。全是数数，没有 AI。

type Climb = { holds: Hold[]; tries: Try[] }

// 一次尝试换成步数（从 1 数起，最后一步是顶）。
export interface Go {
  day: string
  from: number
  to: number
  fell: number | null
  why: Why | null
}

export function goes(line: Climb): Go[] {
  const at = new Map(line.holds.map((h, i) => [h.id, i + 1]))
  const top = line.holds.length
  return line.tries.map((t) => ({
    day: t.day,
    from: (t.from && at.get(t.from)) || 1,
    to: (t.to && at.get(t.to)) || top,
    fell: t.fell ? (at.get(t.fell) ?? null) : null,
    why: t.why,
  }))
}

export const isSend = (g: Go, top: number) => g.fell === null && g.from === 1 && g.to === top

// 同一步掉满这么多次，就不再从头爬，拆开练。这个数是我们定的，不是研究结论。
export const ISOLATE_AFTER = 3
// 看最近这么多次掉落，过了的难点不会一直占着。
const RECENT_FALLS = 12

export interface Summary {
  top: number
  total: number
  days: number
  falls: number[] // 每一步掉过几次
  best: number // 从头爬最高到第几步
  sent: string | null // 第一次完成的日子
  whys: { why: Why; count: number }[]
  crux: { step: number; count: number; recent: number; why: Why | null } | null
}

function countWhys(list: Go[]) {
  return WHYS.map((w) => ({ why: w.id as Why, count: list.filter((g) => g.fell !== null && g.why === w.id).length }))
    .filter((w) => w.count > 0)
    .sort((a, b) => b.count - a.count)
}

export function summary(line: Climb): Summary {
  const list = goes(line)
  const top = line.holds.length
  const falls = Array<number>(top).fill(0)
  for (const g of list) if (g.fell) falls[g.fell - 1]++
  const recent = list.filter((g) => g.fell !== null).slice(-RECENT_FALLS)
  let crux: Summary['crux'] = null
  for (let i = recent.length - 1; i >= 0; i--) {
    const step = recent[i].fell!
    const n = recent.filter((g) => g.fell === step).length
    if (!crux || n > crux.recent) {
      crux = { step, count: falls[step - 1], recent: n, why: countWhys(recent.filter((g) => g.fell === step))[0]?.why ?? null }
    }
  }
  return {
    top,
    total: list.length,
    days: new Set(list.map((g) => g.day)).size,
    falls,
    best: Math.max(0, ...list.filter((g) => g.from === 1).map((g) => g.fell ?? g.to)),
    sent: list.find((g) => isSend(g, top))?.day ?? null,
    whys: countWhys(list),
    crux,
  }
}

// 掉的原因 -> 出手前想的一件事。
export const CUES: Record<Why, string> = {
  foot: '出手前先把脚踩死，用脚趾扣住点',
  hand: '先把手的抓点调好再发力，别硬扣',
  swing: '出手前收紧核心，用一条腿抵住墙防甩',
  reach: '先把髋移过去，再伸手',
  pump: '前面爬快一点，能抖手的地方抖一下',
  fear: '先单独练这一下，看好落点再出手',
}

export interface Step {
  text: string
  done: boolean
  from: number
  to: number
}
export interface Plan {
  title: string
  steps: Step[]
  now: Step | null // 现在该做的那一步
  cue: string | null
}

export function stepName(n: number, top: number) {
  return n === top ? '顶' : `第 ${n} 步`
}

export function plan(line: Climb): Plan {
  const s = summary(line)
  const { top, crux } = s
  const whole = (text: string, done = false): Step => ({ text, done, from: 1, to: top })
  if (s.sent) return { title: '这条线完成了', steps: [], now: null, cue: null }
  if (!crux || crux.recent < ISOLATE_AFTER) {
    const now = whole(s.total ? '接着从头爬，看是不是总掉在同一步' : '从头爬一次，看掉在哪一步')
    return { title: s.total ? '还在找难点' : '先摸一遍', steps: [now], now, cue: null }
  }
  const c = crux.step
  const list = goes(line)
  const since = list.slice(list.map((g) => g.fell).lastIndexOf(c) + 1)
  const a = Math.max(1, c - 1)
  const b = Math.min(top, c + 1)
  const link = Math.max(1, c - 2)
  if (a === 1 && b === top) {
    const now = whole('线很短，直接从头爬')
    return { title: `${stepName(c, top)}卡住你`, steps: [now], now, cue: crux.why ? CUES[crux.why] : null }
  }
  const passed = since.filter((g) => g.from <= a && g.to >= b && (g.fell === null || g.fell > b)).length
  const linked = since.some((g) => g.from <= link && g.to === top && g.fell === null)
  const steps: Step[] = [{ text: `从${stepName(a, top)}起步，只练 ${a} → ${b === top ? '顶' : b}，连过 2 次`, done: passed >= 2, from: a, to: b }]
  // 从第 1 步连到顶就是从头爬，不用分成两条
  if (link > 1) steps.push({ text: `从${stepName(link, top)}连到顶`, done: passed >= 2 && linked, from: link, to: top })
  steps.push(whole('从头爬'))
  return {
    title: `${stepName(c, top)}卡住你`,
    steps,
    now: steps.find((x) => !x.done) ?? null,
    cue: crux.why ? CUES[crux.why] : null,
  }
}

// 休息多久（秒）：拆开摸动作约 1 分钟，全力一次约 5 分钟。
export function restSeconds(from: number): number {
  return from === 1 ? 300 : 60
}

// 今天从头爬的高点在往下掉：最近三次都比今天最好的低两步以上。
export function fading(line: Climb, today: string): boolean {
  const list = goes(line).filter((g) => g.day === today && g.from === 1)
  if (list.length < 5) return false
  const reach = list.map((g) => g.fell ?? g.to)
  const best = Math.max(...reach)
  return reach.slice(-3).every((r) => r <= best - 2)
}

// 昨天也磕过（5 次以上）：连着两天磕难线，恢复不过来。
export function backToBack(lines: Climb[], today: string): boolean {
  const yesterday = addDays(today, -1)
  return lines.reduce((n, l) => n + l.tries.filter((t) => t.day === yesterday).length, 0) >= 5
}

// 所有线放在一起，最常因为什么掉。少于 10 次不下结论。
export const ENOUGH_FALLS = 10
export function weakness(lines: (Climb & { angle: string | null })[]) {
  const falls = (list: typeof lines) => list.flatMap((l) => goes(l).filter((g) => g.fell !== null && g.why))
  const steep = falls(lines.filter((l) => l.angle === 'overhang' || l.angle === 'roof'))
  const all = falls(lines)
  const use = steep.length >= ENOUGH_FALLS ? steep : all
  return { steep: use === steep && steep.length > 0, total: use.length, whys: countWhys(use), enough: use.length >= ENOUGH_FALLS }
}

// 本机先改一遍，服务器再改一遍，用的是同一份规则。重复发送不会多记一次。
export function addTry<T extends Climb>(line: T, item: Try): T {
  if (line.tries.some((t) => t.id === item.id)) return line
  return { ...line, tries: [...line.tries, item].sort((x, y) => x.at.localeCompare(y.at)) }
}
export function dropTry<T extends Climb>(line: T, id: string): T {
  return { ...line, tries: line.tries.filter((t) => t.id !== id) }
}

// 改岩点之后，指向被删掉的点的记录挪到后面最近还在的点，没有就挪到前面的。
export function moveTries(old: Hold[], next: Hold[], tries: Try[]): Try[] {
  const keep = new Set(next.map((h) => h.id))
  const swap = (id: string | null) => {
    if (id === null || keep.has(id)) return id
    const i = old.findIndex((h) => h.id === id)
    const near = old.slice(i + 1).find((h) => keep.has(h.id)) ?? old.slice(0, Math.max(0, i)).reverse().find((h) => keep.has(h.id))
    return near?.id ?? next[next.length - 1].id
  }
  // to 为 null 是「到当时的顶」。后来在顶上又加了新点，旧记录不能跟着涨：
  // 没爬过新顶的完成会变成完成，练到旧顶的也会变成练到新顶。旧顶还在、
  // 但已经不是最后一个时，把 to 钉在旧顶上。旧顶被删掉则仍是到新顶
  // （线变短了，之前的完成照样算）。
  const oldTop = old[old.length - 1]?.id
  const pinTop = oldTop && keep.has(oldTop) && next[next.length - 1]?.id !== oldTop ? oldTop : null
  return tries.map((t) => ({ ...t, from: swap(t.from), to: t.to === null && pinTop ? pinTop : swap(t.to), fell: swap(t.fell) }))
}

// 一次尝试记进来之前先看合不合理：步数要在范围内、从低到高，日期不能在
// 未来（设备时钟错了或接口被乱调时，别把健身记录写到明年）。today 是服务器
// 的 UTC 日期，用户当地日期最多比它晚两天（时区差）。
export function tryProblem(line: Climb, item: Try, today: string): string | null {
  if (item.day > addDays(today, 2)) return '这次尝试的日期在未来，检查一下设备时间。'
  const at = new Map(line.holds.map((h, i) => [h.id, i + 1]))
  const from = item.from ? at.get(item.from) : 1
  const to = item.to ? at.get(item.to) : line.holds.length
  const fell = item.fell ? at.get(item.fell) : null
  if (!from || !to || (item.fell && !fell)) return '岩点改过了，这一次没记上，请重新记。'
  if (from >= to) return '起步要比练到的那一步低。'
  if (fell !== null && fell !== undefined && (fell < from || fell > to)) return '掉的那一步不在这次爬的范围内。'
  return null
}
