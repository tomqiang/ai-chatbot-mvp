import type { Round } from '@/features/golf/lib/schema'
import { FOCUS } from '@/public/golf/focus.mjs'
import type { ClubFacts, FocusId } from './golfAnalysis'
import type { Practice, PracticeBlock } from './schema'

// 练习计划：按想练的方面和有多少时间，从写好的练习里拼。没有 AI。
// 每一项都写清楚要做到什么、怎么量、之前是多少。之前没有数就空着，这次记下来当起点。
// 页面里直接算（换时间马上变），所以这里不碰数据库。

export interface PracticeFacts {
  chances: { id: FocusId; fact: string; rounds: number }[] // 记分卡看出来的
  clubs: ClubFacts[] // 用得多的几支杆
  side: string | null // 开球偏向那句
  indoor: boolean // 只有室内或者带棚的地方
}

type Item = Pick<PracticeBlock, 'title' | 'club' | 'target' | 'measure' | 'finish'> & {
  rate: number // 一分钟大约几球，0 = 不数球
  swing?: boolean
  base?: (f: PracticeFacts) => string
  outside?: boolean // 要有真草或者果岭
}

const about = (id: FocusId) => (f: PracticeFacts) => f.chances.find((c) => c.id === id)?.fact ?? ''
const club = (name: string) => (f: PracticeFacts) => {
  const c = f.clubs.find((x) => x.club === name)
  if (!c) return ''
  return [c.carry !== null ? `落点距离中位数 ${c.carry} ${c.unit}${c.spread !== null ? `，一半的球差 ${c.spread} ${c.unit} 以内` : ''}（${c.shots} 球）` : '', c.sided >= 5 ? `偏右 ${c.right}、偏左 ${c.left}（${c.sided} 球）` : ''].filter(Boolean).join('。')
}
const both = (...fs: ((f: PracticeFacts) => string)[]) => (f: PracticeFacts) => fs.map((x) => x(f)).filter(Boolean).join('。').replace(/。+/g, '。')

const DRIVER: Item = { title: '一号木方向', club: '1号木', rate: 0.9, target: '选一条和球道差不多宽的线，球落在里面', measure: '每一球记在线里、偏左还是偏右', finish: '最后 10 球里有 6 球在线里', swing: true, base: both(club('1号木'), about('driver')) }
const IRON: Item = { title: '7 号铁距离', club: '7号铁', rate: 1, target: '同样的挥杆，落点前后差不多远', measure: '连着 10 球，记每球的落点距离', finish: '10 球里 7 球落在前后 10 码内', swing: true, base: club('7号铁') }
const WEDGE: Item = { title: '挖起杆定距离', club: 'S杆', rate: 1, target: '30、50、70 码轮着打，不连着打同一个距离', measure: '落在目标 5 码内算一次', finish: '15 球里 7 球在 5 码内', base: both(club('S杆'), about('short')) }
const CHIP: Item = { title: '果岭边切球', club: 'A杆', rate: 0.8, target: '每次换一个位置，停在一推能进的圈里（约 1 米半）', measure: '停在圈里算一次', finish: '10 球里 5 球停在圈里', outside: true, base: about('short') }
const LAG: Item = { title: '长推定距离', club: '推杆', rate: 0.8, target: '6、9、12 米各推几次，停在洞口一臂内', measure: '两推之内推完算一次', finish: '10 次里 8 次两推推完', base: both(about('three-putt'), about('putting')) }
const SHORT_PUTT: Item = { title: '一米五短推', club: '推杆', rate: 1.2, target: '围着洞口换位置推', measure: '推进算一次', finish: '10 次里 7 次推进', base: about('putting') }
const TEE_SAFE: Item = { title: '保守的开球', club: '3号木', rate: 0.8, target: '选一支不会打飞的杆，只求在场内', measure: '没出去、没进树算一次', finish: '10 球里 8 球留在场内', swing: true, base: about('penalty') }
const PLAN: Item = { title: '在脑子里打三个洞', club: null, rate: 0.4, target: '按常去球场的三个洞，换着杆一球一球打完', measure: '每一杆先说好落点，打到差不多的地方算一次', finish: '三个洞都没有打飞', base: both(about('management'), about('big-number')) }
const BAIL: Item = { title: '救球只求回到球道', club: '8号铁', rate: 0.7, target: '想象球在树后，低飞打回球道，不攻果岭', measure: '低、直、短算一次', finish: '10 球里 7 球做到', base: about('big-number') }

const MAIN: Record<FocusId, Item[]> = {
  driver: [DRIVER, TEE_SAFE],
  penalty: [TEE_SAFE, DRIVER],
  approach: [IRON, { ...WEDGE, base: club('S杆') }],
  short: [CHIP, WEDGE],
  putting: [SHORT_PUTT, LAG],
  'three-putt': [LAG, SHORT_PUTT],
  management: [PLAN, TEE_SAFE],
  'big-number': [BAIL, PLAN],
}
// 主要的练完，换一样不同的：全挥的配推杆，推杆的配铁杆
const OTHER: Record<FocusId, Item> = { driver: LAG, penalty: LAG, approach: LAG, short: SHORT_PUTT, putting: IRON, 'three-putt': IRON, management: LAG, 'big-number': LAG }

export const LENGTHS = [15, 30, 45, 60, 90] as const
export const FOCUS_IDS = Object.keys(FOCUS) as FocusId[]

/** 时间怎么分：15 分钟只练一样，30 分钟加热身，再长就加第二样和换一样练。 */
function parts(minutes: number): number[] {
  if (minutes < 25) return [0, minutes, 0, 0]
  const warm = Math.min(10, Math.max(5, Math.round((minutes * 0.15) / 5) * 5))
  const left = minutes - warm
  if (minutes < 40) return [warm, left, 0, 0]
  if (minutes < 55) {
    const last = Math.round((left * 0.35) / 5) * 5
    return [warm, left - last, 0, last]
  }
  const second = Math.round((left * 0.3) / 5) * 5
  const last = Math.round((left * 0.25) / 5) * 5
  return [warm, left - second - last, second, last]
}

const id = (i: number) => `b${i}`
function block(i: number, x: Item, minutes: number, f: PracticeFacts): PracticeBlock {
  const balls = x.rate ? Math.max(5, Math.round((minutes * x.rate) / 5) * 5) : null
  return { id: id(i), title: x.title, minutes, balls, club: x.club, target: x.target, measure: x.measure, finish: x.finish, baseline: (x.base?.(f) ?? '').slice(0, 200), swing: !!x.swing, done: false, hit: null, of: null, note: '' }
}

export function makePractice(focus: FocusId, minutes: number, f: PracticeFacts, round: string | null = null): Practice {
  const [warm, main, second, last] = parts(minutes)
  const fit = (x: Item) => !(f.indoor && x.outside)
  const [first, next] = MAIN[focus].filter(fit)
  const blocks: PracticeBlock[] = []
  if (warm) blocks.push({ id: id(0), title: '热身', minutes: warm, balls: 10, club: null, target: '从半挥开始，慢慢打到全挥', measure: '', finish: '身体活动开了', baseline: '', swing: false, done: false, hit: null, of: null, note: '' })
  if (first) blocks.push(block(blocks.length, first, main + (next || !second ? 0 : second), f))
  if (second && next) blocks.push(block(blocks.length, next, second, f))
  if (last) blocks.push(block(blocks.length, OTHER[focus], last, f))
  const chance = f.chances.find((c) => c.id === focus)
  const why = chance ? (chance.rounds > 1 ? `最近 ${chance.rounds} 场有记分卡的球里，${chance.fact}` : `最近一场有记分卡的球：${chance.fact}`) : focus === 'driver' && f.side ? f.side : ''
  return { focus, why: why.slice(0, 300), round, blocks, feel: null, keep: '', drop: '' }
}

export const totalMinutes = (p: Practice) => p.blocks.reduce((n, b) => n + b.minutes, 0)
export const ballsDone = (p: Practice) => p.blocks.filter((b) => b.done).reduce((n, b) => n + Math.max(b.of ?? 0, b.balls ?? 0), 0)
/** 一句话说练得怎样：「一号木方向 7/10，长推定距离 8/10」。 */
export const resultLine = (p: Practice) =>
  p.blocks
    .filter((b) => b.done && b.of)
    .map((b) => `${b.title} ${b.hit ?? 0}/${b.of}`)
    .join('，')

// ---- 练了以后有没有变 ----
interface Rate {
  value: number
  of: number // 数了几个洞
  rounds: number
}
export interface Effect {
  plan: string
  date: string
  focus: FocusId
  name: string // 比的是什么
  before: Rate
  after: Rate
  text: string
}

type Hole = Round['card'][number]
const has = (n: number | null | undefined): n is number => n !== null && n !== undefined
/** 每个方面拿哪个数来比。都按「每 18 洞几次」或者百分比，9 洞和 18 洞就能放一起。 */
const MEASURE: Partial<Record<FocusId, { name: string; unit: '次' | '%' | '推'; use: (h: Hole) => boolean; count: (h: Hole) => number }>> = {
  driver: { name: '上球道', unit: '%', use: (h) => h.par > 3 && h.fairway !== null, count: (h) => +!!h.fairway },
  penalty: { name: '每 18 洞罚杆', unit: '次', use: () => true, count: (h) => h.penalty },
  approach: { name: '标准杆上果岭', unit: '%', use: (h) => has(h.putts), count: (h) => +(h.score! - h.putts! <= h.par - 2) },
  short: { name: '标准杆上果岭', unit: '%', use: (h) => has(h.putts), count: (h) => +(h.score! - h.putts! <= h.par - 2) },
  putting: { name: '每洞推杆', unit: '推', use: (h) => has(h.putts), count: (h) => h.putts! },
  'three-putt': { name: '每 18 洞三推', unit: '次', use: (h) => has(h.putts), count: (h) => +(h.putts! >= 3) },
  'big-number': { name: '每 18 洞多 3 杆以上', unit: '次', use: () => true, count: (h) => +(h.score! - h.par >= 3) },
  management: { name: '每 18 洞多 3 杆以上', unit: '次', use: () => true, count: (h) => +(h.score! - h.par >= 3) },
}

function rate(rounds: Pick<Round, 'card'>[], focus: FocusId): Rate | null {
  const m = MEASURE[focus]
  if (!m) return null
  const holes = rounds.flatMap((r) => r.card.filter((h) => h.score && m.use(h)))
  if (holes.length < 6) return null
  const sum = holes.reduce((n, h) => n + m.count(h), 0)
  const value = m.unit === '%' ? Math.round((sum / holes.length) * 100) : m.unit === '推' ? Math.round((sum / holes.length) * 10) / 10 : Math.round((sum / holes.length) * 180) / 10
  return { value, of: holes.length, rounds: rounds.length }
}

const showRate = (focus: FocusId, r: Rate) => {
  const u = MEASURE[focus]!.unit
  return `${r.value}${u === '%' ? '%' : ` ${u}`}`
}

/**
 * 练完某一项以后下过场的，拿练之前最多 3 场和之后最多 3 场比。
 * 只摆数字，不说是练习带来的：场地、天气、运气都会变。
 */
export function effects(plans: { id: string; date: string; status: string; practice: Practice | null }[], rounds: Pick<Round, 'date' | 'card'>[]): Effect[] {
  const cards = [...rounds].filter((r) => r.card.some((h) => h.score)).sort((a, b) => b.date.localeCompare(a.date))
  const out: Effect[] = []
  const seen = new Set<string>()
  for (const p of [...plans].filter((x) => x.status === 'completed' && x.practice).sort((a, b) => b.date.localeCompare(a.date))) {
    const focus = p.practice!.focus as FocusId
    if (!MEASURE[focus] || seen.has(focus)) continue
    // 当天的球分不清是练之前还是之后打的，两边都不算
    const before = rate(cards.filter((r) => r.date < p.date).slice(0, 3), focus)
    const after = rate(cards.filter((r) => r.date > p.date).slice(-3), focus)
    if (!before || !after) continue
    seen.add(focus)
    const name = MEASURE[focus]!.name
    out.push({ plan: p.id, date: p.date, focus, name, before, after, text: `${name}：练之前 ${showRate(focus, before)}（${before.rounds} 场 ${before.of} 洞），之后 ${showRate(focus, after)}（${after.rounds} 场 ${after.of} 洞）` })
  }
  return out
}
