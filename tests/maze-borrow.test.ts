import test from 'node:test'
import assert from 'node:assert/strict'
import { neverStuck, needsBoth, parseLevel, randomLevel, solve, tryMove, type Level, type Move } from '../features/maze/lib/borrow/level'
import { levels } from '../features/maze/lib/borrow/levels'
import { allStars, newBorrow, rating, showHint, stepBorrow, total } from '../features/maze/lib/borrow/rules'
import type { Dir, Pair, PlayerInput } from '../features/maze/lib/types'

const idle: PlayerInput = { dirs: [], action: false }

// 用真正的一帧一帧的规则，把解法走一遍。
function play(level: Level, moves: Move[]) {
  const g = newBorrow(level)
  for (const m of moves) {
    const input: Pair<PlayerInput> = [idle, idle]
    input[m.who] = { dirs: [m.dir], action: false }
    const before = total(g)
    stepBorrow(g, 1 / 60, input)
    assert.equal(total(g), before + 1, `${level.name}：这一步没走成`)
    for (let i = 0; i < 20 && !g.won; i++) stepBorrow(g, 1 / 60, [idle, idle])
  }
  return g
}

test('每一关都走得通，照最短的走法能拿三颗星', () => {
  for (const level of levels()) {
    const best = solve(level, undefined, { stars: true })
    assert.ok(best, level.name)
    const g = play(level, best.moves)
    assert.ok(g.won, level.name)
    assert.ok(allStars(g), level.name)
    assert.equal(rating(g), 3, level.name)
  }
})

test('每一关都缺一不可，而且怎么走都不会进死局', () => {
  for (const level of levels()) {
    assert.ok(needsBoth(level), `${level.name}：一个人就能走到出口`)
    assert.ok(neverStuck(level), `${level.name}：有走不出去的站位`)
  }
})

test('自己的灯照到雾墙没有用，搭档的灯照到才行', () => {
  const l = parseLevel('t', ['##########', '#A.~.....#', '#ab#....B#', '##########'])
  const [a, b] = l.start
  assert.equal(tryMove(l, [a + 1, b], 0, 1), 'fog')
  assert.equal(tryMove(l, [a + 1, a + 4], 0, 1), a + 2)
  // 走到一半灯没了：停在雾里，灯回来就能走。
  assert.equal(tryMove(l, [a + 2, b], 0, 1), 'stuck')
  assert.equal(tryMove(l, [a + 2, a + 4], 0, 1), a + 3)
})

test('石门只在有人踩着石板时能进', () => {
  const l = parseLevel('t', ['#######', '#A.X.a#', '#B.x.b#', '#######'])
  const [a, b] = l.start
  assert.equal(tryMove(l, [a + 1, b], 0, 1), 'gate')
  assert.equal(tryMove(l, [a + 1, b + 2], 0, 1), a + 2)
})

test('同一个种子是同一张图，随机图都走得通、缺一不可', () => {
  for (const kind of ['easy', 'normal', 'hard'] as const) {
    for (let s = 1; s <= 6; s++) {
      const level = randomLevel(s * 1000, kind, 'r')
      assert.deepEqual(level, randomLevel(s * 1000, kind, 'r'))
      assert.ok(solve(level, undefined, { stars: true }))
      assert.ok(needsBoth(level))
      if (level.gates.length) assert.ok(neverStuck(level))
    }
  }
})

test('两个方向一起按，会走能走的那个；提示从任何位置都能带到出口', () => {
  const level = levels()[2]
  const g = newBorrow(level)
  stepBorrow(g, 1 / 60, [{ dirs: [0, 1], action: false }, idle])
  assert.equal(g.pos[0], level.start[0] + 1)
  for (let i = 0; i < 20; i++) stepBorrow(g, 1 / 60, [idle, idle])
  for (let guard = 0; guard < 200 && !g.won; guard++) {
    if (!g.hint.length) assert.ok(showHint(g))
    const m = g.hint[0]
    const input: Pair<PlayerInput> = [idle, idle]
    input[m.who] = { dirs: [m.dir as Dir], action: false }
    stepBorrow(g, 1 / 60, input)
    for (let i = 0; i < 20 && !g.won; i++) stepBorrow(g, 1 / 60, [idle, idle])
  }
  assert.ok(g.won)
})
