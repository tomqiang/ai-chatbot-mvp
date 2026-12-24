// 《一人一半》的地图：一条弯弯绕绕的路，沿途有旗子（存档点）、金币和「交换」格。

import { DX, DY, rng, type Dir } from '../types'

export interface HalfLevel {
  name: string
  tip?: string
  w: number
  h: number
  wall: boolean[]
  start: number
  exit: number
  route: number[] // 从起点到终点最短的走法
  flags: number[]
  swaps: number[]
  coins: number[]
  rock: number // 大石头每秒滚几格，0 是没有石头
}

export interface Shape {
  w: number // 都是单数
  h: number
  loops: number // 打通几个死路
  gap: number // 大约隔多少格一面旗
  swaps: number
  coins: number
  rock: number
}

export function open(l: HalfLevel, at: number, d: Dir): number | null {
  const x = (at % l.w) + DX[d]
  const y = ((at / l.w) | 0) + DY[d]
  if (x < 0 || y < 0 || x >= l.w || y >= l.h) return null
  const to = y * l.w + x
  return l.wall[to] ? null : to
}

const cache = new WeakMap<HalfLevel, Map<number, Int16Array>>()

// 每一格离目标多远。走不到的是 -1。
export function distances(l: HalfLevel, to: number): Int16Array {
  let maps = cache.get(l)
  if (!maps) cache.set(l, (maps = new Map()))
  const old = maps.get(to)
  if (old) return old
  const out = new Int16Array(l.w * l.h).fill(-1)
  out[to] = 0
  const queue = [to]
  for (let i = 0; i < queue.length; i++) {
    for (let d = 0; d < 4; d++) {
      const n = open(l, queue[i], d as Dir)
      if (n === null || out[n] >= 0) continue
      out[n] = out[queue[i]] + 1
      queue.push(n)
    }
  }
  maps.set(to, out)
  return out
}

export function walk(l: HalfLevel, from: number, to: number): number[] {
  const far = distances(l, to)
  const path = [from]
  while (path[path.length - 1] !== to) {
    const at = path[path.length - 1]
    let best = -1
    for (let d = 0; d < 4; d++) {
      const n = open(l, at, d as Dir)
      if (n !== null && far[n] === far[at] - 1) {
        best = n
        break
      }
    }
    if (best < 0) break
    path.push(best)
  }
  return path
}

export function dirOf(l: HalfLevel, a: number, b: number): Dir {
  const d = b - a
  return d === 1 ? 1 : d === -1 ? 3 : d > 0 ? 2 : 0
}

export function makeLevel(seed: number, s: Shape, name: string, tip?: string): HalfLevel {
  const r = rng(seed)
  const { w, h } = s
  const wall = new Array<boolean>(w * h).fill(true)
  const at = (x: number, y: number) => y * w + x
  // 先挖一棵树：走到头就退回来换个方向，路又长又弯。
  const stack: [number, number][] = [[1, 1 + 2 * Math.floor(r() * ((h - 1) / 2))]]
  const start = at(...stack[0])
  wall[start] = false
  while (stack.length) {
    const [x, y] = stack[stack.length - 1]
    const ways = ([0, 1, 2, 3] as Dir[]).filter((d) => {
      const a = x + DX[d] * 2
      const b = y + DY[d] * 2
      return a > 0 && b > 0 && a < w - 1 && b < h - 1 && wall[at(a, b)]
    })
    if (!ways.length) {
      stack.pop()
      continue
    }
    const d = ways[Math.floor(r() * ways.length)]
    wall[at(x + DX[d], y + DY[d])] = false
    wall[at(x + DX[d] * 2, y + DY[d] * 2)] = false
    stack.push([x + DX[d] * 2, y + DY[d] * 2])
  }
  const l: HalfLevel = { name, tip, w, h, wall, start, exit: start, route: [], flags: [], swaps: [], coins: [], rock: s.rock }
  const ends = () => wall.flatMap((v, i) => (!v && i !== start && ([0, 1, 2, 3] as Dir[]).filter((d) => open(l, i, d) !== null).length === 1 ? [i] : []))
  // 终点是最远的死路，再打通几个别的死路，走错了也能绕回来。
  const far = distances(l, start)
  l.exit = ends().reduce((a, b) => (far[b] > far[a] ? b : a), start)
  for (let k = 0; k < s.loops; k++) {
    const list = ends().filter((e) => e !== l.exit)
    if (!list.length) break
    const e = list[Math.floor(r() * list.length)]
    const x = e % w
    const y = (e / w) | 0
    const ways = ([0, 1, 2, 3] as Dir[]).filter((d) => {
      const a = x + DX[d] * 2
      const b = y + DY[d] * 2
      return a > 0 && b > 0 && a < w - 1 && b < h - 1 && wall[at(x + DX[d], y + DY[d])]
    })
    if (ways.length) wall[at(x + DX[ways[0]], y + DY[ways[0]])] = false
  }
  cache.delete(l)
  l.route = walk(l, start, l.exit)

  const len = l.route.length
  const parts = Math.max(1, Math.round(len / s.gap))
  for (let k = 1; k < parts; k++) l.flags.push(l.route[Math.round((len * k) / parts)])
  const taken = new Set([start, l.exit, ...l.flags])
  // 交换格：放在两面旗中间，别紧挨着旗。
  const slots = l.route.map((c, i) => ({ c, i })).filter(({ c, i }) => i > 5 && i < len - 5 && l.flags.every((f) => Math.abs(l.route.indexOf(f) - i) > 2) && !taken.has(c))
  for (let k = 0; k < s.swaps && slots.length; k++) {
    const want = (len * (k + 0.5)) / s.swaps + (r() - 0.5) * 6
    const best = slots.reduce((a, b) => (Math.abs(b.i - want) < Math.abs(a.i - want) ? b : a))
    if (taken.has(best.c)) continue
    taken.add(best.c)
    l.swaps.push(best.c)
  }
  // 金币：先放进离主路不远的死路，不够再撒在路上。
  const onRoute = new Set(l.route)
  const off = ends()
    .filter((e) => !onRoute.has(e))
    .map((e) => ({ e, d: Math.min(...l.route.map((c) => distances(l, e)[c])) }))
    .filter((v) => v.d <= 4)
    .sort((a, b) => a.d - b.d || a.e - b.e)
  for (const { e } of off.slice(0, Math.ceil(s.coins * 0.6))) {
    l.coins.push(e)
    taken.add(e)
  }
  for (let k = 0; l.coins.length < s.coins && k < 60; k++) {
    const c = l.route[2 + Math.floor(r() * (len - 4))]
    if (taken.has(c)) continue
    taken.add(c)
    l.coins.push(c)
  }
  return l
}

// 主路上两个人要换几次手：越多越需要配合。
export function handoffs(l: HalfLevel): number {
  let n = 0
  let swapped = false
  let who = -1
  for (let i = 1; i < l.route.length; i++) {
    if (l.swaps.includes(l.route[i - 1])) swapped = !swapped
    const d = dirOf(l, l.route[i - 1], l.route[i])
    const w = (d % 2 === 1) !== swapped ? 0 : 1
    if (w !== who) n++
    who = w
  }
  return n
}
