// 一局的答案。同一个种子两台设备算出来一样，每次新开一局换一个种子，换边再玩也不会背答案。

export type Rand = () => number

export function rng(seed: number): Rand {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const int = (r: Rand, n: number) => Math.floor(r() * n)
const pick = <T>(r: Rand, list: readonly T[]): T => list[int(r, list.length)]
export function shuffle<T>(r: Rand, list: readonly T[]): T[] {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = int(r, i + 1)
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

// ---- 收银机：密码是某件玩具的修理费 ----

export const PATIENTS = ['小火车', '木马', '不倒翁', '陀螺'] as const

export interface Till {
  who: number // 便条上写的是哪一件
  price: number[]
}

function till(r: Rand): Till {
  const price: number[] = []
  while (price.length < PATIENTS.length) {
    const p = 105 + int(r, 880)
    if (price.every((q) => Math.abs(p - q) > 9)) price.push(p)
  }
  return { who: int(r, PATIENTS.length), price }
}

// ---- 工具柜：按套圈从上到下的颜色按按钮 ----

export const COLORS = ['粉', '黄', '绿', '蓝', '紫'] as const
// 木圈是把白模型染色，染完会暗一截，所以给它一套亮的
export const RING_HEX = ['#ffa39c', '#ffd67e', '#7ccfa8', '#7cbcf0', '#cdb0f5'] as const
export const COLOR_HEX = ['#e2706c', '#ecb04c', '#4f9a78', '#4d86b8', '#9a7cc0'] as const

// ---- 八音盒：黄鸭子站在哪一层，那一拍就在哪一排 ----

export type Toy = 'duck' | 'mduck' | 'bear' | 'rocket' | 'robot' | 'ball' | 'rings' | 'blocks'
const FILLER: Toy[] = ['bear', 'rocket', 'robot', 'ball', 'rings', 'blocks']
export const BEATS = 6

// shelf[层][列]，0 层是最上面。
function shelf(r: Rand): { shelf: (Toy | null)[][]; tune: number[] } {
  let tune: number[]
  do tune = Array.from({ length: BEATS }, () => int(r, 3))
  while (new Set(tune).size < 3 || tune.some((v, i) => i > 1 && v === tune[i - 1] && v === tune[i - 2]))
  const rows: (Toy | null)[][] = [[], [], []]
  for (let c = 0; c < BEATS; c++) for (let k = 0; k < 3; k++) rows[k][c] = tune[c] === k ? 'duck' : r() < 0.1 ? null : pick(r, FILLER)
  // 三只薄荷色的鸭子不算数，八音盒盖子上画的是黄鸭子。
  for (const c of shuffle(r, [0, 1, 2, 3, 4, 5]).slice(0, 3)) rows[(tune[c] + 1 + int(r, 2)) % 3][c] = 'mduck'
  return { shelf: rows, tune }
}

// ---- 发条鸭：直走，撞到东西就右转 ----

export const COLS = 5
export const ROWS = 4
export const FURNITURE = ['凳子', '木箱', '小柜子'] as const
export const cellName = (i: number) => `${'ABCD'[Math.floor(i / COLS)]}${(i % COLS) + 1}`
export const DX = [1, 0, -1, 0] // 0 往列变大的方向，1 往行变大的方向，2、3 反过来
export const DY = [0, 1, 0, -1]

export interface Lane {
  start: number
  dir: number
  goals: number[] // 两节电池掉在哪两格
}
export interface Maze extends Lane {
  furn: number[] // 三件家具一开始在哪
}

export interface Walk {
  path: { cell: number; dir: number }[] // 每一步站在哪、朝哪；原地转弯也算一步
  got: number[] // 走到第几步捡到的电池
  found: boolean // 两节都捡到了
}

export function walk(m: Lane, furn: readonly number[]): Walk {
  let cell = m.start
  let dir = m.dir
  const path = [{ cell, dir }]
  const got: number[] = []
  const had = new Set<number>()
  const seen = new Set<number>([cell * 4 + dir])
  for (;;) {
    const x = (cell % COLS) + DX[dir]
    const y = Math.floor(cell / COLS) + DY[dir]
    const next = y * COLS + x
    if (x < 0 || x >= COLS || y < 0 || y >= ROWS || furn.includes(next)) dir = (dir + 3) % 4
    else cell = next
    path.push({ cell, dir })
    if (m.goals.includes(cell) && !had.has(cell)) {
      had.add(cell)
      got.push(path.length - 1)
      if (had.size === m.goals.length) return { path, got, found: true }
    }
    if (seen.has(cell * 4 + dir)) return { path, got, found: false } // 又走回老路，绕圈了
    seen.add(cell * 4 + dir)
  }
}

export const freeCells = (m: Lane) => Array.from({ length: COLS * ROWS }, (_, i) => i).filter((i) => i !== m.start && !m.goals.includes(i))

// 三件家具所有的摆法里，能让鸭子把两节电池都捡到的。
export function mazeAnswers(m: Lane): number[][] {
  const free = freeCells(m)
  const out: number[][] = []
  for (let a = 0; a < free.length; a++)
    for (let b = a + 1; b < free.length; b++)
      for (let c = b + 1; c < free.length; c++) {
        const f = [free[a], free[b], free[c]]
        if (walk(m, f).found) out.push(f)
      }
  return out
}

// 从现在的摆法到一个答案，最少要挪几件。
export const mazeMoves = (now: readonly number[], answer: readonly number[]) => 3 - answer.filter((i) => now.includes(i)).length

// 全部试过一遍挑出来的：空屋子走不通，只摆一件也走不通，摆对的不到九分之一。出发格、方向、两节电池。
export const LANES: readonly (readonly [number, number, number, number])[] = [
  [0, 0, 6, 12], [0, 0, 6, 13], [0, 0, 7, 11], [0, 0, 7, 13], [0, 0, 8, 11], [0, 0, 8, 12],
  [15, 0, 6, 12], [15, 0, 6, 13], [15, 0, 7, 11], [15, 0, 7, 13], [15, 0, 8, 11], [15, 0, 8, 12],
  [1, 1, 7, 13], [1, 1, 8, 12], [2, 1, 8, 11], [3, 1, 6, 12], [3, 1, 7, 11],
]

function maze(r: Rand): Maze {
  const [start, dir, a, b] = pick(r, LANES)
  const lane = { start, dir, goals: [a, b] }
  const good = mazeAnswers(lane)
  for (;;) {
    const furn = shuffle(r, freeCells(lane)).slice(0, 3)
    if (good.every((g) => mazeMoves(furn, g) >= 2)) return { ...lane, furn }
  }
}

// ---- 机器人：看它的样子，按说明书回应 ----

export const EYES = ['圆', '方', '弯'] as const
export const LAMPS = ['红', '黄', '蓝'] as const
export const MOVES = ['拍拍头', '握左边的手', '握右边的手', '按按肚子'] as const
export const ROUNDS = 3

export interface Face {
  eyes: number
  lamp: number
  belly: number // 肚子上亮几盏灯，1 到 3
}
export interface Rule {
  eyes?: number
  lamp?: number
  belly?: number
  move: number
}

export const matches = (rule: Rule, f: Face) =>
  (rule.eyes === undefined || rule.eyes === f.eyes) && (rule.lamp === undefined || rule.lamp === f.lamp) && (rule.belly === undefined || rule.belly === f.belly)
export const ruleFor = (rules: readonly Rule[], f: Face) => rules.findIndex((rule) => matches(rule, f))

function manual(r: Rand): Rule[] {
  const e = shuffle(r, [0, 1, 2])
  const l = shuffle(r, [0, 1, 2])
  const m = shuffle(r, [0, 1, 2, 3])
  return [{ lamp: l[0], eyes: e[0], move: m[0] }, { belly: 1 + int(r, 3), move: m[1] }, { eyes: e[1], move: m[2] }, { lamp: l[1], move: m[3] }, { move: m[0] }]
}

// 三张脸各对上一条不同的规矩，而且至少有一张会同时对上后面的规矩。答错了换三张新的（salt 加一）。
export function faces(rules: readonly Rule[], seed: number, salt: number): Face[] {
  const r = rng(seed * 31 + salt * 977 + 5)
  const all: Face[] = []
  for (let eyes = 0; eyes < 3; eyes++) for (let lamp = 0; lamp < 3; lamp++) for (let belly = 1; belly <= 3; belly++) all.push({ eyes, lamp, belly })
  for (;;) {
    const three = shuffle(r, all).slice(0, ROUNDS)
    const which = three.map((f) => ruleFor(rules, f))
    const tricky = three.some((f, i) => rules.slice(which[i] + 1, -1).some((rule) => matches(rule, f) && rule.move !== rules[which[i]].move))
    if (new Set(which).size === ROUNDS && tricky) return three
  }
}

// ---- 装箱：五件玩具各有各的心愿 ----

export const FRIENDS = ['小熊', '小鸭', '小兔', '小象', '火箭'] as const
export type Wish =
  | { k: 'end'; a: number; side: 0 | 1 } // 在最左、最右
  | { k: 'mid'; a: number }
  | { k: 'notend'; a: number }
  | { k: 'near'; a: number; b: number }
  | { k: 'apart'; a: number; b: number }
  | { k: 'left'; a: number; b: number } // a 在 b 左边

export function wishText(w: Wish): string {
  const a = FRIENDS[w.a]
  if (w.k === 'end') return `${a}要住最${w.side ? '右' : '左'}边`
  if (w.k === 'mid') return `${a}要住正中间`
  if (w.k === 'notend') return `${a}怕冷，不住两头`
  const b = FRIENDS[w.b]
  if (w.k === 'near') return `${a}要紧挨着${b}`
  if (w.k === 'apart') return `${a}不想挨着${b}`
  return `${a}要在${b}的左边`
}

// at[玩具] 是它住第几格
export function granted(w: Wish, at: readonly number[]): boolean {
  const a = at[w.a]
  if (w.k === 'end') return a === (w.side ? 4 : 0)
  if (w.k === 'mid') return a === 2
  if (w.k === 'notend') return a > 0 && a < 4
  const b = at[w.b]
  if (w.k === 'near') return Math.abs(a - b) === 1
  if (w.k === 'apart') return Math.abs(a - b) > 1
  return a < b
}

const ORDERS: number[][] = (() => {
  const out: number[][] = []
  const go = (left: number[], done: number[]) => {
    if (!left.length) out.push(done)
    left.forEach((v, i) => go([...left.slice(0, i), ...left.slice(i + 1)], [...done, v]))
  }
  go([0, 1, 2, 3, 4], [])
  return out
})()
export const packAnswers = (wishes: readonly Wish[]) => ORDERS.filter((at) => wishes.every((w) => granted(w, at)))

function wishes(r: Rand): { wishes: [Wish[], Wish[]]; at: number[] } {
  for (;;) {
    const at = shuffle(r, [0, 1, 2, 3, 4])
    const true_: Wish[] = []
    for (let a = 0; a < 5; a++) {
      if (at[a] === 0 || at[a] === 4) true_.push({ k: 'end', a, side: at[a] ? 1 : 0 })
      else true_.push({ k: 'notend', a })
      if (at[a] === 2) true_.push({ k: 'mid', a })
      for (let b = 0; b < 5; b++) {
        if (a === b) continue
        if (Math.abs(at[a] - at[b]) === 1) true_.push({ k: 'near', a, b })
        else true_.push({ k: 'apart', a, b })
        if (at[a] < at[b]) true_.push({ k: 'left', a, b })
      }
    }
    const six = shuffle(r, true_).slice(0, 6)
    const kinds = new Set(six.map((w) => w.k))
    if (kinds.size < 4 || six.filter((w) => w.k === 'end' || w.k === 'mid').length > 1) continue
    if (six.filter((w) => w.k === 'near').length > 2) continue
    const halves: [Wish[], Wish[]] = [six.slice(0, 3), six.slice(3)]
    // 合起来只有一种住法；只看自己那一半，至少还剩五种。
    if (packAnswers(six).length !== 1 || halves.some((h) => packAnswers(h).length < 5)) continue
    // 每一条都有用，没有废话。
    if (six.some((_, i) => packAnswers(six.filter((__, j) => j !== i)).length === 1)) continue
    return { wishes: halves, at }
  }
}

// ---- 搬家单：照着走，找到新店 ----

export const MAP_W = 5
export const MAP_H = 5
export interface Leg {
  turn: 0 | 1 | -1 // 先往哪转：0 直走，1 右转，-1 左转
  go: number
}
export interface Trip {
  start: number
  legs: Leg[]
  goal: number
}

// 地图上 0 上 1 右 2 下 3 左；从最下面一排出门，脸朝上。
const MX = [0, 1, 0, -1]
const MY = [-1, 0, 1, 0]
export function travel(start: number, legs: readonly Leg[]): number[] | null {
  let x = start % MAP_W
  let y = Math.floor(start / MAP_W)
  let d = 0
  const path = [start]
  for (const leg of legs) {
    d = (d + leg.turn + 4) % 4
    for (let i = 0; i < leg.go; i++) {
      x += MX[d]
      y += MY[d]
      if (x < 0 || x >= MAP_W || y < 0 || y >= MAP_H) return null
      path.push(y * MAP_W + x)
    }
  }
  return path
}

function trip(r: Rand): Trip {
  for (;;) {
    const start = (MAP_H - 1) * MAP_W + int(r, MAP_W)
    const legs: Leg[] = [{ turn: 0, go: 1 + int(r, 3) }]
    for (let i = 0; i < 4; i++) legs.push({ turn: r() < 0.5 ? 1 : -1, go: 1 + int(r, 3) })
    const path = travel(start, legs)
    if (!path || new Set(path).size !== path.length) continue
    // 中间要有一段是往下走的，那时候左右最容易说反。
    let d = 0
    let down = false
    for (const leg of legs) {
      d = (d + leg.turn + 4) % 4
      if (d === 2) down = true
    }
    if (down) return { start, legs, goal: path[path.length - 1] }
  }
}

export interface Setup {
  seed: number
  till: Till
  rings: number[] // 从上到下的颜色
  shelf: (Toy | null)[][]
  tune: number[]
  maze: Maze
  manual: Rule[]
  wishes: [Wish[], Wish[]]
  home: number[] // 每件玩具该住第几格
  trip: Trip
}

const made = new Map<number, Setup>()
export function setupOf(seed: number): Setup {
  const old = made.get(seed)
  if (old) return old
  const r = rng(seed)
  const w = wishes(r)
  const s: Setup = { seed, till: till(r), rings: shuffle(r, [0, 1, 2, 3, 4]), ...shelf(r), maze: maze(r), manual: manual(r), wishes: w.wishes, home: w.at, trip: trip(r) }
  if (made.size > 8) made.clear()
  made.set(seed, s)
  return s
}
