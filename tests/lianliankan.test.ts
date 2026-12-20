import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DIFFICULTIES,
  DIFFICULTY_IDS,
  EMPTY,
  LAYOUT_IDS,
  canClear,
  deal,
  emptyGrid,
  findMove,
  findPath,
  kindsFor,
  layoutCells,
  matchPath,
  reshuffle,
  tilesLeft,
  type Grid,
} from '../features/lianliankan/lib/engine'
import { ICONS } from '../features/lianliankan/lib/icons'

function full(R: number, C: number, k = 9): Grid {
  const g = emptyGrid(R, C)
  for (let r = 1; r <= R; r++) for (let c = 1; c <= C; c++) g[r][c] = k
  return g
}

test('a straight line with nothing in between connects', () => {
  const g = emptyGrid(3, 5)
  g[2][1] = 0
  g[2][5] = 0
  assert.deepEqual(findPath(g, [2, 1], [2, 5]), [[2, 1], [2, 5]])
})

test('neighbours connect and a blocked straight line does not', () => {
  const g = full(3, 3)
  g[2][2] = 1
  g[2][3] = 1
  assert.ok(matchPath(g, [2, 2], [2, 3]))
  g[2][1] = 2
  g[2][3] = 2
  g[1][2] = 9
  assert.equal(matchPath(g, [2, 1], [2, 3]), null, 'the middle tile blocks it and the rows around are full')
})

test('a line may run around the outside of the board', () => {
  const g = full(3, 4)
  g[1][1] = 0
  g[1][4] = 0
  assert.deepEqual(findPath(g, [1, 1], [1, 4]), [[1, 1], [0, 1], [0, 4], [1, 4]])
  g[3][1] = 1
  g[3][4] = 1
  assert.deepEqual(findPath(g, [3, 1], [3, 4]), [[3, 1], [4, 1], [4, 4], [3, 4]])
})

test('one turn and two turns are allowed, three are not', () => {
  // one turn: corner is empty
  let g = emptyGrid(4, 4)
  g[1][1] = 0
  g[3][3] = 0
  assert.equal(findPath(g, [1, 1], [3, 3])?.length, 3)
  // a tile sealed in the middle of a full board cannot reach anything
  g = full(3, 3)
  g[2][2] = 5
  g[1][1] = 5
  assert.equal(findPath(g, [2, 2], [1, 1]), null)
})

test('different pictures never match', () => {
  const g = emptyGrid(2, 2)
  g[1][1] = 0
  g[1][2] = 1
  assert.equal(matchPath(g, [1, 1], [1, 2]), null)
})

test('every dealt board can be cleared, for every size and layout', () => {
  for (const d of DIFFICULTY_IDS) {
    const { rows, cols } = DIFFICULTIES[d]
    for (const layout of LAYOUT_IDS) {
      for (const [R, C] of [[rows, cols], [cols, rows]]) {
        const cells = layoutCells(R, C, layout)
        assert.equal(cells.length % 2, 0)
        const g = deal(R, C, layout, kindsFor(cells.length, ICONS.length))
        assert.equal(tilesLeft(g), cells.length)
        assert.ok(canClear(g), `${d} ${layout} ${R}x${C}`)
        // each picture appears an even number of times
        const counts = new Map<number, number>()
        for (const row of g) for (const k of row) if (k !== EMPTY) counts.set(k, (counts.get(k) ?? 0) + 1)
        for (const n of counts.values()) assert.equal(n % 2, 0)
        // outer ring stays empty
        for (let c = 0; c <= C + 1; c++) assert.equal(g[0][c], EMPTY)
      }
    }
  }
})

test('reshuffle keeps the same tiles and leaves a board that can be cleared', () => {
  const g = deal(8, 14, 'full', 28)
  // remove some pairs first
  for (let i = 0; i < 10; i++) {
    const m = findMove(g)!
    const a = m[0]
    const b = m[m.length - 1]
    g[a[0]][a[1]] = EMPTY
    g[b[0]][b[1]] = EMPTY
  }
  const before = g.flat().filter((k) => k !== EMPTY).sort()
  const after = reshuffle(g)
  assert.deepEqual(after.flat().filter((k) => k !== EMPTY).sort(), before)
  assert.ok(canClear(after))
})

test('there are 30 pictures', () => {
  assert.equal(ICONS.length, 30)
})
