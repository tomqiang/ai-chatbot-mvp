import test from 'node:test'
import assert from 'node:assert/strict'
import { solve, type Who } from '../features/maze/lib/borrow/level'
import { levels } from '../features/maze/lib/borrow/levels'
import { BorrowSession, levelOf, validSpec } from '../features/maze/lib/borrow/session'
import { saveKey } from '../features/maze/lib/shell/app'
import { total } from '../features/maze/lib/borrow/rules'
import type { Link, Msg } from '../features/maze/lib/link'
import { rng, type Dir, type Pair, type PlayerInput } from '../features/maze/lib/types'

const idle = (): PlayerInput => ({ dirs: [], action: false })

// 一对假的连接：每条消息晚 delay 帧才到。
function wires(delay: () => number) {
  const clock = { t: 0 }
  const boxes: { at: number; m: Msg }[][] = [[], []]
  const cut = { on: false }
  const link = (seat: 0 | 1): Link => ({
    seat,
    mateHere: true,
    ping: 0,
    send(m) {
      if (cut.on) return
      const box = boxes[1 - seat]
      const at = Math.max(clock.t + delay(), box.at(-1)?.at ?? 0) // 顺序不变
      box.push({ at, m: JSON.parse(JSON.stringify(m)) })
    },
    fast() {},
    take() {
      const box = boxes[seat]
      const n = box.findIndex((x) => x.at > clock.t)
      return box.splice(0, n < 0 ? box.length : n).map((x) => x.m)
    },
  })
  return { clock, cut, a: link(0), b: link(1) }
}

function tick(s: BorrowSession, dirs: Dir[]) {
  for (const m of s.link!.take()) s.receive(m)
  const input: Pair<PlayerInput> = [idle(), idle()]
  input[s.me] = { dirs, action: false }
  s.frame(1 / 60, input)
}

const same = (a: BorrowSession, b: BorrowSession) => {
  assert.deepEqual(a.game.pos, b.game.pos)
  assert.equal(a.game.got, b.game.got)
  assert.equal(total(a.game), total(b.game))
}

test('两台设备乱走一通，停下来以后两边一模一样，而且都还能过关', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const r = rng(seed)
    const w = wires(() => 3 + ((r() * 14) | 0))
    const spec = { kind: 'level', i: seed % levels().length } as const
    const a = new BorrowSession(spec, w.a)
    const b = new BorrowSession(spec, w.b, { announce: false })
    const hold: Dir[][] = [[], []]
    for (let f = 0; f < 3000; f++) {
      w.clock.t++
      if (r() < 0.06) hold[0] = r() < 0.2 ? [] : [((r() * 4) | 0) as Dir]
      if (r() < 0.06) hold[1] = r() < 0.2 ? [] : [((r() * 4) | 0) as Dir]
      tick(a, hold[0])
      tick(b, hold[1])
    }
    for (let f = 0; f < 400; f++) {
      w.clock.t++
      tick(a, [])
      tick(b, [])
    }
    same(a, b)
    if (!a.game.won) assert.ok(solve(a.game.level, { pos: a.game.pos, got: 0 }), `种子 ${seed} 走进了死局`)
  }
})

test('两台设备照着解法各走各的，两边同时过关', () => {
  const w = wires(() => 8)
  const a = new BorrowSession({ kind: 'level', i: 4 }, w.a)
  const b = new BorrowSession({ kind: 'level', i: 0 }, w.b, { announce: false, epoch: 0 })
  for (let f = 0; f < 20; f++) {
    w.clock.t++
    tick(a, [])
    tick(b, [])
  }
  assert.equal(b.game.level.name, a.game.level.name) // 换关的消息到了
  const moves = solve(a.game.level, undefined, { stars: true })!.moves
  for (const m of moves) {
    for (let f = 0; f < 40; f++) {
      w.clock.t++
      const go = (who: Who) => (f === 12 && m.who === who ? [m.dir] : [])
      tick(a, go(0))
      tick(b, go(1))
    }
  }
  assert.ok(a.game.won && b.game.won)
  same(a, b)
})

test('一台刷新后回来，能接着刚才的局面', () => {
  const w = wires(() => 4)
  const a = new BorrowSession({ kind: 'level', i: 1 }, w.a)
  let b = new BorrowSession({ kind: 'level', i: 1 }, w.b, { announce: false })
  for (let f = 0; f < 200; f++) {
    w.clock.t++
    tick(a, [f % 40 < 20 ? 2 : 1])
    tick(b, [f % 50 < 25 ? 1 : 0])
  }
  const before = [...b.game.pos]
  w.b.take()
  b = new BorrowSession({ kind: 'level', i: 1 }, w.b, { announce: false, epoch: 0 })
  w.b.send({ k: 'need' })
  for (let f = 0; f < 60; f++) {
    w.clock.t++
    tick(a, [])
    tick(b, [])
  }
  assert.equal(b.game.pos[1], a.game.pos[1])
  assert.equal(b.game.pos[1], before[1])
  same(a, b)
  // 回来以后还能继续走，对方也看得到。
  const steps = total(a.game)
  for (let f = 0; f < 120; f++) {
    w.clock.t++
    tick(a, [])
    tick(b, [f % 60 < 30 ? 0 : 3])
  }
  for (let f = 0; f < 60; f++) {
    w.clock.t++
    tick(a, [])
    tick(b, [])
  }
  same(a, b)
  assert.ok(total(a.game) > steps)
})

test('坏消息不会弄坏一局；每日迷宫同一天是同一张', () => {
  const w = wires(() => 1)
  const a = new BorrowSession({ kind: 'level', i: 2 }, w.a)
  for (const m of [{ k: 'mv', e: 1, n: 1, at: 0 }, { k: 'mv', e: 1, n: 2, at: 1e9 }, { k: 'mv', e: 1, n: 3, at: '5' }, { k: 'go', game: 'borrow', e: 9, spec: { kind: 'level', i: 99 } }, { k: 'full', game: 'borrow', e: 9, spec: { kind: 'level', i: 1 }, all: 3 }] as Msg[]) a.receive(m)
  for (let i = 0; i < 30; i++) tick(a, [])
  assert.equal(a.epoch, 1)
  assert.deepEqual(a.game.pos, a.game.level.start)
  assert.deepEqual(levelOf({ kind: 'daily', date: '2026-12-24' }), levelOf({ kind: 'daily', date: '2026-12-24' }))
  assert.notDeepEqual(levelOf({ kind: 'daily', date: '2026-12-24' }).cells, levelOf({ kind: 'daily', date: '2026-12-25' }).cells)
  assert.ok(!validSpec({ kind: 'daily', date: 'x' }))
  assert.equal(saveKey('borrow', { kind: 'random', diff: 'easy', seed: 1 }), null)
})
