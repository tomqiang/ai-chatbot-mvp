import test from 'node:test'
import assert from 'node:assert/strict'
import { act, BELL, CARDS, digest, left, legal, newGame, settle, shrunk, tick, WINS, type Action, type Game, type Side } from '../features/eraser-flick/lib/game'
import { think } from '../features/eraser-flick/lib/bot'
import { Session, type Wire } from '../features/eraser-flick/lib/session'
import type { Msg } from '../shared/online/link'

function dice(seed: number) {
  let s = seed || 1
  return () => {
    s = (Math.imul(s, 48271) >>> 0) % 2147483647
    return (s || 1) / 2147483647
  }
}

const at = (g: Game, side: Side, kind: string) => g.world.bodies.find((b) => b.side === side && b.kind === kind)!

test('a new round puts three erasers on each side, mirrored', () => {
  const g = newGame(5)
  assert.equal(left(g, 0), 3)
  assert.equal(left(g, 1), 3)
  for (const kind of ['big', 'mid', 'small']) {
    assert.equal(at(g, 0, kind).x, -at(g, 1, kind).x)
    assert.equal(at(g, 0, kind).y, -at(g, 1, kind).y)
  }
})

test('a full flick at the rival knocks it back and can fall off the far edge', () => {
  let g = newGame(5)
  g.turn = 0
  const before = at(g, 1, 'big').x
  g = settle(act(g, { t: 'flick', id: at(g, 0, 'big').id, dx: 1000, dy: 0, hop: false }, 0))
  const foe = at(g, 1, 'big')
  assert.ok(foe.out === 'fell' || foe.x > before + 40, `rival moved to ${foe.x}`)
  assert.equal(g.phase, 'aim')
  assert.equal(g.turn, 1)
})

test('flicking your own eraser off the desk loses it', () => {
  let g = newGame(5)
  g.turn = 0
  g = settle(act(g, { t: 'flick', id: at(g, 0, 'small').id, dx: 0, dy: 1000, hop: false }, 0))
  assert.equal(at(g, 0, 'small').out, 'fell')
  assert.equal(left(g, 0), 2)
})

test('a hop that lands on the rival covers it, and flies over what is in between', () => {
  let g = newGame(5)
  g.turn = 0
  const me = at(g, 0, 'big')
  const foe = at(g, 1, 'big')
  foe.x = me.x + 960 * (1120 / 2600) * 0.8
  foe.y = me.y
  const wall = at(g, 1, 'mid')
  wall.x = me.x + 160
  wall.y = me.y
  g = settle(act(g, { t: 'flick', id: me.id, dx: 800, dy: 0, hop: true }, 0))
  assert.equal(at(g, 1, 'big').out, 'covered')
  assert.equal(at(g, 1, 'mid').out, null)
  assert.equal(g.hops[0], 0)
  assert.equal(at(g, 0, 'big').out, null)
})

test('only the player whose turn it is may flick, only their own eraser, with a sane pull', () => {
  const g = newGame(5)
  g.turn = 0
  const mine = at(g, 0, 'big').id
  const ok: Action = { t: 'flick', id: mine, dx: 500, dy: 0, hop: false }
  assert.ok(legal(g, ok, 0))
  assert.ok(!legal(g, ok, 1))
  assert.ok(!legal(g, { ...ok, id: at(g, 1, 'big').id }, 0))
  assert.ok(!legal(g, { ...ok, dx: 5000 }, 0))
  assert.ok(!legal(g, { ...ok, dx: 0.5 }, 0))
  assert.ok(!legal(g, { ...ok, dx: 10 }, 0))
  assert.equal(act(g, ok, 1), g)
})

test('after the bell the desk shrinks, so no round goes on forever', () => {
  let g = newGame(5)
  let n = 0
  while (g.phase === 'aim' && n++ < 60) g = settle(act(g, { t: 'skip' }, g.turn))
  assert.ok(n > BELL && n < 40, `round ended after ${n} skips`)
  assert.ok(shrunk(g) > 0)
  assert.notEqual(g.phase, 'aim')
})

test('the round loser picks one of three cards, it lasts, and they start the next round', () => {
  let g = newGame(5)
  for (const b of g.world.bodies) if (b.side === 1 && b.kind !== 'small') b.out = 'fell'
  g.turn = 1
  g = settle(act(g, { t: 'flick', id: at(g, 1, 'small').id, dx: 0, dy: -1000, hop: false }, 1))
  assert.equal(g.phase, 'pick')
  assert.equal(g.loser, 1)
  assert.deepEqual(g.wins, [1, 0])
  assert.equal(new Set(g.offer).size, 3)
  assert.ok(!legal(g, { t: 'pick', card: g.offer[0] }, 0))
  g.offer = ['extra', 'giant', 'wall']
  g = act(g, { t: 'pick', card: 'extra' }, 1)
  assert.equal(g.phase, 'aim')
  assert.equal(g.turn, 1)
  assert.equal(left(g, 1), 4)
  assert.equal(left(g, 0), 3)
})

test('every card starts a playable round', () => {
  for (const c of CARDS) {
    for (const side of [0, 1] as Side[]) {
      let g = newGame(9)
      g.phase = 'pick'
      g.loser = side
      g.cards[side] = [c.id]
      g.offer = [c.id]
      g = act(g, { t: 'pick', card: c.id }, side)
      const again = settle(act(g, { t: 'skip' }, g.turn))
      assert.equal(left(again, 0) >= 3 && left(again, 1) >= 3, true, c.id)
      for (const b of again.world.bodies) assert.ok(Number.isFinite(b.x + b.y + b.c), c.id)
    }
  }
})

test('two bots always finish a match, and the same actions give the same result', () => {
  for (const seed of [3, 44, 505]) {
    const rnd = dice(seed)
    let a = newGame(seed)
    let b = newGame(seed)
    let guard = 0
    while (a.phase !== 'over' && guard++ < 500) {
      const side = a.phase === 'pick' ? a.loser! : a.turn
      const move: Action = a.phase === 'aim' ? think(a, side, 'easy', rnd) : a.phase === 'pick' ? { t: 'pick', card: a.offer[0] } : { t: 'next' }
      a = settle(act(a, move, side))
      b = act(b, JSON.parse(JSON.stringify(move)), side)
      b = JSON.parse(JSON.stringify(b)) as Game // 像从网上收到的那样
      while (b.phase === 'moving') tick(b)
      assert.equal(digest(a), digest(b))
    }
    assert.equal(a.phase, 'over')
    assert.equal(Math.max(...a.wins), WINS)
  }
})

// ---- 两台设备 ----

function pair(delay = 8) {
  const boxes: { due: number; m: Msg }[][] = [[], []]
  const state = { now: 0, link: 'on' }
  const quiet = { event() {}, acted() {}, changed() {}, before() {} }
  const make = (seat: 0 | 1): Session => {
    const wire: Wire = {
      get state() {
        return state.link
      },
      seat,
      send: (m) => void boxes[1 - seat].push({ due: state.now + delay, m: JSON.parse(JSON.stringify(m)) }),
      sendFast: (m) => void boxes[1 - seat].push({ due: state.now + delay, m: JSON.parse(JSON.stringify(m)) }),
      take: () => {
        const out: Msg[] = []
        while (boxes[seat].length && boxes[seat][0].due <= state.now) out.push(boxes[seat].shift()!.m)
        return out
      },
    }
    return new Session(wire, quiet, () => 1000 + state.now)
  }
  const s = [make(0), make(1)]
  const run = (frames: number, each?: () => void) => {
    for (let i = 0; i < frames; i++) {
      state.now++
      for (const x of s) x.update(1 / 60)
      each?.()
    }
  }
  return { s, run, make, state, boxes }
}

test('online: both devices play the same match to the end', () => {
  const { s, run } = pair()
  s[0].startOnline(true)
  s[1].startOnline(true)
  run(20)
  assert.equal(s[0].match, s[1].match)
  const rnd = dice(8)
  let guard = 0
  while (s[0].game.phase !== 'over' && guard++ < 600) {
    for (const x of s) {
      if (x.game.phase === 'moving' || !x.mine) continue
      if (x.game.phase === 'aim') x.do(think(x.game, x.me, 'easy', rnd))
      else if (x.game.phase === 'pick') x.do({ t: 'pick', card: x.game.offer[0] })
    }
    run(130)
    assert.equal(digest(s[0].game), digest(s[1].game))
    assert.equal(s[0].game.phase, s[1].game.phase)
  }
  assert.equal(s[0].game.phase, 'over')
  // 两边同时点「再来一盘」也只开一盘
  s[0].do({ t: 'again' })
  s[1].do({ t: 'again' })
  run(40)
  assert.equal(digest(s[0].game), digest(s[1].game))
  assert.deepEqual(s[0].game.wins, [0, 0])
})

test('online: a device that reloads gets the whole match back, host or not', () => {
  for (const seat of [0, 1] as const) {
    const { s, run, make } = pair()
    s[0].startOnline(true)
    s[1].startOnline(true)
    run(20)
    const who = s[0].mine ? s[0] : s[1]
    who.do({ t: 'flick', id: who.game.world.bodies.find((b) => b.side === who.me)!.id, dx: who.me ? -600 : 600, dy: 0, hop: false })
    run(200)
    const want = digest(s[0].game)
    s[seat] = make(seat)
    s[seat].startOnline(false)
    const other = s[1 - seat] as unknown as { hear(m: Msg): void }
    other.hear({ k: '@mate', fresh: true })
    run(30)
    assert.equal(digest(s[seat].game), want)
    assert.equal(s[seat].match, s[1 - seat].match)
  }
})

test('online: the clock stops while the partner is away, and running out skips the turn', () => {
  const { s, run, state } = pair()
  s[0].startOnline(true)
  s[1].startOnline(true)
  run(20)
  const n = s[0].game.n
  state.link = 'away'
  run(60 * 40)
  assert.equal(s[0].game.n, n)
  state.link = 'on'
  run(60 * 27)
  assert.equal(s[0].game.n, n + 1)
  assert.equal(digest(s[0].game), digest(s[1].game))
})

test('online: if the two ever disagree, both end up with seat 0’s table', () => {
  const { s, run } = pair()
  s[0].startOnline(true)
  s[1].startOnline(true)
  run(20)
  s[1].game.world.bodies[4].x += 30
  const who = s[0].mine ? s[0] : s[1]
  who.do({ t: 'skip' })
  run(60)
  assert.equal(digest(s[0].game), digest(s[1].game))
})
