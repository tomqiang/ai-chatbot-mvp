// 12 月 26 日第二轮检查里修好的联机问题（编号 25 到 30）
import test from 'node:test'
import assert from 'node:assert/strict'
import { Session as Brawl } from '../features/desk-brawl/lib/session'
import { digest as brawlDigest } from '../features/desk-brawl/lib/game'
import { Session as Eraser } from '../features/eraser-flick/lib/session'
import { digest } from '../features/eraser-flick/lib/game'
import { CornerSession } from '../features/maze/lib/corner/session'
import type { Dir } from '../features/maze/lib/types'
import type { Msg } from '../shared/online/link'
import { meter, say, type Db } from '../shared/online/room'

// 两台设备之间的假连接，晚几帧送到
function wires(delay = 6) {
  const box: { due: number; m: Msg }[][] = [[], []]
  const s = { now: 0, state: 'on' }
  const wire = (seat: 0 | 1) => {
    const put = (m: Msg) => void box[1 - seat].push({ due: s.now + delay, m: JSON.parse(JSON.stringify(m)) })
    return {
      seat,
      get state() {
        return s.state
      },
      ping: 200,
      mateHere: true,
      direct: false,
      send: put,
      sendFast: put,
      fast: put,
      take: () => {
        const out: Msg[] = []
        while (box[seat].length && box[seat][0].due <= s.now) out.push(box[seat].shift()!.m)
        return out
      },
    }
  }
  const meet = () => box.forEach((b) => b.push({ due: s.now, m: { k: '@mate', fresh: true } }))
  return { s, box, wire, meet }
}

test('课桌乱斗：两个人都换过游戏再回来，重新开一盘，不会一直等', () => {
  for (const order of ['meet-first', 'start-first'] as const) {
    const w = wires()
    const both = [new Brawl(w.wire(0), () => 5000), new Brawl(w.wire(1), () => 5000)]
    if (order === 'meet-first') w.meet()
    both.forEach((x) => x.startOnline(false)) // 大厅记得开始过，两边都以为对方有整局
    if (order === 'start-first') w.meet()
    for (let i = 0; i < 400; i++) {
      w.s.now++
      both.forEach((x) => x.update(1 / 60, 0, 0))
    }
    assert.ok(both.every((x) => !x.paused && x.game.tick > 200), order)
    assert.equal(both[0].net.match, both[1].net.match)
    const [a, b] = both.map((x) => (x.net as unknown as { base: Parameters<typeof brawlDigest>[0] }).base)
    if (a.tick === b.tick) assert.equal(brawlDigest(a), brawlDigest(b))
  }
})

test('课桌乱斗：一边晚一点才进到游戏里，也接得上', () => {
  const w = wires()
  const both = [new Brawl(w.wire(0), () => 5000), new Brawl(w.wire(1), () => 5000)]
  w.meet()
  for (const late of [0, 1]) both[1 - late].startOnline(false)
  for (let i = 0; i < 300; i++) {
    w.s.now++
    both.forEach((x) => x.update(1 / 60, 0, 0))
  }
  assert.ok(both.every((x) => !x.paused))
})

test('课桌乱斗：在结束画面刷新，这一盘不再记一次输赢', () => {
  const w = wires()
  const both = [new Brawl(w.wire(0), () => 5000), new Brawl(w.wire(1), () => 5000)]
  const run = (n: number) => {
    for (let i = 0; i < n; i++) {
      w.s.now++
      both.forEach((x) => x.update(1 / 60, 0, 0))
    }
  }
  both.forEach((x) => x.startOnline(true))
  run(120)
  assert.ok(both.every((x) => x.counts))
  const over = JSON.parse(JSON.stringify(both[0].game))
  over.phase = 'over'
  for (const x of both) (x.net as unknown as { load(g: unknown, match: number): void }).load(over, x.net.match + 1)
  both[1] = new Brawl(w.wire(1), () => 5000)
  both[1].startOnline(false)
  w.meet()
  run(60)
  assert.equal(both[1].game.phase, 'over')
  assert.equal(both[1].paused, false)
  assert.equal(both[1].counts, false)
})

const quiet = { event() {}, acted() {}, changed() {}, before() {} }

test('弹橡皮：两个人都离开再回来，之后谁再刷新都对得上', () => {
  for (const again of [0, 1] as const) {
    const w = wires()
    const make = (seat: 0 | 1) => new Eraser(w.wire(seat), quiet, () => 9000 + w.s.now)
    const both = [make(0), make(1)]
    const run = (n: number) => {
      for (let i = 0; i < n; i++) {
        w.s.now++
        both.forEach((x) => x.update(1 / 60))
      }
    }
    both.forEach((x) => x.startOnline(false))
    assert.ok(both.every((x) => x.paused)) // 还没有整局，先不让弹
    w.meet()
    run(40)
    assert.ok(both[0].match > 0)
    assert.equal(both[0].match, both[1].match)
    const flick = () => {
      const who = both[0].mine ? both[0] : both[1]
      const id = who.game.world.bodies.find((b) => b.side === who.me && !b.out)!.id
      assert.ok(who.do({ t: 'flick', id, dx: who.me ? -120 : 120, dy: 0, hop: false }))
      run(260)
      assert.equal(digest(both[0].game), digest(both[1].game))
    }
    flick()
    both[again] = make(again)
    both[again].startOnline(false)
    w.meet()
    run(40)
    assert.equal(both[0].game.n, both[1].game.n)
    flick()
    assert.ok(both.every((x) => x.counts))
  }
})

test('弹橡皮：在结束画面刷新，这一盘不再记一次输赢', () => {
  const w = wires()
  const both = [new Eraser(w.wire(0), quiet, () => 9000), new Eraser(w.wire(1), quiet, () => 9000)]
  both.forEach((x) => x.startOnline(true))
  const run = (n: number) => {
    for (let i = 0; i < n; i++) {
      w.s.now++
      both.forEach((x) => x.update(1 / 60))
    }
  }
  run(20)
  assert.ok(both[1].counts)
  both[0].game = { ...both[0].game, phase: 'over', loser: 1 } as typeof both[0]['game']
  both[1] = new Eraser(w.wire(1), quiet, () => 9000)
  both[1].startOnline(false)
  w.meet()
  run(20)
  assert.equal(both[1].game.phase, 'over')
  assert.equal(both[1].counts, false)
})

test('拐角有人：搭档刷新以后马上接着动，不会定在原地', () => {
  const w = wires(3)
  const link = (seat: 0 | 1) => w.wire(seat) as unknown as ConstructorParameters<typeof CornerSession>[1]
  const spec = { kind: 'random', diff: 'std', seed: 4 } as const
  const s = [new CornerSession(spec, link(0)), new CornerSession(spec, link(1), { announce: false })]
  const run = (seconds: number) => {
    for (let i = 0; i < seconds * 60; i++) {
      w.s.now++
      s.forEach((x) => {
        for (const m of x.link.take()) x.receive(m)
        x.frame(1 / 60, [([0, 1, 2, 3] as Dir[])[Math.floor(w.s.now / 40) % 4]], false, false)
      })
    }
  }
  run(5)
  assert.equal(s[0].phase, 'run')
  // 座位 1 发过很多条位置以后刷新
  s[0].receive({ k: 'pos', e: s[0].epoch, r: s[0].round, s: -1, n: 5000, p: [s[1].me.at, s[1].me.to, s[1].me.t, s[1].me.dir], run: false, go: false })
  s[1] = new CornerSession({ ...spec, seed: 9 }, link(1), { epoch: 0, announce: false })
  s[0].sendAll()
  run(0.5)
  assert.equal(s[1].round, s[0].round)
  const heard = (s[0] as unknown as { seen: number }).seen
  assert.ok(heard > 0 && heard < 5000, `听进去的是新一页的位置（${heard}）`)
})

test('中转：平时发一批只用一条命令，报到时才续期', async () => {
  const calls: string[] = []
  const db: Db = { call: async (a) => (calls.push(a[0]), 1) }
  for (let i = 0; i < 100; i++) await say(db, 'room', 0, '[1]', false)
  assert.deepEqual([...new Set(calls)], ['XADD'])
  assert.equal(calls.length, 100)
  calls.length = 0
  await say(db, 'room', 0, null)
  assert.deepEqual(calls, ['SET', 'EXPIRE', 'EXPIRE'])
})

test('中转：每个月有上限，到了就说一声，下个月重新算', async () => {
  const used = new Map<string, number>()
  const db: Db = {
    async call([name, key, n]) {
      if (name !== 'INCRBY') return 1
      used.set(key, (used.get(key) ?? 0) + Number(n))
      return used.get(key)
    },
  }
  const dec = Date.UTC(2026, 11, 26)
  assert.equal(await meter(db, 10, 100, dec), false)
  assert.equal(await meter(db, 40, 100, dec), true)
  assert.equal(await meter(db, 1, 100, Date.UTC(2027, 0, 1)), false)
})
