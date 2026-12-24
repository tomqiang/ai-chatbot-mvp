import test from 'node:test'
import assert from 'node:assert/strict'
import { AGAIN, BELL, CARDS, clone, count, digest, JUMP, LEFT, newGame, PICK, PUSH, RIGHT, STAGES, step, WINS, type Event, type Game, type Side } from '../features/desk-brawl/lib/game'
import { Bot } from '../features/desk-brawl/lib/bot'
import { Netplay, type Wire } from '../features/desk-brawl/lib/netplay'
import type { Msg } from '../shared/online/link'

function dice(seed: number) {
  let s = seed || 1
  return () => {
    s = (Math.imul(s, 48271) >>> 0) % 2147483647
    return (s || 1) / 2147483647
  }
}

function fight(seed = 3): Game {
  const g = newGame(seed)
  while (g.phase !== 'fight') step(g, 0, 0)
  return g
}
const run = (g: Game, n: number, a = 0, b = 0): Event[] => {
  const out: Event[] = []
  for (let i = 0; i < n; i++) out.push(...step(g, a, b))
  return out
}

test('nobody can move before 开始, and both stand still on a platform when idle', () => {
  const g = newGame(3)
  const x = g.men[0].x
  run(g, 50, RIGHT, LEFT)
  assert.equal(g.men[0].x, x)
  while (g.phase !== 'fight') step(g, 0, 0)
  run(g, 120)
  assert.ok(g.men.every((m) => m.ground >= 0))
})

test('a tap pushes after a visible wind-up, holding makes it stronger', () => {
  const hit = (hold: number) => {
    const g = fight()
    g.men[0].x = 0
    g.men[1].x = 70
    let first = -1
    for (let i = 1; i <= 80 && first < 0; i++) if (step(g, i <= hold ? PUSH : 0, 0).some((e) => e.t === 'hit')) first = i
    return { first, speed: g.men[1].vx, shaky: g.men[1].shaky }
  }
  const tap = hit(1)
  const full = hit(60)
  assert.ok(tap.first >= 14 && tap.first <= 18, `tap landed at ${tap.first}`)
  assert.ok(full.first > tap.first + 25)
  assert.ok(full.speed > tap.speed * 1.1 && full.shaky > tap.shaky)
})

test('the more shaky, the further the same push sends you', () => {
  const far = (shaky: number) => {
    const g = fight()
    g.men[0].x = -60
    g.men[1].x = 0
    g.men[1].shaky = shaky
    run(g, 1, PUSH)
    run(g, 40)
    return g.men[1].x
  }
  assert.ok(far(90) > far(0) + 120)
})

test('two pushes at the same moment bounce both back, nobody gets hurt', () => {
  const g = fight()
  g.men[0].x = -35
  g.men[1].x = 35
  const ev = [...step(g, PUSH, PUSH), ...run(g, 30)]
  assert.ok(ev.some((e) => e.t === 'clash'))
  assert.ok(!ev.some((e) => e.t === 'hit'))
  assert.equal(g.men[0].shaky + g.men[1].shaky, 0)
})

test('someone who slips off an edge can grab it once and jump back up', () => {
  const g = fight()
  const p = g.floor[0]
  const m = g.men[0]
  m.x = p.x - p.w / 2 - 40
  m.y = p.y + 60
  m.vy = 3
  m.ground = -1
  const ev = run(g, 20)
  assert.ok(ev.some((e) => e.t === 'hang'))
  assert.equal(m.move, 'hang')
  run(g, 1, JUMP)
  run(g, 45, RIGHT)
  assert.ok(m.ground >= 0, 'back on the platform')
})

test('every stage ends by itself after the bell, however long both stand still', () => {
  STAGES.forEach((_, i) => {
    let g = newGame(1)
    for (let s = 2; g.stage !== i; s++) {
      g = newGame(s)
      if (i === 0) break
      g.phase = 'pick'
      g.loser = 0
      g.offer = ['light', 'fist', 'long']
      step(g, PICK, 0)
    }
    while (g.phase !== 'fight') step(g, 0, 0)
    let bell = false
    let n = 0
    while (g.phase === 'fight' && n++ < 60 * 60) bell = step(g, 0, 0).some((e) => e.t === 'bell') || bell
    assert.ok(bell, STAGES[i].name)
    assert.ok(g.clock > BELL && g.clock < 60 * 60, `${STAGES[i].name} ended at ${g.clock}`)
  })
})

test('the round loser picks a card, both keep playing, first to four wins', () => {
  const g = fight()
  g.men[1].y = 700
  g.men[1].ground = -1
  step(g, 0, 0)
  assert.equal(g.phase, 'end')
  assert.deepEqual(g.wins, [1, 0])
  while ((g.phase as string) !== 'pick') step(g, 0, 0)
  assert.equal(new Set(g.offer).size, 3)
  run(g, 5, PICK, 0) // 赢的人挑不了
  assert.equal(g.phase, 'pick')
  const want = g.offer[1]
  step(g, 0, PICK * 2)
  assert.equal(count(g, 1, want), 1)
  assert.equal(g.round, 2)
  g.wins = [WINS - 1, 0]
  while (g.phase !== 'fight') step(g, 0, 0)
  g.men[1].y = 700
  g.men[1].ground = -1
  run(g, 200)
  assert.equal(g.phase, 'over')
  step(g, AGAIN, 0)
  assert.deepEqual(g.wins, [0, 0])
  assert.deepEqual(g.cards, [[], []])
})

test('every card works without breaking the game', () => {
  for (const c of CARDS) {
    const g = fight(5)
    g.cards = [[c.id, c.id], [c.id]]
    const a = new Bot(0, 'hard', dice(4))
    const b = new Bot(1, 'normal', dice(9))
    for (let i = 0; i < 1500; i++) step(g, a.keys(clone(g)), b.keys(clone(g)))
    for (const m of g.men) assert.ok(Number.isFinite(m.x + m.y + m.vx + m.vy + m.shaky), c.id)
  }
})

test('a copy plays on exactly like the original, also after a trip through JSON', () => {
  const g = fight(11)
  const a = new Bot(0, 'hard', dice(1))
  const b = new Bot(1, 'hard', dice(2))
  for (let i = 0; i < 300; i++) step(g, a.keys(clone(g)), b.keys(clone(g)))
  const x = clone(g)
  const y = JSON.parse(JSON.stringify(g)) as Game
  const keys = Array.from({ length: 900 }, (_, i) => [Math.floor(i / 7) % 16, Math.floor(i / 11) % 16])
  for (const [p, q] of keys) for (const z of [g, x, y]) step(z, p, q)
  assert.equal(digest(x), digest(g))
  assert.equal(digest(y), digest(g))
})

// ---- 两台设备，网络有延迟、抖动、会丢 ----

function net(o: { delay: number; jitter?: number; lose?: number; direct?: boolean; seed?: number }) {
  const rnd = dice(o.seed ?? 77)
  const s = { now: 0, state: 'on' }
  const box: { due: number; m: Msg }[][] = [[], []]
  const put = (to: number, m: Msg, sure: boolean) => {
    if (!sure && rnd() < (o.lose ?? 0)) return
    box[to].push({ due: s.now + o.delay + Math.floor(rnd() * (o.jitter ?? 0)), m: JSON.parse(JSON.stringify(m)) })
  }
  const wire = (seat: 0 | 1): Wire => ({
    seat,
    get state() {
      return s.state
    },
    ping: (o.delay * 2 * 1000) / 60,
    direct: o.direct ?? true,
    send: (m) => put(1 - seat, m, true),
    sendFast: (m) => put(1 - seat, m, false),
    take: () => {
      const ok = box[seat].filter((x) => x.due <= s.now)
      box[seat] = box[seat].filter((x) => x.due > s.now)
      return ok.map((x) => x.m)
    },
  })
  const n = [new Netplay(wire(0)), new Netplay(wire(1))]
  const bots = [new Bot(0, 'hard', dice(5)), new Bot(1, 'hard', dice(6))]
  n[0].me = 0
  n[1].wait()
  n[0].begin(42, 1000)
  // 记下每一帧确认过的数，最后逐帧比
  const seen = [new Map<number, number>(), new Map<number, number>()]
  const frame = (i: Side, extra = true) => {
    const w = wire(i)
    for (const m of w.take()) n[i].hear(m)
    if (!extra) return
    const keys = bots[i].keys(clone(n[i].game)) | (n[i].game.phase === 'over' ? AGAIN * (s.now % 2) : 0)
    n[i].onConfirm = (g) => seen[i].set(g.tick, digest(g))
    n[i].frame(keys)
  }
  const go = (frames: number, skew = 0) => {
    for (let k = 0; k < frames; k++) {
      s.now++
      frame(0)
      if (!skew || k % skew) frame(1)
    }
  }
  const same = () => {
    let checked = 0
    for (const [t, d] of seen[0]) {
      const e = seen[1].get(t)
      if (e === undefined) continue
      assert.equal(d, e, `tick ${t}`)
      checked++
    }
    return checked
  }
  return { n, go, same, s, seen, wire, frame }
}

test('online: confirmed frames are identical on both devices, on a good and on a bad network', () => {
  for (const o of [
    { delay: 1, jitter: 1 },
    { delay: 4, jitter: 4, lose: 0.1 },
    { delay: 9, jitter: 6, lose: 0.15, direct: false },
  ]) {
    const x = net(o)
    x.go(60 * 70)
    assert.ok(x.n[0].game.tick > 60 * 55, `played ${x.n[0].game.tick} of ${60 * 70} at ${JSON.stringify(o)}`)
    assert.ok(x.same() > 60 * 50)
    if (o.lose) assert.ok(x.n[0].rollbacks > 20)
  }
})

test('online: a slower device is waited for, not left behind', () => {
  const x = net({ delay: 3, jitter: 2 })
  x.go(60 * 30, 10) // 第二台每 10 帧漏一帧
  assert.ok(Math.abs(x.n[0].game.tick - x.n[1].game.tick) < 26)
  assert.ok(x.same() > 1000)
})

test('online: a device that reloads gets the running game back, host or not', () => {
  for (const seat of [0, 1] as Side[]) {
    const x = net({ delay: 3, jitter: 2 })
    x.go(700)
    const wins = [...x.n[0].game.wins]
    const round = x.n[0].game.round
    x.n[seat] = new Netplay(x.wire(seat))
    x.n[seat].wait()
    x.seen[0].clear()
    x.seen[1].clear()
    x.n[1 - seat].hear({ k: '@mate', fresh: true })
    x.go(60)
    assert.equal(x.n[seat].ready, true)
    assert.equal(x.n[seat].match, x.n[1 - seat].match)
    assert.deepEqual(x.n[seat].game.wins, wins)
    assert.ok(x.n[seat].game.round >= round)
    x.go(400)
    assert.ok(x.same() > 100)
  }
})

test('online: a break in the connection pauses the game and it goes on afterwards', () => {
  const x = net({ delay: 3 })
  x.go(400)
  x.s.state = 'away'
  const t = x.n[0].game.tick
  x.go(600)
  assert.equal(x.n[0].game.tick, t)
  x.s.state = 'on'
  x.go(300)
  assert.ok(x.n[0].game.tick > t + 200)
  assert.ok(x.same() > 100)
})

test('online: if the two ever disagree, seat 0 sends the game again', () => {
  const x = net({ delay: 2 })
  x.go(200)
  const base = (x.n[1] as unknown as { base: Game }).base
  base.men[0].x += 40
  x.go(300)
  x.seen[0].clear()
  x.seen[1].clear()
  x.go(300)
  assert.ok(x.same() > 100)
  assert.ok(x.n[0].match > 1000)
})
