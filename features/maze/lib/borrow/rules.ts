// 《借光》一局的状态和每一帧怎么变。这里不碰画面，方便测试，也方便以后联机。

import { DX, DY, type Dir, type Pair, type PlayerInput } from '../types'
import { gateOpen, lit, solve, tryMove, type Block, type Level, type Move, type Who } from './level'

export const SPEED = 6.2 // 格/秒
export const PING_TIME = 3.5 // 「照这里」亮几秒

export type BorrowEvent =
  | { type: 'step'; who: Who }
  | { type: 'star'; who: Who }
  | { type: 'blocked'; who: Who; why: Exclude<Block, 'wall'> }
  | { type: 'ping'; who: Who }
  | { type: 'gate'; open: boolean }
  | { type: 'fog'; who: Who } // 靠搭档的灯走进了雾墙
  | { type: 'home'; who: Who } // 站上了自己的出口
  | { type: 'win' }

export interface Borrow {
  level: Level
  pos: Pair<number>
  from: Pair<number>
  t: Pair<number> // 从 from 走到 pos 走了多少，1 = 到了
  face: Pair<Dir>
  got: number // 捡到的星星，按位
  steps: Pair<number>
  mine: Pair<boolean> // 这台设备管哪个人；联机时另一个人由对方的消息来动
  rush: Pair<number> // 对方的走法攒多了就走快一点追上
  safe: Pair<number> // 最近一次站着的、不是雾墙的格子
  jam: number // 两个人同时困在雾里多久了
  wish: Pair<{ dir: Dir; until: number } | null> // 还在走上一格时就按下的方向，到了马上用
  held: Pair<Dir[]> // 上一帧按着的方向，用来看出哪个是新按的
  time: number
  won: boolean
  ping: Pair<{ at: number; until: number } | null>
  bump: Pair<{ dir: Dir; at: number; why: Block } | null> // 撞上了什么，画面用来抖一下
  hint: Move[]
  open: boolean[] // 两种石门现在开着没有
}

export function newBorrow(level: Level, mine: Pair<boolean> = [true, true]): Borrow {
  return {
    level,
    pos: [level.start[0], level.start[1]],
    from: [level.start[0], level.start[1]],
    t: [1, 1],
    face: [1, 1],
    got: 0,
    steps: [0, 0],
    mine,
    rush: [1, 1],
    safe: [level.start[0], level.start[1]],
    jam: 0,
    wish: [null, null],
    held: [[], []],
    time: 0,
    won: false,
    ping: [null, null],
    bump: [null, null],
    hint: [],
    open: [false, false],
  }
}

export const total = (g: Borrow) => g.steps[0] + g.steps[1]
export const allStars = (g: Borrow) => g.got === (1 << g.level.stars.length) - 1

// 三颗星：过关、星星捡齐、步数不超过目标。
export function rating(g: Borrow): number {
  return g.won ? 1 + (allStars(g) ? 1 : 0) + (total(g) <= g.level.par ? 1 : 0) : 0
}

export function stepBorrow(g: Borrow, dt: number, input: Pair<PlayerInput>): BorrowEvent[] {
  const events: BorrowEvent[] = []
  if (g.won) return events
  g.time += dt
  for (let i = 0; i < 2; i++) {
    const who = i as Who
    if (input[who].action && g.mine[who]) {
      g.ping[who] = { at: g.pos[who], until: g.time + PING_TIME }
      events.push({ type: 'ping', who })
    }
    const ping = g.ping[who]
    if (ping && ping.until < g.time) g.ping[who] = null
    const dirs = input[who].dirs
    const pressed = dirs.find((d) => !g.held[who].includes(d))
    if (pressed !== undefined && g.t[who] < 1) g.wish[who] = { dir: pressed, until: g.time + 0.22 }
    g.held[who] = dirs.slice()
    let left = dt * SPEED * g.rush[who]
    // 一帧里可能走完这一格又开始下一格，剩下的时间接着用，走起来才不会一顿一顿。
    for (let guard = 0; guard < 4 && left > 0; guard++) {
      if (g.t[who] < 1) {
        const use = Math.min(left, 1 - g.t[who])
        g.t[who] += use
        left -= use
        if (g.t[who] < 0.9999) break
        g.t[who] = 1
        if (g.level.cells[g.pos[who]] !== '~') g.safe[who] = g.pos[who]
        if (g.pos[who] === g.level.exit[who]) events.push({ type: 'home', who })
      }
      if (!g.mine[who]) break
      const wish = g.wish[who]
      const want = wish && wish.until >= g.time && !dirs.includes(wish.dir) ? [wish.dir, ...dirs] : dirs
      const go = choose(g, who, want)
      g.wish[who] = null
      if (!go) break
      g.face[who] = go.dir
      if (typeof go.to !== 'number') {
        const last = g.bump[who]
        if (go.to !== 'wall' && (!last || last.dir !== go.dir || g.time - last.at > 0.55)) {
          g.bump[who] = { dir: go.dir, at: g.time, why: go.to }
          events.push({ type: 'blocked', who, why: go.to })
        }
        break
      }
      g.steps[who]++
      moveTo(g, who, go.to, events)
      if (g.hint.length) {
        // 照着提示走就把走过的那一步去掉，走别的路就把提示收起来。
        const n = g.hint.findIndex((m) => m.who === who)
        if (n >= 0 && g.hint[n].dir === go.dir) g.hint.splice(n, 1)
        else g.hint = []
      }
    }
  }
  unjam(g, dt)
  for (let k = 0; k < 2; k++) {
    if (!g.level.gates.some((x) => x.gate === k)) continue
    const open = gateOpen(g.level, k, g.pos)
    if (open !== g.open[k]) {
      g.open[k] = open
      events.push({ type: 'gate', open })
    }
  }
  if (g.t[0] === 1 && g.t[1] === 1 && g.pos[0] === g.level.exit[0] && g.pos[1] === g.level.exit[1]) {
    g.won = true
    events.push({ type: 'win' })
  }
  return events
}

// 走进一格：换位置、捡星星。对方的走法收到后也从这里走。
export function moveTo(g: Borrow, who: Who, to: number, events: BorrowEvent[]) {
  g.from[who] = g.pos[who]
  g.pos[who] = to
  g.t[who] = 0
  g.bump[who] = null
  events.push(g.level.cells[to] === '~' ? { type: 'fog', who } : { type: 'step', who })
  g.level.stars.forEach((s, k) => {
    if (s.at === to && s.who === who && !(g.got & (1 << k))) {
      g.got |= 1 << k
      events.push({ type: 'star', who })
    }
  })
}

// 联机时两边差一点点时间，可能同时借着对方的光走进雾里，结果谁也照不到谁。
// 真的卡住了就各自退回上一格，不用重来。
function unjam(g: Borrow, dt: number) {
  const dark = (who: Who) => g.t[who] === 1 && g.level.cells[g.pos[who]] === '~' && !lit(g.level)[g.pos[1 - who]][g.pos[who]]
  g.jam = dark(0) && dark(1) ? g.jam + dt : 0
  if (g.jam < 0.8) return
  g.jam = 0
  for (const who of [0, 1] as Who[]) {
    if (!g.mine[who]) continue
    g.from[who] = g.pos[who]
    g.pos[who] = g.safe[who]
    g.t[who] = 0
  }
}

// 两个方向一起按时，先走能走的那个：贴着墙提前按拐弯，到路口就拐过去。
function choose(g: Borrow, who: Who, dirs: Dir[]): { dir: Dir; to: number | Block } | null {
  let first: { dir: Dir; to: number | Block } | null = null
  for (const dir of dirs) {
    const to = tryMove(g.level, g.pos, who, dir)
    if (typeof to === 'number') return { dir, to }
    if (!first || (first.to === 'wall' && to !== 'wall')) first = { dir, to }
  }
  return first
}

// 提示：接下来最多 6 步，走到下一次要靠搭档的地方为止。星星还没捡齐也只管带路去出口。
export function showHint(g: Borrow): boolean {
  const best = solve(g.level, { pos: g.pos, got: g.got })
  if (!best || !best.moves.length) return false
  g.hint = best.moves.slice(0, 6)
  return true
}

export function cellOf(l: Level, at: number, m: Move): number {
  return at + DX[m.dir] + DY[m.dir] * l.w
}
