// 《一人一半》的规则。两个人开同一只小鸟：一个只管左右，一个只管上下，它自己会一直往前跑。
// 每秒 60 小步，全用整数，同样的按键一定跑出同样的结果。联机时晚到的按键就靠倒回去重算。

import type { Dir, Pair } from '../types'
import { distances, open, type HalfLevel } from './level'

export const TICK = 60
export const UNIT = 6000 // 一格分成多少份
const RUN = 480 // 小鸟每小步走多少：一秒 4.8 格
const KEEP = 24 // 松手以后，这一下还记 0.4 秒，早按一点也算数
const GRACE = 130 // 离开旗子以后过多久石头掉下来
const DOWN = 40 // 被撞到以后躺多久
const SWAP = 26 // 换手时停一下，让两个人都看清

type Who = 0 | 1

export interface Press {
  tick: number
  who: Who
  dir: Dir | -1 // -1 是松手
}

export interface HalfState {
  tick: number
  at: number
  to: number // 正往哪一格走，和 at 一样就是停着
  part: number
  dir: Dir
  want: Pair<{ dir: Dir | -1; until: number }> // until 为 -1 是还按着
  swapped: boolean
  hold: number // 换手时大家都停住
  flag: number // 最近的存档点
  flagSwapped: boolean
  left: boolean // 离开存档点了没有
  began: number // 第一次动起来是哪一小步，计时从这里算
  coins: number
  falls: number
  here: number // 在同一面旗后面连着摔了几次，摔多了石头会慢一点
  down: number // 大于 0：刚被撞到
  rock: { on: boolean; wait: number; at: number; to: number; part: number }
  won: number // 到终点的那一小步，0 是还没到
}

export function newHalf(l: HalfLevel): HalfState {
  const first = open(l, l.start, 1) !== null ? 1 : open(l, l.start, 2) !== null ? 2 : 0
  return {
    tick: 0,
    at: l.start,
    to: l.start,
    part: 0,
    dir: first as Dir,
    want: [
      { dir: -1, until: 0 },
      { dir: -1, until: 0 },
    ],
    swapped: false,
    hold: 0,
    flag: l.start,
    flagSwapped: false,
    left: false,
    began: 0,
    coins: 0,
    falls: 0,
    here: 0,
    down: 0,
    rock: { on: false, wait: GRACE, at: l.start, to: l.start, part: 0 },
    won: 0,
  }
}

export function copy(s: HalfState): HalfState {
  return { ...s, want: [{ ...s.want[0] }, { ...s.want[1] }], rock: { ...s.rock } }
}

// 这个人现在管不管这个方向。
export function owns(s: HalfState, who: Who, d: Dir): boolean {
  return (d % 2 === 1) === ((who === 0) !== s.swapped)
}

export function press(s: HalfState, p: Press) {
  const w = s.want[p.who]
  if (p.dir === -1) {
    if (w.until === -1) w.until = s.tick + KEEP
  } else {
    w.dir = p.dir
    w.until = -1
  }
}

function wish(s: HalfState, who: Who): Dir | null {
  const w = s.want[who]
  if (w.dir === -1 || (w.until !== -1 && w.until < s.tick) || !owns(s, who, w.dir)) return null
  return w.dir
}

function used(s: HalfState, d: Dir) {
  for (const w of s.want) if (w.dir === d && w.until !== -1) w.until = 0
}

function choose(l: HalfLevel, s: HalfState) {
  const wishes = [wish(s, 0), wish(s, 1)].filter((d): d is Dir => d !== null)
  // 拐弯优先，再是接着往前，最后才是掉头。
  const turn = wishes.find((d) => d % 2 !== s.dir % 2 && open(l, s.at, d) !== null)
  const back = wishes.find((d) => d === (s.dir + 2) % 4 && open(l, s.at, d) !== null)
  const go = turn ?? back ?? (s.left || wishes.includes(s.dir) ? s.dir : null)
  if (go === null) return
  const to = open(l, s.at, go)
  if (to === null) return
  if (go !== s.dir) used(s, go)
  s.dir = go
  s.to = to
  s.left = true
  if (!s.began) s.began = s.tick
}

function arrive(l: HalfLevel, s: HalfState) {
  const c = l.coins.indexOf(s.at)
  if (c >= 0) s.coins |= 1 << c
  if (l.swaps.includes(s.at)) {
    s.swapped = !s.swapped
    s.hold = SWAP
  }
  if (l.flags.includes(s.at) && s.flag !== s.at && l.flags.indexOf(s.at) > l.flags.indexOf(s.flag)) {
    s.flag = s.at
    s.flagSwapped = s.swapped
    s.here = 0
    s.rock = { on: false, wait: GRACE, at: s.at, to: s.at, part: 0 }
  }
  if (s.at === l.exit) s.won = s.tick
}

function place(l: HalfLevel, at: number, to: number, part: number): [number, number] {
  const x = at % l.w
  const y = (at / l.w) | 0
  return [x * UNIT + ((to % l.w) - x) * part, y * UNIT + (((to / l.w) | 0) - y) * part]
}

export function rockSpeed(l: HalfLevel, s: HalfState): number {
  // 同一段连着摔两次以上，石头每次慢一成，最多慢到六成。
  return Math.floor(l.rock * 100 * Math.max(6, 10 - Math.max(0, s.here - 1)) * 0.1)
}

export function step(l: HalfLevel, s: HalfState) {
  s.tick++
  if (s.won) return
  if (s.down) {
    if (--s.down) return
    s.at = s.to = s.flag
    s.part = 0
    s.left = false
    s.swapped = s.flagSwapped
    s.rock = { on: false, wait: GRACE, at: s.flag, to: s.flag, part: 0 }
    return
  }
  if (s.hold) {
    s.hold--
    return
  }

  if (s.at === s.to) choose(l, s)
  else {
    // 半路上也能马上掉头
    const back = ((s.dir + 2) % 4) as Dir
    if (wish(s, 0) === back || wish(s, 1) === back) {
      used(s, back)
      const a = s.at
      s.at = s.to
      s.to = a
      s.part = UNIT - s.part
      s.dir = back
    }
  }
  if (s.at !== s.to) {
    s.part += RUN
    if (s.part >= UNIT) {
      const over = s.part - UNIT
      s.at = s.to
      s.part = 0
      arrive(l, s)
      if (s.won || s.hold) return
      choose(l, s)
      if (s.at !== s.to) s.part = over
    }
  }

  if (!l.rock) return
  const r = s.rock
  if (!r.on) {
    if (s.left && --r.wait <= 0) r.on = true
    if (!r.on) return
  }
  if (r.at === r.to) {
    const far = distances(l, s.to)
    for (let d = 0; d < 4; d++) {
      const n = open(l, r.at, d as Dir)
      if (n !== null && far[n] < far[r.at]) {
        r.to = n
        break
      }
    }
  }
  if (r.at !== r.to) {
    r.part += rockSpeed(l, s)
    if (r.part >= UNIT) {
      r.part -= UNIT
      r.at = r.to
      if (r.at === s.to) r.part = 0
    }
  }
  const [ax, ay] = place(l, s.at, s.to, s.part)
  const [bx, by] = place(l, r.at, r.to, r.part)
  if (Math.abs(ax - bx) + Math.abs(ay - by) < UNIT * 0.62) {
    s.down = DOWN
    s.falls++
    s.here++
  }
}

export function birdAt(l: HalfLevel, s: HalfState): [number, number] {
  const [x, y] = place(l, s.at, s.to, s.part)
  return [x / UNIT, y / UNIT]
}
export function rockAt(l: HalfLevel, s: HalfState): [number, number] {
  const [x, y] = place(l, s.rock.at, s.rock.to, s.rock.part)
  return [x / UNIT, y / UNIT]
}

// 从第一次动起来到现在（或到终点）过了几小步。
export function spent(s: HalfState): number {
  return s.began ? (s.won || s.tick) - s.began : 0
}

export function allCoins(l: HalfLevel, s: HalfState): boolean {
  return s.coins === (1 << l.coins.length) - 1
}

export function stars(l: HalfLevel, s: HalfState): number {
  if (!s.won) return 0
  return 1 + (allCoins(l, s) ? 1 : 0) + (s.falls ? 0 : 1)
}
