// 《推墙》的规则。7×7 块路砖，手上多一块。轮到你：把多的那块从边上推进去，整行整列跟着挪，
// 对面掉出来一块；再顺着通的路走，路过自己要的宝贝就捡起来。先凑够的人赢。
// 每一步都是一个动作，两台设备只要按同样的顺序做同样的动作，棋盘就一模一样。

import { DX, DY, rng, type Dir, type Pair } from '../types'

export const N = 7
export const GEMS = 12
const LINES = [1, 3, 5]

type Who = 0 | 1

export interface Tile {
  ways: number // 通向哪几边：1 上、2 右、4 下、8 左
  gem: number // 上面的宝贝，-1 是没有
  id: number
}

export type Action =
  | { a: 'push'; slot: number; turns: number } // turns：手上那块先顺时针转几下
  | { a: 'twist'; at: number } // 转一块砖；同一回合接着转同一块不再花次数
  | { a: 'walk'; to: number }
  | { a: 'skip' } // 时间到

export interface PushState {
  tiles: Tile[]
  spare: Tile
  pawns: Pair<number>
  turn: Who
  phase: 'push' | 'walk' | 'over'
  banned: number // 上一次推的反方向，不能马上推回去
  twists: Pair<number>
  twisting: number
  want: Pair<number[]>
  score: Pair<number>
  pool: number[] // 还没人要的宝贝
  goal: number
  winner: Who | null
  turns: number
  dice: number // 抽下一件宝贝用
}

export const spin = (ways: number, n: number) => {
  let w = ways
  for (let i = 0; i < ((n % 4) + 4) % 4; i++) w = ((w << 1) | (w >> 3)) & 15
  return w
}

// 12 个入口：0-2 上边往下推，3-5 右边往左，6-8 下边往上，9-11 左边往右。
export function slotInfo(slot: number): { dir: Dir; line: number; cells: number[] } {
  const side = Math.floor(slot / 3)
  const line = LINES[slot % 3]
  const dir = ((side + 2) % 4) as Dir
  const cells: number[] = []
  for (let k = 0; k < N; k++) {
    const x = side === 0 || side === 2 ? line : side === 3 ? k : N - 1 - k
    const y = side === 1 || side === 3 ? line : side === 0 ? k : N - 1 - k
    cells.push(y * N + x)
  }
  return { dir, line, cells } // cells 从入口排到出口
}

export function opposite(slot: number): number {
  return ((Math.floor(slot / 3) + 2) % 4) * 3 + (slot % 3)
}

export function linked(tiles: Tile[], a: number, d: Dir): number | null {
  const x = (a % N) + DX[d]
  const y = Math.floor(a / N) + DY[d]
  if (x < 0 || y < 0 || x >= N || y >= N) return null
  const b = y * N + x
  return tiles[a].ways & (1 << d) && tiles[b].ways & (1 << (d + 2) % 4) ? b : null
}

// 从 from 能走到哪些格子；值是上一格。
export function reach(tiles: Tile[], from: number): Map<number, number> {
  const seen = new Map([[from, from]])
  const queue = [from]
  for (const at of queue) {
    for (let d = 0; d < 4; d++) {
      const to = linked(tiles, at, d as Dir)
      if (to === null || seen.has(to)) continue
      seen.set(to, at)
      queue.push(to)
    }
  }
  return seen
}

export function pathTo(tiles: Tile[], from: number, to: number): number[] | null {
  const seen = reach(tiles, from)
  if (!seen.has(to)) return null
  const path = [to]
  while (path[0] !== from) path.unshift(seen.get(path[0])!)
  return path
}

const far = (a: number, b: number) => Math.abs((a % N) - (b % N)) + Math.abs(Math.floor(a / N) - Math.floor(b / N))

export function newPush(seed: number, goal: number): PushState {
  const r = rng(seed)
  const shuffle = <T>(list: T[]) => {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1))
      ;[list[i], list[j]] = [list[j], list[i]]
    }
    return list
  }
  const BEND = 3
  const LINE = 5
  const FORK = 7
  const bag = shuffle([...Array(18).fill(BEND), ...Array(13).fill(LINE), ...Array(15).fill(FORK)] as number[])
  const corner: Record<number, number> = { 0: 6, 6: 12, 48: 9, 42: 3 }
  const tiles: Tile[] = []
  for (let i = 0; i < N * N; i++) tiles.push({ ways: corner[i] ?? spin(bag.pop()!, Math.floor(r() * 4)), gem: -1, id: i })
  const spare: Tile = { ways: bag.pop()!, gem: -1, id: 49 }
  // 宝贝：左右两半一样多，离角落远一点
  const left = shuffle(tiles.map((_, i) => i).filter((i) => far(i, 0) < 6 && far(i, 0) > 2 && far(i, 6) > 1 && far(i, 42) > 1))
  const right = shuffle(tiles.map((_, i) => i).filter((i) => far(i, 48) < 6 && far(i, 48) > 2 && far(i, 6) > 1 && far(i, 42) > 1))
  const ids = shuffle([...Array(GEMS).keys()])
  for (let k = 0; k < GEMS / 2; k++) {
    tiles[left[k]].gem = ids[k * 2]
    tiles[right[k]].gem = ids[k * 2 + 1]
  }
  const s: PushState = {
    tiles,
    spare,
    pawns: [0, 48],
    turn: (seed & 1) as Who,
    phase: 'push',
    banned: -1,
    twists: [2, 2],
    twisting: -1,
    want: [[], []],
    score: [0, 0],
    pool: [...Array(GEMS).keys()],
    goal,
    winner: null,
    turns: 0,
    dice: Math.floor(r() * 2 ** 31),
  }
  // 开局两人的两件目标：离自己差不多远才公平
  let best = Infinity
  let pick: number[] = []
  const at = (g: number) => tiles.findIndex((t) => t.gem === g)
  for (let k = 0; k < 60; k++) {
    const four = shuffle([...s.pool]).slice(0, 4)
    const [a, b] = [far(0, at(four[0])) + far(0, at(four[1])), far(48, at(four[2])) + far(48, at(four[3]))]
    const near = Math.min(far(0, at(four[0])), far(0, at(four[1])), far(48, at(four[2])), far(48, at(four[3])))
    const off = Math.abs(a - b) * 3 + Math.abs(a - 11) + (near < 4 ? 6 : 0)
    if (off < best) [best, pick] = [off, four]
  }
  s.want = [pick.slice(0, 2), pick.slice(2)]
  s.pool = s.pool.filter((g) => !pick.includes(g))
  return s
}

export function copyPush(s: PushState): PushState {
  return { ...s, tiles: s.tiles.map((t) => ({ ...t })), spare: { ...s.spare }, pawns: [...s.pawns], twists: [...s.twists], want: [[...s.want[0]], [...s.want[1]]], score: [...s.score], pool: [...s.pool] }
}

export function legal(s: PushState, a: Action): boolean {
  if (s.phase === 'over') return false
  if (a.a === 'skip') return true
  if (a.a === 'push') return s.phase === 'push' && Number.isInteger(a.slot) && a.slot >= 0 && a.slot < 12 && a.slot !== s.banned && Number.isInteger(a.turns)
  if (!Number.isInteger(a.a === 'walk' ? a.to : a.at)) return false
  if (s.phase !== 'walk') return false
  if (a.a === 'twist') return !!s.tiles[a.at] && (a.at === s.twisting || s.twists[s.turn] > 0)
  return !!s.tiles[a.to] && reach(s.tiles, s.pawns[s.turn]).has(a.to)
}

// 抽下一件：领先的人从两件里拿远的，落后的人拿近的，一样多就随便。
function draw(s: PushState, who: Who): number | null {
  if (!s.pool.length) return null
  const roll = () => {
    s.dice = (Math.imul(s.dice, 1103515245) + 12345) & 0x7fffffff
    return s.dice >> 8
  }
  const place = (g: number) => {
    const i = s.tiles.findIndex((t) => t.gem === g)
    return i < 0 ? 9 : far(i, s.pawns[who])
  }
  const list = s.pool.filter((g) => place(g) > 2)
  const from = list.length ? list : s.pool
  const a = from[roll() % from.length]
  const b = from[roll() % from.length]
  const lead = s.score[who] - s.score[1 - who]
  const g = lead === 0 ? a : place(a) > place(b) === lead > 0 ? a : b
  s.pool = s.pool.filter((x) => x !== g)
  return g
}

function pass(s: PushState) {
  s.turn = (1 - s.turn) as Who
  s.phase = 'push'
  s.twisting = -1
  s.turns++
}

// 做一个动作。返回走过的路和捡到的宝贝，画面用。
export function act(s: PushState, a: Action): { path: number[]; got: { at: number; gem: number }[] } {
  const out = { path: [] as number[], got: [] as { at: number; gem: number }[] }
  if (!legal(s, a)) return out
  const who = s.turn
  if (a.a === 'skip') pass(s)
  if (a.a === 'push') {
    const { cells } = slotInfo(a.slot)
    let carry: Tile = { ...s.spare, ways: spin(s.spare.ways, a.turns) }
    for (const c of cells) [s.tiles[c], carry] = [carry, s.tiles[c]]
    s.spare = carry
    // 人跟着砖走，被推出去就从另一头回来
    s.pawns = s.pawns.map((p) => {
      const k = cells.indexOf(p)
      return k < 0 ? p : cells[(k + 1) % N]
    }) as Pair<number>
    s.banned = opposite(a.slot)
    s.phase = 'walk'
  }
  if (a.a === 'twist') {
    if (a.at !== s.twisting) s.twists[who]--
    s.twisting = a.at
    s.tiles[a.at].ways = spin(s.tiles[a.at].ways, 1)
  }
  if (a.a === 'walk') {
    out.path = pathTo(s.tiles, s.pawns[who], a.to)!
    s.pawns[who] = a.to
    for (const at of out.path) {
      const gem = s.tiles[at].gem
      if (gem < 0 || !s.want[who].includes(gem)) continue
      s.tiles[at].gem = -1
      s.want[who] = s.want[who].filter((g) => g !== gem)
      s.score[who]++
      out.got.push({ at, gem })
    }
    if (s.score[who] >= s.goal) {
      s.winner = who
      s.phase = 'over'
      return out
    }
    // 还差几件就最多要几件
    while (s.want[who].length < Math.min(2, s.goal - s.score[who])) {
      const g = draw(s, who)
      if (g === null) break
      s.want[who].push(g)
    }
    pass(s)
  }
  return out
}
