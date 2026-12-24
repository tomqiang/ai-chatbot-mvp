// 课桌乱斗的规则。一帧一帧走（每秒 60 帧），输入只有几个按键。
//
// 两台设备各跑各的，只交换按键，所以同样的按键必须得到同样的结果：
// 这里只用加减乘除和开方，随机数自己算，不碰时间、不用 Math.sin。
// 整个局面是一个能拷贝的小对象，联机时可以退回几帧重算（见 netplay.ts）。

export type Side = 0 | 1
export type CardId = 'spring' | 'heavy' | 'long' | 'quick' | 'glue' | 'fist' | 'light'

export const CARDS: { id: CardId; name: string; text: string }[] = [
  { id: 'spring', name: '弹簧鞋', text: '在空中能多跳一次。' },
  { id: 'heavy', name: '书包很沉', text: '挨推时飞得近一些。' },
  { id: 'long', name: '长尺子', text: '推得更远，够得着更多。' },
  { id: 'quick', name: '手快', text: '出手前的准备短一些。' },
  { id: 'glue', name: '502 胶', text: '扒边能扒两次，时间也更久。' },
  { id: 'fist', name: '铁皮文具盒', text: '推人更有劲。' },
  { id: 'light', name: '飞毛腿', text: '跑得更快。' },
]

// 按键
export const LEFT = 1
export const RIGHT = 2
export const JUMP = 4
export const PUSH = 8
export const DOWN = 16
export const PICK = 32 // 32、64、96 是挑第 1、2、3 张
export const AGAIN = 128

export const WINS = 4
export const BELL = 30 * 60 // 30 秒打铃，台子开始掉
export const HALF = 32 // 小人半宽
export const TALL = 94
const GRAVITY = 0.62
const FALL_MAX = 14
const WIND = 14 // 出手前至少准备这么多帧：对方看得到，也正好盖住网络延迟
const CHARGE = 34 // 按住最多再蓄这么久
const ACTIVE = 6
const KO_Y = 560
const KO_X = 900

export type Move = 'free' | 'wind' | 'push' | 'rest' | 'stun' | 'hang' | 'out'

export interface Fighter {
  x: number // 脚底中间
  y: number
  vx: number
  vy: number
  face: 1 | -1
  move: Move
  t: number // 这个动作过了几帧
  power: number // 蓄了多少力，0 到 1
  hit: boolean // 这一下推到人没有
  ground: number // 站在哪个台子上，-1 是在空中
  jumps: number // 空中还能跳几次
  hangs: number // 还能扒几次边
  edge: number // 扒着哪个台子的哪边：台子编号 * 2 + 左 0 右 1
  shaky: number // 晃：越高飞得越远
  drop: number // 往下跳时先穿过台子的帧数
}

export interface Platform {
  kind: string
  x: number // 中间
  y: number // 上表面
  w: number
  move: number // 来回移动的幅度，0 是不动
  axis: 0 | 1 // 0 左右，1 上下
  pace: number // 走一个来回要多少帧
  dx: number // 这一帧挪了多少，站在上面的人跟着走
  fall: number // 什么时候开始掉，-1 是还没定
  vy: number
}

export type Phase = 'ready' | 'fight' | 'end' | 'pick' | 'over'

export interface Game {
  seed: number
  tick: number
  phase: Phase
  t: number // 这个阶段过了几帧
  clock: number // 开打以后几帧
  round: number
  stage: number
  wins: [number, number]
  cards: [CardId[], CardId[]]
  offer: CardId[]
  loser: number // -1 是平局
  freeze: number // 推中的一瞬间两人都停一下
  hold: number // 重新接上以后先数几下再动
  last: [number, number] // 上一帧的按键
  men: [Fighter, Fighter]
  floor: Platform[]
}

// 画面和声音要的事件，不影响规则
export type Event =
  | { t: 'jump'; who: Side; air: boolean }
  | { t: 'land'; who: Side }
  | { t: 'swing'; who: Side; power: number }
  | { t: 'hit'; who: Side; power: number; x: number; y: number }
  | { t: 'clash'; x: number; y: number }
  | { t: 'hang'; who: Side }
  | { t: 'out'; who: Side; x: number; y: number }
  | { t: 'bell' }
  | { t: 'crack'; i: number }
  | { t: 'go' }

interface StageDef {
  name: string
  floor: Partial<Platform>[]
  start: [number, number][]
  order: number[] // 打铃以后按这个顺序掉
}

export const STAGES: StageDef[] = [
  {
    name: '一摞课本',
    floor: [
      { kind: 'books', x: 0, y: 90, w: 560 },
      { kind: 'ruler', x: -400, y: -20, w: 230 },
      { kind: 'pencil', x: 400, y: -20, w: 230 },
      { kind: 'ruler', x: 0, y: -130, w: 210 },
    ],
    start: [
      [-190, 90],
      [190, 90],
    ],
    order: [3, 1, 2, 0],
  },
  {
    name: '两张课桌',
    floor: [
      { kind: 'desk', x: -290, y: 70, w: 380 },
      { kind: 'desk', x: 290, y: 70, w: 380 },
      { kind: 'ruler', x: 0, y: -70, w: 200, move: 170, axis: 0, pace: 320 },
    ],
    start: [
      [-290, 70],
      [290, 70],
    ],
    order: [2, 0, 1],
  },
  {
    name: '铅笔升降机',
    floor: [
      { kind: 'case', x: 0, y: 110, w: 420 },
      { kind: 'pencil', x: -360, y: 20, w: 210, move: 120, axis: 1, pace: 260 },
      { kind: 'pencil', x: 360, y: 20, w: 210, move: -120, axis: 1, pace: 260 },
    ],
    start: [
      [-140, 110],
      [140, 110],
    ],
    order: [1, 2, 0],
  },
  {
    name: '橡皮小岛',
    floor: [
      { kind: 'rubber', x: -340, y: 40, w: 250 },
      { kind: 'rubber', x: 0, y: 130, w: 270 },
      { kind: 'rubber', x: 340, y: 40, w: 250 },
      { kind: 'ruler', x: 0, y: -100, w: 250 },
    ],
    start: [
      [-340, 40],
      [340, 40],
    ],
    order: [3, 0, 2, 1],
  },
]

export const count = (g: Game, side: Side, c: CardId) => {
  let n = 0
  for (const x of g.cards[side]) if (x === c) n++
  return n
}

function roll(g: Game, n: number): number {
  g.seed = (Math.imul(g.seed, 1664525) + 1013904223) >>> 0
  return Math.floor((g.seed / 4294967296) * n)
}

const man = (x: number, y: number, face: 1 | -1, hangs: number): Fighter => ({
  x,
  y,
  vx: 0,
  vy: 0,
  face,
  move: 'free',
  t: 0,
  power: 0,
  hit: false,
  ground: 0,
  jumps: 1,
  hangs,
  edge: -1,
  shaky: 0,
  drop: 0,
})

export function newGame(seed: number): Game {
  const g: Game = {
    seed: seed >>> 0 || 1,
    tick: 0,
    phase: 'ready',
    t: 0,
    clock: 0,
    round: 0,
    stage: 0,
    wins: [0, 0],
    cards: [[], []],
    offer: [],
    loser: -1,
    freeze: 0,
    hold: 0,
    last: [0, 0],
    men: [man(0, 0, 1, 1), man(0, 0, -1, 1)],
    floor: [],
  }
  startRound(g)
  return g
}

function startRound(g: Game) {
  g.round++
  if (g.round === 1) g.stage = 0
  else {
    // 换一个不一样的
    g.stage = (g.stage + 1 + roll(g, STAGES.length - 1)) % STAGES.length
  }
  const s = STAGES[g.stage]
  g.phase = 'ready'
  g.t = 0
  g.clock = 0
  g.loser = -1
  g.offer = []
  g.freeze = 0
  g.floor = s.floor.map((p) => ({ kind: 'ruler', x: 0, y: 0, w: 100, move: 0, axis: 0, pace: 1, dx: 0, fall: -1, vy: 0, ...p }))
  g.men = [0, 1].map((i) => {
    const m = man(s.start[i][0], s.start[i][1], i === 0 ? 1 : -1, 1 + count(g, i as Side, 'glue'))
    m.jumps = 1 + count(g, i as Side, 'spring')
    m.ground = g.floor.findIndex((p) => p.y === m.y && Math.abs(p.x - m.x) <= p.w / 2)
    return m
  }) as [Fighter, Fighter]
}

// 三角波，-1 到 1，从 0 开始往上
function wave(t: number, pace: number): number {
  const k = ((t % pace) + pace) % pace
  const q = pace / 4
  return k < q ? k / q : k < 3 * q ? 2 - k / q : k / q - 4
}

export const pushReach = (g: Game, side: Side) => 74 * (1 + 0.35 * count(g, side, 'long'))
export const windTime = (g: Game, side: Side) => Math.max(8, WIND - 3 * count(g, side, 'quick'))

export function clone(g: Game): Game {
  return {
    ...g,
    wins: [g.wins[0], g.wins[1]],
    cards: [g.cards[0].slice(), g.cards[1].slice()],
    offer: g.offer.slice(),
    last: [g.last[0], g.last[1]],
    men: [{ ...g.men[0] }, { ...g.men[1] }],
    floor: g.floor.map((p) => ({ ...p })),
  }
}

// 走一帧，直接改 g
export function step(g: Game, a: number, b: number): Event[] {
  const ev: Event[] = []
  g.tick++
  const press: [number, number] = [a & ~g.last[0], b & ~g.last[1]]
  const keys: [number, number] = [a, b]
  g.last = [a, b]
  if (g.hold > 0) {
    g.hold--
    return ev
  }
  g.t++
  if (g.phase === 'ready') {
    platforms(g, ev)
    for (const m of g.men) ride(g, m)
    if (g.t >= 100) {
      g.phase = 'fight'
      g.t = 0
      ev.push({ t: 'go' })
    }
    return ev
  }
  if (g.phase === 'pick') {
    const p = press[g.loser] >> 5
    const n = p & 3
    if (n && g.offer[n - 1]) {
      g.cards[g.loser].push(g.offer[n - 1])
      startRound(g)
    }
    return ev
  }
  if (g.phase === 'over') {
    if (g.t > 40 && (press[0] | press[1]) & AGAIN) {
      g.wins = [0, 0]
      g.cards = [[], []]
      g.round = 0
      startRound(g)
    }
    return ev
  }
  if (g.freeze > 0) {
    g.freeze--
    return ev
  }
  g.clock++
  if (g.phase === 'fight' && g.clock === BELL) ev.push({ t: 'bell' })
  platforms(g, ev)
  for (const i of [0, 1] as Side[]) drive(g, i, g.phase === 'fight' ? keys[i] : 0, g.phase === 'fight' ? press[i] : 0, ev)
  strike(g, ev)
  apart(g)
  if (g.phase === 'fight') {
    const out = g.men.map((m) => m.y > KO_Y || m.x < -KO_X || m.x > KO_X || m.y < -1100)
    if (out[0] || out[1]) {
      out.forEach((o, i) => {
        if (!o) return
        const m = g.men[i]
        ev.push({ t: 'out', who: i as Side, x: m.x, y: m.y })
        m.move = 'out'
      })
      g.phase = 'end'
      g.t = 0
      g.loser = out[0] && out[1] ? -1 : out[0] ? 0 : 1
      if (g.loser >= 0) g.wins[1 - g.loser]++
    }
  } else if (g.t >= 95) {
    if (g.loser < 0) startRound(g)
    else if (g.wins[1 - g.loser] >= WINS) {
      g.phase = 'over'
      g.t = 0
    } else {
      g.phase = 'pick'
      g.t = 0
      const pool = CARDS.map((c) => c.id).filter((c) => count(g, g.loser as Side, c) < 2)
      g.offer = []
      while (g.offer.length < 3) g.offer.push(pool.splice(roll(g, pool.length), 1)[0])
    }
  }
  return ev
}

function platforms(g: Game, ev: Event[]) {
  const s = STAGES[g.stage]
  if (g.clock >= BELL) {
    // 每 3 秒掉一块，最后那块多撑一会儿
    const n = Math.floor((g.clock - BELL) / 180)
    s.order.forEach((i, k) => {
      if (k <= n && g.floor[i].fall < 0) {
        g.floor[i].fall = g.clock + (k === s.order.length - 1 ? 240 : 80)
        ev.push({ t: 'crack', i })
      }
    })
  }
  g.floor.forEach((p, i) => {
    const d = s.floor[i]
    const x0 = p.x
    if (p.move && (p.fall < 0 || g.clock < p.fall)) {
      const k = wave(g.phase === 'ready' ? 0 : g.clock, p.pace)
      if (p.axis === 0) p.x = d.x! + p.move * k
      else p.y = d.y! + p.move * k
    }
    p.dx = p.x - x0
    if (p.fall >= 0 && g.clock >= p.fall) {
      p.vy = Math.min(p.vy + 0.5, 16)
      p.y += p.vy
    }
  })
}

// 站着的人跟着台子走
function ride(g: Game, m: Fighter) {
  if (m.ground < 0) return
  const p = g.floor[m.ground]
  m.x += p.dx
  m.y = p.y
}

function drive(g: Game, i: Side, keys: number, press: number, ev: Event[]) {
  const m = g.men[i]
  m.t++
  if (m.move === 'out') return
  if (m.drop > 0) m.drop--
  const fast = 5.3 * (1 + 0.16 * count(g, i, 'light'))
  const dir = (keys & RIGHT ? 1 : 0) - (keys & LEFT ? 1 : 0)

  if (m.move === 'hang') {
    const p = g.floor[m.edge >> 1]
    const right = m.edge & 1
    m.x = p.x + (right ? 1 : -1) * (p.w / 2 + HALF * 0.72)
    m.y = p.y + TALL * 0.86
    m.vx = m.vy = 0
    if (press & JUMP) {
      m.move = 'free'
      m.t = 0
      m.vy = -13.2
      m.vx = (right ? -1 : 1) * 3.4
      ev.push({ t: 'jump', who: i, air: false })
    } else if (press & DOWN || m.t > 78 + 40 * count(g, i, 'glue') || (p.fall >= 0 && g.clock > p.fall + 12)) {
      m.move = 'free'
      m.t = 0
      m.vy = 1
    }
    return
  }

  ride(g, m)
  const down = m.ground >= 0
  if (m.move === 'stun') {
    if (down) m.vx *= 0.9
    else m.vx *= 0.992
    if (m.t >= m.power) {
      m.move = 'free'
      m.t = 0
    }
  } else {
    const slow = m.move === 'wind' ? 0.35 : m.move === 'rest' ? 0.45 : 1
    if (m.move === 'push') m.vx *= down ? 0.93 : 0.97
    else if (dir) {
      const want = dir * fast * slow
      const grip = down ? 0.95 : 0.52
      if (m.vx < want) m.vx = Math.min(want, m.vx + grip)
      else if (m.vx > want) m.vx = Math.max(want, m.vx - grip)
      if (m.move === 'free') m.face = dir as 1 | -1
    } else m.vx *= down ? 0.76 : 0.95
    if (Math.abs(m.vx) < 0.02) m.vx = 0

    if (press & JUMP && (m.move === 'free' || m.move === 'rest')) {
      if (down) {
        m.vy = -13.4
        m.ground = -1
        ev.push({ t: 'jump', who: i, air: false })
      } else if (m.jumps > 0) {
        m.jumps--
        m.vy = -12.2
        ev.push({ t: 'jump', who: i, air: true })
      }
    }
    if (press & DOWN && down && m.move === 'free') {
      m.drop = 10
      m.ground = -1
      m.vy = 2
    }
    if (m.move === 'free' && press & PUSH) {
      m.move = 'wind'
      m.t = 0
      m.power = 0
      m.hit = false
      if (dir) m.face = dir as 1 | -1
    } else if (m.move === 'wind') {
      const w = windTime(g, i)
      m.power = Math.max(0, Math.min(1, (m.t - w) / CHARGE))
      if (m.t >= w && (!(keys & PUSH) || m.t >= w + CHARGE + 20)) {
        m.move = 'push'
        m.t = 0
        m.vx = m.face * (6.4 + 4 * m.power)
        if (m.ground < 0) m.vy = Math.min(m.vy, 1) - 1.5
        ev.push({ t: 'swing', who: i, power: m.power })
      }
    } else if (m.move === 'push' && m.t >= ACTIVE) {
      m.move = 'rest'
      m.t = 0
    } else if (m.move === 'rest' && m.t >= (m.hit ? 12 : 22)) {
      m.move = 'free'
      m.t = 0
    }
  }

  // 走一步
  const y0 = m.y
  m.x += m.vx
  if (m.ground >= 0) {
    const p = g.floor[m.ground]
    if (Math.abs(m.x - p.x) > p.w / 2 + HALF * 0.45) m.ground = -1
  }
  if (m.ground < 0) {
    m.vy = Math.min(FALL_MAX, m.vy + GRAVITY * (m.vy < 0 && keys & JUMP && m.move !== 'stun' ? 0.86 : 1))
    m.y += m.vy
    if (m.vy >= 0 && !m.drop) {
      for (let k = 0; k < g.floor.length; k++) {
        const p = g.floor[k]
        // 台子自己也会动：和它上一帧的位置比
        const was = p.y - (p.vy > 0 ? p.vy : 0)
        if (y0 <= was + 9 && m.y >= p.y && Math.abs(m.x - p.x) <= p.w / 2 + HALF * 0.45) {
          m.ground = k
          m.y = p.y
          if (m.vy > 5) ev.push({ t: 'land', who: i })
          m.vy = 0
          m.jumps = 1 + count(g, i, 'spring')
          m.hangs = 1 + count(g, i, 'glue')
          break
        }
      }
    }
    if (m.ground < 0 && m.vy > 0 && m.hangs > 0 && !m.drop && (m.move === 'free' || (m.move === 'rest' && m.t > 8))) grab(g, m, i, ev)
  }
}

function grab(g: Game, m: Fighter, i: Side, ev: Event[]) {
  for (let k = 0; k < g.floor.length; k++) {
    const p = g.floor[k]
    if (p.fall >= 0 && g.clock > p.fall) continue
    const hands = m.y - TALL * 0.86
    if (hands < p.y - 10 || hands > p.y + 26) continue
    for (const s of [0, 1]) {
      const edge = p.x + (s ? 1 : -1) * (p.w / 2)
      const off = (m.x - edge) * (s ? 1 : -1)
      if (off < 0 || off > 46) continue
      m.move = 'hang'
      m.t = 0
      m.hangs--
      m.edge = k * 2 + s
      m.face = s ? -1 : 1
      m.jumps = Math.max(m.jumps, 1)
      ev.push({ t: 'hang', who: i })
      return
    }
  }
}

function strike(g: Game, ev: Event[]) {
  const on = g.men.map((m) => m.move === 'push' && !m.hit)
  const reach = ([0, 1] as Side[]).map((i) => {
    if (!on[i]) return false
    const m = g.men[i]
    const o = g.men[1 - i]
    if (o.move === 'out') return false
    const ahead = (o.x - m.x) * m.face
    return ahead > -18 && ahead < pushReach(g, i) + HALF && Math.abs(o.y - m.y) < TALL * 0.82
  })
  if (reach[0] && reach[1]) {
    // 两边同时推：一起弹开
    for (const m of g.men) {
      m.hit = true
      m.move = 'rest'
      m.t = 0
      m.vx = -m.face * 8
      if (m.ground < 0) m.vy = -3
    }
    g.freeze = 4
    ev.push({ t: 'clash', x: (g.men[0].x + g.men[1].x) / 2, y: (g.men[0].y + g.men[1].y) / 2 - TALL / 2 })
    return
  }
  for (const i of [0, 1] as Side[]) {
    if (!reach[i]) continue
    const m = g.men[i]
    const o = g.men[1 - i]
    const k = 1 + 0.75 * m.power + 0.16 * count(g, i, 'fist')
    const light = 1 / (1 + 0.17 * count(g, (1 - i) as Side, 'heavy'))
    m.hit = true
    o.shaky = Math.min(160, o.shaky + 15 * k)
    // 头几下只是推个趔趄，越晃飞得越远
    o.vx = m.face * (5.6 + o.shaky * 0.105) * (0.8 + 0.2 * k) * light
    o.vy = -(4 + o.shaky * 0.052) * (0.85 + 0.15 * k) * light
    o.ground = -1
    o.move = 'stun'
    o.t = 0
    o.power = 13 + o.shaky * 0.17
    o.face = -m.face as 1 | -1
    g.freeze = m.power > 0.6 ? 7 : 4
    ev.push({ t: 'hit', who: i, power: Math.min(1, m.power * 0.5 + o.shaky / 200), x: (m.x + o.x) / 2, y: o.y - TALL * 0.55 })
  }
}

// 两个人不能叠在一起
function apart(g: Game) {
  const [a, b] = g.men
  if (a.move === 'out' || b.move === 'out' || a.move === 'hang' || b.move === 'hang') return
  if (Math.abs(a.y - b.y) > TALL * 0.7) return
  const d = b.x - a.x
  const gap = HALF * 1.7
  if (d >= gap || d <= -gap) return
  const s = d > 0 || (d === 0 && a.face === 1) ? 1 : -1
  const k = (gap - d * s) * 0.18
  a.x -= s * k
  b.x += s * k
}

export function digest(g: Game): number {
  let h = 17
  const add = (v: number) => {
    h = (Math.imul(h, 31) + Math.round(v * 256)) | 0
  }
  add(g.tick)
  add(g.seed % 65536)
  add(g.wins[0] * 8 + g.wins[1])
  add(g.t)
  for (const m of g.men) {
    add(m.x)
    add(m.y)
    add(m.vx)
    add(m.vy)
    add(m.shaky)
    add(m.t)
  }
  for (const p of g.floor) add(p.x + p.y)
  return h
}
