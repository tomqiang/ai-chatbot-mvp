// 《借光》的关卡：格子地图、灯光照得到哪里、解题和随机生成。
//
// 地图字符：
//   # 石墙   . 地面   ~ 雾墙
//   A B 琥珀灯、青灯的起点     a b 琥珀灯、青灯的出口
//   1 2 琥珀色、青色的星星（只有同色的灯能捡）
//   x y 石板     X Y 石门（有人踩住同字母的石板时才开）
//
// 唯一的特别规则：雾墙只有被「搭档」的灯照到时才能走进去，自己的灯照到没有用。

import { DX, DY, rng, type Dir, type Pair } from '../types'

export const LIGHT = 3.2 // 灯照多远（格）
export type Who = 0 | 1 // 0 琥珀，1 青

export interface Star {
  at: number
  who: Who
}

export interface Level {
  name: string
  w: number
  h: number
  cells: string[] // '#' '.' '~'，其他东西都放在下面的列表里
  start: Pair<number>
  exit: Pair<number>
  stars: Star[]
  plates: { at: number; gate: number }[]
  gates: { at: number; gate: number }[]
  par: number // 步数目标：不超过它就得第三颗星
  tip?: string
}

export function parseLevel(name: string, rows: string[], par = 0, tip?: string): Level {
  const w = rows[0].length
  const h = rows.length
  const level: Level = { name, w, h, cells: [], start: [-1, -1], exit: [-1, -1], stars: [], plates: [], gates: [], par, tip }
  for (let y = 0; y < h; y++) {
    if (rows[y].length !== w) throw new Error(`${name}：第 ${y + 1} 行长度不对`)
    for (let x = 0; x < w; x++) {
      const ch = rows[y][x]
      const at = y * w + x
      level.cells.push(ch === '#' || ch === '~' ? ch : '.')
      if (ch === 'A') level.start[0] = at
      else if (ch === 'B') level.start[1] = at
      else if (ch === 'a') level.exit[0] = at
      else if (ch === 'b') level.exit[1] = at
      else if (ch === '1' || ch === '2') level.stars.push({ at, who: ch === '1' ? 0 : 1 })
      else if (ch === 'x' || ch === 'y') level.plates.push({ at, gate: ch === 'x' ? 0 : 1 })
      else if (ch === 'X' || ch === 'Y') level.gates.push({ at, gate: ch === 'X' ? 0 : 1 })
      else if (ch !== '#' && ch !== '.' && ch !== '~') throw new Error(`${name}：看不懂的字符 ${ch}`)
    }
  }
  if (level.start.includes(-1) || level.exit.includes(-1)) throw new Error(`${name}：少了起点或出口`)
  return level
}

// 从 (x0,y0) 看得到 (x1,y1) 吗：中间不能有石墙（雾墙和石门不挡光）。
function seen(l: Level, x0: number, y0: number, x1: number, y1: number): boolean {
  const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 8)
  for (let i = 1; i < n; i++) {
    const x = Math.round(x0 + ((x1 - x0) * i) / n)
    const y = Math.round(y0 + ((y1 - y0) * i) / n)
    if ((x !== x1 || y !== y1) && l.cells[y * l.w + x] === '#') return false
  }
  return true
}

const cache = new WeakMap<Level, Uint8Array[]>()

// lit(l)[站的格子][被照的格子] = 1
export function lit(l: Level): Uint8Array[] {
  const hit = cache.get(l)
  if (hit) return hit
  const out: Uint8Array[] = []
  for (let i = 0; i < l.cells.length; i++) {
    const row = new Uint8Array(l.cells.length)
    if (l.cells[i] !== '#') {
      const x = i % l.w
      const y = (i / l.w) | 0
      for (let b = Math.max(0, y - 3); b <= Math.min(l.h - 1, y + 3); b++) {
        for (let a = Math.max(0, x - 3); a <= Math.min(l.w - 1, x + 3); a++) {
          if (Math.hypot(a - x, b - y) <= LIGHT && seen(l, x, y, a, b)) row[b * l.w + a] = 1
        }
      }
    }
    out.push(row)
  }
  cache.set(l, out)
  return out
}

export type Block = 'wall' | 'fog' | 'stuck' | 'gate'

export function gateOpen(l: Level, gate: number, pos: Pair<number>): boolean {
  return l.plates.some((p) => p.gate === gate && (pos[0] === p.at || pos[1] === p.at))
}

// who 从现在的位置往 dir 走一格：能走返回格子，不能走返回原因。
export function tryMove(l: Level, pos: Pair<number>, who: Who, dir: Dir): number | Block {
  const me = pos[who]
  const mate = pos[1 - who]
  const x = (me % l.w) + DX[dir]
  const y = ((me / l.w) | 0) + DY[dir]
  if (x < 0 || y < 0 || x >= l.w || y >= l.h) return 'wall'
  const to = y * l.w + x
  if (l.cells[to] === '#') return 'wall'
  const light = lit(l)[mate]
  if (l.cells[me] === '~' && !light[me]) return 'stuck'
  if (l.cells[to] === '~' && !light[to]) return 'fog'
  const gate = l.gates.find((g) => g.at === to)
  if (gate && !gateOpen(l, gate.gate, pos)) return 'gate'
  return to
}

// 从现在的位置走到 goal 要经过哪些格子。先找现在就走得通的；没有就只绕开石墙，
// 走到雾墙或石门跟前再说。
export function walkTo(l: Level, pos: Pair<number>, who: Who, goal: number): number[] | null {
  if (goal === pos[who] || l.cells[goal] === undefined || l.cells[goal] === '#') return null
  for (const strict of [true, false]) {
    const from = new Int32Array(l.cells.length).fill(-1)
    from[pos[who]] = pos[who]
    const line = [pos[who]]
    for (let i = 0; i < line.length && from[goal] < 0; i++) {
      const at = line[i]
      for (let d = 0; d < 4; d++) {
        const to = at + DX[d] + DY[d] * l.w
        if (l.cells[to] === undefined || l.cells[to] === '#' || from[to] >= 0) continue
        if (strict) {
          const now: Pair<number> = who ? [pos[0], at] : [at, pos[1]]
          if (typeof tryMove(l, now, who, d as Dir) !== 'number') continue
        }
        from[to] = at
        line.push(to)
      }
    }
    if (from[goal] < 0) continue
    const path = [goal]
    while (from[path[0]] !== pos[who]) path.unshift(from[path[0]])
    return path
  }
  return null
}

export interface Move {
  who: Who
  dir: Dir
}

export interface Solution {
  moves: Move[]
  // 轮到谁靠对方帮忙（进雾墙或石门）换了几次人：越多越要商量。
  handoffs: number
}

// 最少几步能过关。stars 为真时要把剩下的星星也捡齐。frozen 是假设某个人站着不动。
export function solve(l: Level, from?: { pos: Pair<number>; got: number }, opt: { stars?: boolean; frozen?: Who } = {}): Solution | null {
  const open: number[] = []
  const index = new Int32Array(l.cells.length).fill(-1)
  l.cells.forEach((c, i) => {
    if (c !== '#') {
      index[i] = open.length
      open.push(i)
    }
  })
  const n = open.length
  const full = opt.stars ? (1 << l.stars.length) - 1 : 0
  const pick = (got: number, who: Who, at: number) => {
    if (!opt.stars) return 0
    for (let i = 0; i < l.stars.length; i++) if (l.stars[i].at === at && l.stars[i].who === who) got |= 1 << i
    return got
  }
  const start = from?.pos ?? l.start
  let got0 = opt.stars ? (from?.got ?? 0) : 0
  got0 = pick(pick(got0, 0, start[0]), 1, start[1])
  const key = (a: number, b: number, got: number) => (got * n + index[a]) * n + index[b]
  const prev = new Int32Array(n * n * (full + 1)).fill(-1)
  const how = new Uint8Array(prev.length)
  const s = key(start[0], start[1], got0)
  prev[s] = s
  const queue = [s]
  for (let q = 0; q < queue.length; q++) {
    const c = queue[q]
    const b = open[c % n]
    const a = open[((c / n) | 0) % n]
    const got = (c / (n * n)) | 0
    const done = opt.frozen === undefined ? a === l.exit[0] && b === l.exit[1] : opt.frozen === 1 ? a === l.exit[0] : b === l.exit[1]
    if (done && got === full) {
      const moves: Move[] = []
      for (let k = c; prev[k] !== k; k = prev[k]) moves.push({ who: (how[k] >> 2) as Who, dir: (how[k] & 3) as Dir })
      moves.reverse()
      return { moves, handoffs: countHandoffs(l, start, moves) }
    }
    const pos: Pair<number> = [a, b]
    for (let who = 0; who < 2; who++) {
      if (opt.frozen === who) continue
      for (let dir = 0; dir < 4; dir++) {
        const to = tryMove(l, pos, who as Who, dir as Dir)
        if (typeof to !== 'number') continue
        const k = who ? key(a, to, pick(got, 1, to)) : key(to, b, pick(got, 0, to))
        if (prev[k] >= 0) continue
        prev[k] = c
        how[k] = (who << 2) | dir
        queue.push(k)
      }
    }
  }
  return null
}

function countHandoffs(l: Level, start: Pair<number>, moves: Move[]): number {
  const pos: Pair<number> = [start[0], start[1]]
  let last = -1
  let n = 0
  for (const m of moves) {
    const to = pos[m.who] + DX[m.dir] + DY[m.dir] * l.w
    const helped = l.cells[to] === '~' || l.gates.some((g) => g.at === to)
    if (helped && last !== m.who) {
      n++
      last = m.who
    }
    pos[m.who] = to
  }
  return n
}

// 两个人缺一不可：任何一个人站着不动，另一个人都到不了自己的出口。
export function needsBoth(l: Level): boolean {
  return !solve(l, undefined, { frozen: 0 }) && !solve(l, undefined, { frozen: 1 })
}

// 从起点乱走能到的每一种站位，都还能走到两个出口吗？（有石门时才可能走进死局）
export function neverStuck(l: Level): boolean {
  const n = l.cells.length
  const seenAt = new Map<number, number>()
  const states: number[] = []
  const back: number[][] = []
  const add = (a: number, b: number) => {
    const k = a * n + b
    let i = seenAt.get(k)
    if (i === undefined) {
      i = states.length
      seenAt.set(k, i)
      states.push(k)
      back.push([])
    }
    return i
  }
  add(l.start[0], l.start[1])
  for (let i = 0; i < states.length; i++) {
    const pos: Pair<number> = [(states[i] / n) | 0, states[i] % n]
    for (let who = 0; who < 2; who++) {
      for (let dir = 0; dir < 4; dir++) {
        const to = tryMove(l, pos, who as Who, dir as Dir)
        if (typeof to === 'number') back[who ? add(pos[0], to) : add(to, pos[1])].push(i)
      }
    }
  }
  const goal = seenAt.get(l.exit[0] * n + l.exit[1])
  if (goal === undefined) return false
  const ok = new Uint8Array(states.length)
  ok[goal] = 1
  const queue = [goal]
  for (let q = 0; q < queue.length; q++) {
    for (const i of back[queue[q]]) {
      if (ok[i]) continue
      ok[i] = 1
      queue.push(i)
    }
  }
  return queue.length === states.length
}

export function parFor(best: number): number {
  return Math.ceil((best * 1.4) / 5) * 5
}

export interface GenOptions {
  w: number
  h: number
  fog: number
  rooms: number
  braid: number // 把多少死路打通（0 到 1）
  gates: number // 0、1、2
  stars: number // 每人几颗
}

// 随机一张图，不保证能走通。
export function randomRows(seed: number, o: GenOptions): string[] {
  const r = rng(seed)
  const { w, h } = o
  const g: string[] = new Array(w * h).fill('#')
  const inside = (x: number, y: number) => x > 0 && y > 0 && x < w - 1 && y < h - 1
  const take = <T,>(list: T[]): T => list.splice((r() * list.length) | 0, 1)[0]
  const stack: [number, number][] = [[1, 1]]
  g[w + 1] = '.'
  while (stack.length) {
    const [x, y] = stack[stack.length - 1]
    const next = [0, 1, 2, 3].filter((d) => inside(x + DX[d] * 2, y + DY[d] * 2) && g[(y + DY[d] * 2) * w + x + DX[d] * 2] === '#')
    if (!next.length) {
      stack.pop()
      continue
    }
    const d = next[(r() * next.length) | 0]
    g[(y + DY[d]) * w + x + DX[d]] = '.'
    g[(y + DY[d] * 2) * w + x + DX[d] * 2] = '.'
    stack.push([x + DX[d] * 2, y + DY[d] * 2])
  }
  for (let y = 1; y < h - 1; y += 2) {
    for (let x = 1; x < w - 1; x += 2) {
      const ways = [0, 1, 2, 3].filter((d) => g[(y + DY[d]) * w + x + DX[d]] !== '#')
      if (ways.length !== 1 || r() >= o.braid) continue
      const shut = [0, 1, 2, 3].filter((d) => inside(x + DX[d], y + DY[d]) && g[(y + DY[d]) * w + x + DX[d]] === '#')
      if (shut.length) {
        const d = shut[(r() * shut.length) | 0]
        g[(y + DY[d]) * w + x + DX[d]] = '.'
      }
    }
  }
  for (let k = 0; k < o.rooms; k++) {
    const x = 1 + 2 * ((r() * ((w - 5) / 2)) | 0)
    const y = 1 + 2 * ((r() * ((h - 3) / 2)) | 0)
    for (let j = 0; j < 3; j++) for (let i = 0; i < 5; i++) if (inside(x + i, y + j)) g[(y + j) * w + x + i] = '.'
  }
  const fixed: [number, string][] = [
    [w + 1, 'A'],
    [(h - 2) * w + 1, 'B'],
    [w + w - 2, 'a'],
    [(h - 2) * w + w - 2, 'b'],
  ]
  const taken = new Set(fixed.map((f) => f[0]))
  // 雾墙和石门放在两个路口之间的格子上，东西放在路口上。
  const doors: number[] = []
  const spots: number[] = []
  for (let i = 0; i < g.length; i++) {
    const x = i % w
    const y = (i / w) | 0
    if (g[i] !== '.' || taken.has(i)) continue
    if ((x % 2 === 0) !== (y % 2 === 0)) doors.push(i)
    else if (x % 2 === 1) spots.push(i)
  }
  for (let i = 0; i < o.gates && doors.length && spots.length; i++) {
    g[take(doors)] = 'XY'[i]
    g[take(spots)] = 'xy'[i]
  }
  for (let i = 0; i < o.fog && doors.length; i++) g[take(doors)] = '~'
  for (let i = 0; i < o.stars * 2 && spots.length; i++) g[take(spots)] = i % 2 ? '2' : '1'
  for (const [i, ch] of fixed) g[i] = ch
  const rows: string[] = []
  for (let y = 0; y < h; y++) rows.push(g.slice(y * w, y * w + w).join(''))
  return rows
}

export const RANDOM: Record<'easy' | 'normal' | 'hard', { label: string; gen: GenOptions; handoffs: [number, number] }> = {
  easy: { label: '轻松', gen: { w: 13, h: 9, fog: 7, rooms: 2, braid: 0.8, gates: 0, stars: 1 }, handoffs: [2, 4] },
  normal: { label: '普通', gen: { w: 17, h: 11, fog: 13, rooms: 3, braid: 0.7, gates: 0, stars: 2 }, handoffs: [4, 6] },
  hard: { label: '烧脑', gen: { w: 17, h: 11, fog: 13, rooms: 2, braid: 0.6, gates: 1, stars: 2 }, handoffs: [6, 12] },
}

// 一张保证能走通、缺一个人都不行的随机图。同一个种子得到同一张图。
export function randomLevel(seed: number, kind: keyof typeof RANDOM, name: string): Level {
  const { gen, handoffs } = RANDOM[kind]
  let backup: Level | null = null
  for (let i = 0; i < 4000; i++) {
    const level = parseLevel(name, randomRows(seed + i * 7919, gen))
    const quick = solve(level)
    if (!quick || quick.handoffs < 2 || !needsBoth(level)) continue
    if (backup && (quick.handoffs < handoffs[0] || quick.handoffs > handoffs[1])) continue
    const best = solve(level, undefined, { stars: true })
    if (!best) continue
    if (level.gates.length && !neverStuck(level)) continue
    level.par = parFor(best.moves.length)
    if (quick.handoffs >= handoffs[0] && quick.handoffs <= handoffs[1]) return level
    backup = level
    if (i > 1500) return backup
  }
  if (backup) return backup
  throw new Error('没有生成出能走通的迷宫')
}
