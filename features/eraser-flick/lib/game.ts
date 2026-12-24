// 弹橡皮的规则。全是纯函数：两台设备拿到同样的操作，就得到同样的局面。
//
// 一盘：先赢 3 局。一局：轮流弹，把对方的橡皮全弄下桌（或者跳起来盖住）就赢。
// 输的人挑一张文具卡，这一盘后面都有效，下一局还先弹。

import { boxPoints, makeBody, step, still, type Body, type StepEvents, type World } from './physics'

export type Side = 0 | 1
export type CardId = 'giant' | 'glue' | 'extra' | 'hops' | 'wall' | 'double'

export interface Card {
  id: CardId
  name: string
  text: string
}

export const CARDS: Card[] = [
  { id: 'giant', name: '加大号', text: '你最大的那块再大一圈、更重。' },
  { id: 'glue', name: '双面胶', text: '你的橡皮都粘一点，不容易被撞远。' },
  { id: 'extra', name: '藏了一块', text: '每局多一块小橡皮。' },
  { id: 'hops', name: '练过指法', text: '每局多一次挑弹。' },
  { id: 'wall', name: '尺子挡边', text: '你身后的桌边立一把尺子。' },
  { id: 'double', name: '手快', text: '每局第一次出手可以连弹两下。' },
]

export const WINS = 3
export const HOPS = 1
export const BELL = 10 // 弹完这么多下就打铃
export const SHRINK = 32 // 打铃以后每弹一下，桌子每边缩这么多
export const MAX_SHRINK = 12 // 再怎么拖，桌子也会缩到站不住
export const TURN_SECONDS = 25
const DESK = { x: 500, y: 260 }

export interface Shot {
  id: number
  dx: number // 整数，-1000 到 1000；长度就是力气，1000 是最大
  dy: number
  hop: boolean
}

export type Action =
  | ({ t: 'flick' } & Shot)
  | { t: 'skip' } // 时间到了没弹
  | { t: 'pick'; card: CardId }
  | { t: 'next' } // 平局后再来一局
  | { t: 'again' } // 再来一盘

export type Phase = 'aim' | 'moving' | 'pick' | 'draw' | 'over'

export interface Game {
  seed: number
  n: number // 已经做过几个操作，联机时用来对齐
  phase: Phase
  round: number
  layout: string
  turn: Side
  more: number // 这一手弹完还能接着弹几下
  flicks: number // 这一局弹了几下
  hops: [number, number]
  wins: [number, number]
  cards: [CardId[], CardId[]]
  offer: CardId[] // 给输家挑的三张
  loser: Side | null
  world: World
}

// 整数随机数，两边一样
function roll(g: Game, n: number): number {
  g.seed = (Math.imul(g.seed, 1664525) + 1013904223) >>> 0
  return Math.floor((g.seed / 4294967296) * n)
}

export const SIZES = {
  big: { w: 138, h: 76, mass: 10.5, speed: 1230 },
  mid: { w: 112, h: 62, mass: 7, speed: 1380 },
  small: { w: 88, h: 50, mass: 4.4, speed: 1540 },
  giant: { w: 170, h: 94, mass: 17, speed: 1150 },
} as const
export type Size = keyof typeof SIZES

export const LAYOUTS: { id: string; name: string }[] = [
  { id: 'plain', name: '空课桌' },
  { id: 'ruler', name: '尺子和墨水瓶' },
  { id: 'books', name: '没收走的课本' },
  { id: 'hole', name: '老桌子的墨水洞' },
  { id: 'pencils', name: '一地铅笔' },
]

export const has = (g: Game, side: Side, c: CardId) => g.cards[side].filter((x) => x === c).length

export function newGame(seed: number): Game {
  const g: Game = {
    seed: seed >>> 0 || 1,
    n: 0,
    phase: 'aim',
    round: 0,
    layout: 'plain',
    turn: 0,
    more: 0,
    flicks: 0,
    hops: [HOPS, HOPS],
    wins: [0, 0],
    cards: [[], []],
    offer: [],
    loser: null,
    world: { bodies: [], desk: { ...DESK }, holes: [], slick: 1 },
  }
  startRound(g, roll(g, 2) as Side)
  return g
}

function octagon(r: number): number[][] {
  const k = r * 0.41421356
  return [
    [-k, -r],
    [k, -r],
    [r, -k],
    [r, k],
    [k, r],
    [-k, r],
    [-r, k],
    [-r, -k],
  ]
}

function startRound(g: Game, first: Side) {
  g.round++
  g.phase = 'aim'
  g.turn = first
  g.flicks = 0
  g.loser = null
  g.offer = []
  g.more = has(g, first, 'double')
  g.hops = [HOPS + has(g, 0, 'hops'), HOPS + has(g, 1, 'hops')]
  // 第一局空桌子，好上手；后面不连着重复
  if (g.round === 1) g.layout = 'plain'
  else {
    const rest = LAYOUTS.filter((l) => l.id !== g.layout && l.id !== 'plain')
    g.layout = rest[roll(g, rest.length)].id
  }
  const bodies: Body[] = []
  let id = 0
  for (const side of [0, 1] as Side[]) {
    const dir = side === 0 ? 1 : -1
    const put = (size: Size, x: number, y: number) => {
      const s = SIZES[size]
      const glue = has(g, side, 'glue')
      bodies.push(
        makeBody({
          id: id++,
          side,
          kind: size,
          pts: boxPoints(s.w, s.h),
          mass: s.mass,
          x: -dir * x,
          y: dir * y,
          c: dir,
          grip: 1 + glue * 0.6,
        })
      )
    }
    put(has(g, side, 'giant') ? 'giant' : 'big', 285, 0)
    put('mid', 370, -150)
    put('small', 370, 150)
    for (let k = 0; k < has(g, side, 'extra'); k++) put('small', 200 - k * 20, k % 2 ? 175 : -165)
  }
  const thing = (kind: string, pts: number[][], mass: number, x: number, y: number, c = 1, s = 0, grip = 1) => {
    const l = Math.sqrt(c * c + s * s)
    bodies.push(makeBody({ id: id++, side: -1, kind, pts, mass, x, y, c: c / l, s: s / l, grip }))
  }
  const holes: World['holes'] = []
  if (g.layout === 'ruler') {
    thing('ruler', boxPoints(230, 40), 5, 40, -95, 2, -1)
    thing('ink', octagon(42), 0, -40, 110)
  } else if (g.layout === 'books') {
    thing('book', boxPoints(130, 170), 0, 0, 0, 5, 1)
  } else if (g.layout === 'hole') {
    holes.push({ x: 0, y: -105, r: 46 }, { x: 0, y: 105, r: 46 })
  } else if (g.layout === 'pencils') {
    thing('pencil', boxPoints(190, 26), 2, 0, -140, 4, 1, 0.45)
    thing('pencil', boxPoints(190, 26), 2, 0, 0, 1, 4, 0.45)
    thing('pencil', boxPoints(190, 26), 2, 0, 140, 4, 1, 0.45)
  }
  for (const side of [0, 1] as Side[]) {
    if (!has(g, side, 'wall')) continue
    const x = side === 0 ? -488 : 488
    const long = has(g, side, 'wall') > 1 ? 420 : 240
    thing('wall', boxPoints(18, long), 0, x, 0)
  }
  g.world = { bodies, desk: { ...DESK }, holes, slick: 1 }
}

export const left = (g: Game, side: Side) => g.world.bodies.filter((b) => b.side === side && !b.out).length

// 打铃以后桌子缩了几圈
export const shrunk = (g: Game) => Math.max(0, Math.min(MAX_SHRINK, g.flicks - BELL))
// 下一手弹完桌子会不会缩：提前画出来，不搞突然袭击
export const willShrink = (g: Game) => g.flicks >= BELL && shrunk(g) < MAX_SHRINK

export function legal(g: Game, a: Action, side: Side): boolean {
  switch (a.t) {
    case 'flick': {
      if (g.phase !== 'aim' || g.turn !== side) return false
      if (!Number.isInteger(a.dx) || !Number.isInteger(a.dy)) return false
      const len = a.dx * a.dx + a.dy * a.dy
      if (len < 40 * 40 || len > 1002 * 1002) return false
      const b = g.world.bodies.find((x) => x.id === a.id)
      return !!b && b.side === side && !b.out && (!a.hop || g.hops[side] > 0)
    }
    case 'skip':
      return g.phase === 'aim' && g.turn === side
    case 'pick':
      return g.phase === 'pick' && g.loser === side && g.offer.includes(a.card)
    case 'next':
      return g.phase === 'draw'
    case 'again':
      return g.phase === 'over'
  }
}

const copy = (g: Game): Game => structuredClone(g)

// 做一个操作，返回新的局面。不合规矩的原样返回。
export function act(old: Game, a: Action, side: Side): Game {
  if (!legal(old, a, side)) return old
  const g = copy(old)
  g.n++
  if (a.t === 'flick') {
    const b = g.world.bodies.find((x) => x.id === a.id)!
    const top = SIZES[b.kind as Size].speed
    if (a.hop) {
      // 力气越大跳得越远，滞空差不多，所以高度也差不多
      g.hops[side]--
      b.vx = (a.dx / 1000) * 960
      b.vy = (a.dy / 1000) * 960
      b.vz = 560
      b.z = 0.01
    } else {
      b.vx = (a.dx / 1000) * top
      b.vy = (a.dy / 1000) * top
    }
    g.flicks++
    g.phase = 'moving'
  } else if (a.t === 'skip') {
    g.flicks++
    g.phase = 'moving' // 走一下结算，打铃也照算
  } else if (a.t === 'pick') {
    g.cards[side].push(a.card)
    startRound(g, side)
  } else if (a.t === 'next') {
    startRound(g, (1 - g.turn) as Side)
  } else {
    const fresh = newGame(g.seed)
    fresh.n = g.n
    return fresh
  }
  return g
}

const QUIET: StepEvents = { hits: [], outs: [], lands: [] }

// 走一帧。只在 moving 时有事发生，停稳以后自动结算。直接改 g。
export function tick(g: Game): StepEvents {
  if (g.phase !== 'moving') return QUIET
  const ev = step(g.world)
  if (!still(g.world)) return ev
  // 停稳了。先缩桌子，再看谁还有橡皮
  const n = shrunk(g)
  const desk = { x: DESK.x - n * SHRINK, y: DESK.y - n * SHRINK * 0.6 }
  if (desk.x < g.world.desk.x) {
    g.world.desk = desk
    for (const b of g.world.bodies) {
      if (b.out || (b.x >= -desk.x && b.x <= desk.x && b.y >= -desk.y && b.y <= desk.y)) continue
      b.out = 'fell'
      ev.outs.push({ id: b.id, how: 'fell', by: -1 })
    }
  }
  const mine = left(g, 0)
  const theirs = left(g, 1)
  if (mine && theirs) {
    if (g.more > 0) g.more--
    else {
      g.turn = (1 - g.turn) as Side
      g.more = g.flicks === 1 + has(g, (1 - g.turn) as Side, 'double') ? has(g, g.turn, 'double') : 0
    }
    g.phase = 'aim'
    return ev
  }
  if (!mine && !theirs) {
    g.phase = 'draw'
    return ev
  }
  const winner: Side = mine ? 0 : 1
  g.wins[winner]++
  g.loser = (1 - winner) as Side
  if (g.wins[winner] >= WINS) {
    g.phase = 'over'
    return ev
  }
  g.phase = 'pick'
  const pool = CARDS.map((c) => c.id).filter((c) => !(c === 'giant' && has(g, g.loser!, 'giant')) && !(c === 'wall' && has(g, g.loser!, 'wall') > 1))
  g.offer = []
  while (g.offer.length < 3) g.offer.push(pool.splice(roll(g, pool.length), 1)[0])
  return ev
}

// 不看动画，直接算到停稳：重连补局面、电脑对手想招时用。
export function settle(old: Game): Game {
  const g = copy(old)
  for (let i = 0; i < 1200 && g.phase === 'moving'; i++) tick(g)
  return g
}

// 两台设备对一下局面是不是一样
export function digest(g: Game): number {
  let h = 17
  const add = (v: number) => {
    h = (Math.imul(h, 31) + Math.round(v * 64)) | 0
  }
  add(g.n)
  add(g.turn)
  add(g.wins[0] * 8 + g.wins[1])
  for (const b of g.world.bodies) {
    add(b.out ? 1 : 0)
    if (!b.out) {
      add(b.x)
      add(b.y)
      add(b.c)
    }
  }
  return h
}
