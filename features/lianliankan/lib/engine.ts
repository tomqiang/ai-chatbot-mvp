// 连连看的规则：两块相同的牌，能用一条最多拐两个弯、中间不碰别的牌的线连起来，就一起消掉。
// 线可以从棋盘外面绕，所以网格四周多留一圈空格。
//
// Grid layout: grid[r][c] holds a tile kind (0, 1, 2 …) or EMPTY. Rows 1..R and
// columns 1..C are the board; row 0, row R+1, column 0 and column C+1 always stay empty.

export const EMPTY = -1

export type Grid = number[][]
export type Point = [number, number]
export type LayoutId = 'full' | 'stairs' | 'blocks' | 'ring'
type Mask = (r: number, c: number, R: number, C: number) => boolean

export const LAYOUTS: Record<LayoutId, { name: string; mask: Mask }> = {
  full: { name: '整块', mask: () => true },
  stairs: { name: '阶梯', mask: (r, c) => (r + c) % 4 < 2 },
  blocks: {
    name: '四块',
    mask: (r, c, R, C) =>
      c !== Math.floor(C / 2) + 1 && r !== Math.floor(R / 2) + 1 && !((r === 1 || r === R) && (c === 1 || c === C)),
  },
  ring: {
    name: '回字',
    mask: (r, c, R, C) => {
      const d = Math.min(r - 1, c - 1, R - r, C - c)
      return d < 2 || d >= 3
    },
  },
}
export const LAYOUT_IDS = Object.keys(LAYOUTS) as LayoutId[]

export type Random = () => number

export function shuffle<T>(items: T[], random: Random = Math.random): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[items[i], items[j]] = [items[j], items[i]]
  }
  return items
}

/** The cells a layout fills, always an even number of them. */
export function layoutCells(R: number, C: number, layout: LayoutId): Point[] {
  const mask = LAYOUTS[layout].mask
  const cells: Point[] = []
  for (let r = 1; r <= R; r++) for (let c = 1; c <= C; c++) if (mask(r, c, R, C)) cells.push([r, c])
  if (cells.length % 2) cells.pop()
  return cells
}

export function emptyGrid(R: number, C: number): Grid {
  return Array.from({ length: R + 2 }, () => Array<number>(C + 2).fill(EMPTY))
}

export function tilesLeft(grid: Grid): number {
  let n = 0
  for (const row of grid) for (const k of row) if (k !== EMPTY) n++
  return n
}

// Straight segment between two points on one row or column; both ends are not checked.
function clear(g: Grid, r1: number, c1: number, r2: number, c2: number): boolean {
  if (r1 === r2) {
    const [a, b] = c1 < c2 ? [c1, c2] : [c2, c1]
    for (let c = a + 1; c < b; c++) if (g[r1][c] !== EMPTY) return false
    return true
  }
  if (c1 === c2) {
    const [a, b] = r1 < r2 ? [r1, r2] : [r2, r1]
    for (let r = a + 1; r < b; r++) if (g[r][c1] !== EMPTY) return false
    return true
  }
  return false
}

/**
 * The line that joins a and b with at most two turns, as its corner points
 * (start, turns…, end), or null. Kinds are not compared here. Among two-turn
 * lines the shortest is returned so the drawn line hugs the board.
 */
export function findPath(g: Grid, a: Point, b: Point): Point[] | null {
  const [r1, c1] = a
  const [r2, c2] = b
  if (r1 === r2 && c1 === c2) return null
  if (clear(g, r1, c1, r2, c2)) return [a, b]
  for (const p of [[r1, c2], [r2, c1]] as Point[]) {
    if (g[p[0]][p[1]] === EMPTY && clear(g, r1, c1, p[0], p[1]) && clear(g, p[0], p[1], r2, c2)) return [a, p, b]
  }
  let best: Point[] | null = null
  let bestLength = Infinity
  const rows = g.length
  const cols = g[0].length
  for (let c = 0; c < cols; c++) {
    if (c === c1 || c === c2) continue
    if (g[r1][c] === EMPTY && g[r2][c] === EMPTY && clear(g, r1, c1, r1, c) && clear(g, r1, c, r2, c) && clear(g, r2, c, r2, c2)) {
      const length = Math.abs(c - c1) + Math.abs(c - c2)
      if (length < bestLength) {
        bestLength = length
        best = [a, [r1, c], [r2, c], b]
      }
    }
  }
  for (let r = 0; r < rows; r++) {
    if (r === r1 || r === r2) continue
    if (g[r][c1] === EMPTY && g[r][c2] === EMPTY && clear(g, r1, c1, r, c1) && clear(g, r, c1, r, c2) && clear(g, r, c2, r2, c2)) {
      const length = Math.abs(r - r1) + Math.abs(r - r2)
      if (length < bestLength) {
        bestLength = length
        best = [a, [r, c1], [r, c2], b]
      }
    }
  }
  return best
}

/** Can these two tiles be removed together right now? Returns the line, or null. */
export function matchPath(g: Grid, a: Point, b: Point): Point[] | null {
  const k = g[a[0]][a[1]]
  if (k === EMPTY || k !== g[b[0]][b[1]]) return null
  return findPath(g, a, b)
}

/** Any pair that can be removed now (its line), or null when the board is stuck. */
export function findMove(g: Grid): Point[] | null {
  const byKind = new Map<number, Point[]>()
  for (let r = 1; r < g.length - 1; r++) {
    for (let c = 1; c < g[0].length - 1; c++) {
      const k = g[r][c]
      if (k === EMPTY) continue
      const list = byKind.get(k)
      if (list) list.push([r, c])
      else byKind.set(k, [[r, c]])
    }
  }
  for (const list of byKind.values()) {
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const line = findPath(g, list[i], list[j])
        if (line) return line
      }
    }
  }
  return null
}

/**
 * True when removing pairs greedily clears the whole board. That is a sure
 * sign the board can be finished; a board that fails this is dealt again.
 */
export function canClear(grid: Grid): boolean {
  const g = grid.map((row) => row.slice())
  let left = tilesLeft(g)
  while (left > 0) {
    const move = findMove(g)
    if (!move) return false
    const a = move[0]
    const b = move[move.length - 1]
    g[a[0]][a[1]] = EMPTY
    g[b[0]][b[1]] = EMPTY
    left -= 2
  }
  return true
}

/** How many different pictures a board of n tiles uses: about four of each. */
export function kindsFor(n: number, available: number): number {
  return Math.min(available, Math.max(6, Math.round(n / 4)))
}

/** A new board that can always be cleared. */
export function deal(R: number, C: number, layout: LayoutId, kinds: number, random: Random = Math.random): Grid {
  const cells = layoutCells(R, C, layout)
  const values: number[] = []
  for (let i = 0; i < cells.length / 2; i++) {
    const k = Math.floor(i / 2) % kinds
    values.push(k, k)
  }
  for (let attempt = 0; attempt < 500; attempt++) {
    shuffle(values, random)
    const g = emptyGrid(R, C)
    cells.forEach(([r, c], i) => (g[r][c] = values[i]))
    if (canClear(g)) return g
  }
  throw new Error('连连看：发牌失败')
}

/** Mixes the tiles still on the board into a new arrangement that can still be cleared. */
export function reshuffle(grid: Grid, random: Random = Math.random): Grid {
  const cells: Point[] = []
  const values: number[] = []
  for (let r = 1; r < grid.length - 1; r++) {
    for (let c = 1; c < grid[0].length - 1; c++) {
      if (grid[r][c] !== EMPTY) {
        cells.push([r, c])
        values.push(grid[r][c])
      }
    }
  }
  let fallback: Grid | null = null
  for (let attempt = 0; attempt < 500; attempt++) {
    shuffle(values, random)
    const g = grid.map((row) => row.slice())
    cells.forEach(([r, c], i) => (g[r][c] = values[i]))
    if (canClear(g)) return g
    if (!fallback && findMove(g)) fallback = g
  }
  return fallback ?? grid.map((row) => row.slice())
}

// ---- 难度 ----

export type DifficultyId = 'easy' | 'normal' | 'hard'

export const DIFFICULTIES: Record<DifficultyId, { name: string; rows: number; cols: number; secondsPerTile: number }> = {
  easy: { name: '简单', rows: 6, cols: 10, secondsPerTile: 3 },
  normal: { name: '普通', rows: 8, cols: 14, secondsPerTile: 2.6 },
  hard: { name: '困难', rows: 10, cols: 18, secondsPerTile: 2.2 },
}
export const DIFFICULTY_IDS = Object.keys(DIFFICULTIES) as DifficultyId[]

/** Seconds on the countdown for a board of n tiles. */
export function timeLimit(difficulty: DifficultyId, tiles: number): number {
  return Math.round(tiles * DIFFICULTIES[difficulty].secondsPerTile)
}
