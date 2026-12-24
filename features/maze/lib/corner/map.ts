// 《拐角有人》的房子：没有死路的走廊，加几间小屋，到处都能绕，拐角特别多。

import { DX, DY, rng, type Dir } from '../types'

export interface House {
  w: number
  h: number
  wall: boolean[]
  doors: number[] // 两个出口，小偷从第一个进来
  post: number // 守卫从哪儿开始
  gems: number[]
}

export const GEM_COUNT = 5

export function free(m: House, at: number, d: Dir): number | null {
  const x = (at % m.w) + DX[d]
  const y = Math.floor(at / m.w) + DY[d]
  if (x < 0 || y < 0 || x >= m.w || y >= m.h) return null
  const to = y * m.w + x
  return m.wall[to] ? null : to
}

export function spread(m: House, from: number): Int16Array {
  const out = new Int16Array(m.w * m.h).fill(-1)
  out[from] = 0
  const queue = [from]
  for (const at of queue) {
    for (let d = 0; d < 4; d++) {
      const to = free(m, at, d as Dir)
      if (to === null || out[to] >= 0) continue
      out[to] = out[at] + 1
      queue.push(to)
    }
  }
  return out
}

export function makeHouse(seed: number): House {
  const w = 25
  const h = 15
  const r = rng(seed * 31 + 7)
  const wall = new Array<boolean>(w * h).fill(true)
  const at = (x: number, y: number) => y * w + x
  const inside = (x: number, y: number) => x > 0 && y > 0 && x < w - 1 && y < h - 1
  const stack: [number, number][] = [[1, 1 + 2 * Math.floor(r() * 7)]]
  wall[at(...stack[0])] = false
  while (stack.length) {
    const [x, y] = stack[stack.length - 1]
    const ways = ([0, 1, 2, 3] as Dir[]).filter((d) => inside(x + DX[d] * 2, y + DY[d] * 2) && wall[at(x + DX[d] * 2, y + DY[d] * 2)])
    if (!ways.length) {
      stack.pop()
      continue
    }
    const d = ways[Math.floor(r() * ways.length)]
    wall[at(x + DX[d], y + DY[d])] = wall[at(x + DX[d] * 2, y + DY[d] * 2)] = false
    stack.push([x + DX[d] * 2, y + DY[d] * 2])
  }
  const m: House = { w, h, wall, doors: [], post: 0, gems: [] }
  const ways = (i: number) => ([0, 1, 2, 3] as Dir[]).filter((d) => free(m, i, d) !== null).length
  // 死路全部打通：被追的时候永远有另一条路
  for (let y = 1; y < h; y += 2) {
    for (let x = 1; x < w; x += 2) {
      while (ways(at(x, y)) < 2) {
        const shut = ([0, 1, 2, 3] as Dir[]).filter((d) => inside(x + DX[d] * 2, y + DY[d] * 2) && wall[at(x + DX[d], y + DY[d])])
        const d = shut[Math.floor(r() * shut.length)]
        wall[at(x + DX[d], y + DY[d])] = false
      }
    }
  }
  // 几间 3×3 的小屋
  const rooms: [number, number][] = []
  for (let k = 0; k < 60 && rooms.length < 4; k++) {
    const x = 3 + 2 * Math.floor(r() * 10)
    const y = 3 + 2 * Math.floor(r() * 5)
    if (rooms.some(([a, b]) => Math.abs(a - x) < 6 && Math.abs(b - y) < 4)) continue
    rooms.push([x, y])
    for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) wall[at(x + a, y + b)] = false
  }
  // 长长的一整条直路太好照，隔一段不用管；再随便打通几处
  for (let k = 0; k < 8; k++) {
    const x = 2 + 2 * Math.floor(r() * 11)
    const y = 1 + 2 * Math.floor(r() * 7)
    wall[at(x, y)] = false
  }
  const row = () => 1 + 2 * Math.floor(r() * 7)
  const [a, b] = [at(0, row()), at(w - 1, row())]
  wall[a] = wall[b] = false
  m.doors = r() < 0.5 ? [a, b] : [b, a]
  const all = wall.flatMap((v, i) => (v ? [] : [i]))
  const [d0, d1] = m.doors.map((d) => spread(m, d))
  // 宝石：离两个门都不近，互相也离得远
  let best = -1
  for (let k = 0; k < 160; k++) {
    const pick: number[] = []
    for (let i = 0; i < GEM_COUNT; i++) pick.push(all[Math.floor(r() * all.length)])
    const maps = pick.map((p) => spread(m, p))
    let near = Infinity
    pick.forEach((p, i) => {
      near = Math.min(near, d0[p] - 1, d1[p] + 1)
      for (let j = 0; j < i; j++) near = Math.min(near, maps[j][p])
    })
    if (near > best) {
      best = near
      m.gems = pick
    }
  }
  // 守卫从离两个门差不多远的中间出发
  m.post = all.reduce((p, i) => (Math.abs(d0[i] - d1[i]) - Math.min(d0[i], d1[i]) * 0.6 < Math.abs(d0[p] - d1[p]) - Math.min(d0[p], d1[p]) * 0.6 ? i : p), all[0])
  return m
}
