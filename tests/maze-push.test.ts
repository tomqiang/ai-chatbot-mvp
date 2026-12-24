import test from 'node:test'
import assert from 'node:assert/strict'
import { act, copyPush, GEMS, legal, linked, N, newPush, opposite, pathTo, reach, slotInfo, spin, type Action, type PushState } from '../features/maze/lib/push/rules'
import { KINDS, PushSession } from '../features/maze/lib/push/session'
import type { Link, Msg } from '../features/maze/lib/link'
import { rng, type Dir } from '../features/maze/lib/types'

const total = (s: PushState) => [...s.tiles, s.spare].filter((t) => t.gem >= 0).length

// 随便但合法的一步
function any(s: PushState, r: () => number): Action {
  if (r() < 0.03) return { a: 'skip' }
  if (s.phase === 'push') {
    let slot = Math.floor(r() * 12)
    if (slot === s.banned) slot = (slot + 1) % 12
    return { a: 'push', slot, turns: Math.floor(r() * 4) }
  }
  if (r() < 0.1 && s.twists[s.turn]) return { a: 'twist', at: Math.floor(r() * 49) }
  const near = [...reach(s.tiles, s.pawns[s.turn]).keys()]
  const want = near.find((i) => s.want[s.turn].includes(s.tiles[i].gem))
  return { a: 'walk', to: want ?? near[Math.floor(r() * near.length)] }
}

test('开局公平：两人的两件目标离自己差不多远，宝贝不多不少', () => {
  for (let seed = 1; seed < 200; seed++) {
    const s = newPush(seed, 4)
    assert.equal(total(s), GEMS)
    assert.equal(new Set([...s.want[0], ...s.want[1], ...s.pool]).size, GEMS)
    const far = (who: 0 | 1) =>
      s.want[who].reduce((sum, g) => {
        const i = s.tiles.findIndex((t) => t.gem === g)
        const p = s.pawns[who]
        return sum + Math.abs((i % N) - (p % N)) + Math.abs(Math.floor(i / N) - Math.floor(p / N))
      }, 0)
    assert.ok(Math.abs(far(0) - far(1)) <= 2, `种子 ${seed}`)
  }
})

test('推一行：整行挪一格，人跟着走，推出去从另一头回来，不能马上推回去', () => {
  const s = newPush(8, 4)
  s.turn = 0
  const { cells } = slotInfo(9) // 左边第一个入口：第 2 行往右
  assert.deepEqual(cells, [7, 8, 9, 10, 11, 12, 13])
  s.pawns = [13, 9]
  const ids = cells.map((c) => s.tiles[c].id)
  const spare = s.spare
  act(s, { a: 'push', slot: 9, turns: 1 })
  assert.deepEqual(cells.map((c) => s.tiles[c].id), [spare.id, ...ids.slice(0, 6)])
  assert.equal(s.tiles[7].ways, spin(spare.ways, 1))
  assert.equal(s.spare.id, ids[6])
  assert.deepEqual(s.pawns, [7, 10])
  assert.equal(s.banned, opposite(9))
  act(s, { a: 'walk', to: s.pawns[0] })
  assert.equal(legal(s, { a: 'push', slot: opposite(9), turns: 0 }), false)
  assert.equal(opposite(opposite(4)), 4)
})

test('路要两边都通才能走；路过就捡到', () => {
  const s = newPush(3, 4)
  for (let i = 0; i < 49; i++) for (let d = 0; d < 4; d++) {
    const to = linked(s.tiles, i, d as Dir)
    if (to !== null) assert.equal(linked(s.tiles, to, ((d + 2) % 4) as Dir), i)
  }
  for (const t of s.tiles) t.ways = 15
  s.phase = 'walk'
  s.turn = 0
  s.pawns[0] = 0
  s.tiles.forEach((t) => (t.gem = -1))
  s.tiles[1].gem = s.want[0][0]
  const path = pathTo(s.tiles, 0, 2)!
  assert.deepEqual(path, [0, 1, 2])
  const out = act(s, { a: 'walk', to: 2 })
  assert.equal(out.got.length, 1)
  assert.equal(s.score[0], 1)
  assert.equal(s.want[0].length, 2)
  assert.equal(s.turn, 1)
})

test('转砖每人两次，同一回合接着转同一块不再花次数', () => {
  const s = newPush(5, 4)
  const who = s.turn
  act(s, { a: 'push', slot: 0, turns: 0 })
  act(s, { a: 'twist', at: 20 })
  act(s, { a: 'twist', at: 20 })
  assert.equal(s.twists[who], 1)
  act(s, { a: 'twist', at: 21 })
  assert.equal(s.twists[who], 0)
  assert.equal(legal(s, { a: 'twist', at: 22 }), false)
  assert.equal(legal(s, { a: 'twist', at: 21 }), true)
})

test('随便乱走一千步，宝贝和砖都不会丢；总能分出胜负', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const r = rng(seed)
    const s = newPush(seed, 4)
    let n = 0
    while (s.phase !== 'over' && n++ < 3000) {
      const a = any(s, r)
      assert.ok(legal(s, a))
      act(s, a)
      assert.equal(new Set([...s.tiles, s.spare].map((t) => t.id)).size, 50)
      assert.equal(total(s), GEMS - s.score[0] - s.score[1])
    }
    assert.notEqual(s.winner, null)
  }
})

test('两台设备：轮流走、中途刷新，两边棋盘一样', () => {
  const box: Msg[][] = [[], []]
  const link = (seat: 0 | 1): Link => ({ seat, mateHere: true, ping: 0, send: (m) => void box[1 - seat].push(JSON.parse(JSON.stringify(m))), fast() {}, take: () => box[seat].splice(0) })
  const spec = { kind: 'random', diff: 'std', seed: 77 }  as const
  const r = rng(9)
  const a = new PushSession(spec, link(0))
  let b = new PushSession({ ...spec, seed: 1 }, link(1), { announce: false })
  const pump = (s: PushSession) => {
    for (const m of s.link!.take()) s.receive(m)
    while (s.pending.length) s.next()
  }
  pump(b)
  for (let n = 0; n < 400 && a.state.phase !== 'over'; n++) {
    const s = a.state.turn === 0 ? a : b
    const wrong = s === a ? b : a
    assert.equal(wrong.do(any(copyPush(wrong.state), r)), null) // 不是你的回合，动不了
    s.do(any(s.state, r))
    pump(a)
    pump(b)
    assert.deepEqual(a.state, b.state)
    if (n === 21) {
      b = new PushSession({ ...spec, seed: 5 }, link(1), { epoch: 0, announce: false })
      a.sendAll()
      pump(b)
      assert.deepEqual(a.state, b.state)
    }
  }
  assert.equal(a.state.phase, 'over')
  assert.equal(KINDS.std.goal, Math.max(...a.state.score))
})
