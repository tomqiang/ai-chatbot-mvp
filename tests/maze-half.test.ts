import test from 'node:test'
import assert from 'node:assert/strict'
import { dirOf, makeLevel, open, walk, type HalfLevel } from '../features/maze/lib/half/level'
import { KINDS, LEVELS } from '../features/maze/lib/half/levels'
import { allCoins, newHalf, owns, press, stars, step } from '../features/maze/lib/half/rules'
import { HalfSession, levelOf } from '../features/maze/lib/half/session'
import type { Link, Msg } from '../features/maze/lib/link'
import { rng, type Dir, type Pair } from '../features/maze/lib/types'

// 机器人：看准下一步该往哪走，过 lag 小步才按下去。
function run(l: HalfLevel, lag: number, coins: boolean) {
  const s = newHalf(l)
  const held: Pair<Dir | -1> = [-1, -1]
  let late = 0
  const set = (who: 0 | 1, dir: Dir | -1) => {
    if (held[who] !== dir) press(s, { tick: s.tick, who, dir: (held[who] = dir) })
  }
  const near = (c: number) => l.route.reduce((a, b, i) => (walk(l, b, c).length < walk(l, l.route[a], c).length ? i : a), 0)
  const order = coins ? [...l.coins].sort((a, b) => near(a) - near(b)) : []
  while (!s.won && s.tick < 60 * 120 && s.falls < 8) {
    if (!s.down && !s.hold) {
      const goal = order.find((c) => !(s.coins & (1 << l.coins.indexOf(c)))) ?? l.exit
      const way = walk(l, s.to, goal)
      if (way.length > 1) {
        const d = dirOf(l, way[0], way[1])
        const who = owns(s, 0, d) ? 0 : 1
        if (held[who] === d && held[1 - who] === -1) late = 0
        else if (late++ >= lag) {
          set(who, d)
          set((1 - who) as 0 | 1, -1)
          late = 0
        }
      }
    }
    step(l, s)
  }
  return s
}

test('每一关：配合得好能一次不摔拿三颗星，慢半拍也走得完', () => {
  LEVELS.forEach((shape, i) => {
    const l = levelOf({ kind: 'level', i })
    assert.equal(l.coins.length, shape.coins, shape.name)
    assert.equal(l.swaps.length, shape.swaps, shape.name)
    const best = run(l, 0, true)
    assert.equal(stars(l, best), 3, shape.name)
    assert.ok(allCoins(l, best))
    assert.ok(run(l, 14, false).won, shape.name)
  })
})

test('随机图都有路，旗子按顺序排在路上，不和别的东西重叠', () => {
  for (const shape of Object.values(KINDS)) {
    for (let k = 1; k < 60; k++) {
      const l = makeLevel(k * 104729, shape, '')
      assert.ok(run(l, 0, false).won)
      const at = l.flags.map((f) => l.route.indexOf(f))
      assert.deepEqual(at, [...at].sort((a, b) => a - b))
      const all = [l.start, l.exit, ...l.flags, ...l.swaps, ...l.coins]
      assert.equal(new Set(all).size, all.length)
    }
  }
})

test('一个人推不动另一个人管的方向；踩到交换格以后对调', () => {
  const l = levelOf({ kind: 'level', i: 3 })
  const s = newHalf(l)
  const d = ([0, 1, 2, 3] as Dir[]).find((k) => open(l, s.at, k) !== null)!
  const wrong = (d % 2 === 1 ? 1 : 0) as 0 | 1
  press(s, { tick: 0, who: wrong, dir: d })
  for (let i = 0; i < 60; i++) step(l, s)
  assert.equal(s.at, l.start)
  press(s, { tick: 60, who: (1 - wrong) as 0 | 1, dir: d })
  for (let i = 0; i < 20; i++) step(l, s)
  assert.notEqual(s.at, l.start)
  assert.equal(owns(s, 0, 1), true)
  assert.equal(owns({ ...s, swapped: true }, 0, 1), false)
})

test('松手以后很快就不算了，早一点按住能在路口拐弯', () => {
  const l = levelOf({ kind: 'level', i: 0 })
  const s = newHalf(l)
  press(s, { tick: 0, who: 0, dir: 1 })
  press(s, { tick: 0, who: 0, dir: -1 })
  assert.equal(s.want[0].until, 24)
})

// 两台设备：钟不一样，消息有快有慢。
function wires(delay: () => number, skew: number) {
  const clock = { t: 0 }
  const boxes: { at: number; m: Msg; fast: boolean }[][] = [[], []]
  const here = { on: true }
  const link = (seat: 0 | 1): Link => {
    const put = (m: Msg, fast: boolean) => {
      const box = boxes[1 - seat]
      const last = fast ? 0 : Math.max(0, ...box.filter((x) => !x.fast).map((x) => x.at))
      box.push({ at: Math.max(clock.t + delay(), last), m: JSON.parse(JSON.stringify(m)), fast })
    }
    return {
      seat,
      ping: 0,
      get mateHere() {
        return here.on
      },
      send: (m) => put(m, false),
      fast: (m) => put(m, true),
      take() {
        const now = boxes[seat].filter((x) => x.at <= clock.t)
        boxes[seat] = boxes[seat].filter((x) => x.at > clock.t)
        return now.map((x) => x.m)
      },
    }
  }
  return { clock, here, boxes, a: link(0), b: link(1), nowA: () => clock.t, nowB: () => clock.t * 1 + skew }
}

const pump = (s: HalfSession, keys: Pair<Dir | -1>) => {
  for (const m of s.link!.take()) s.receive(m)
  s.frame(0.016, keys, true)
}
const same = (a: HalfSession, b: HalfSession, why: string) => {
  const cut = (s: HalfSession) => ({ ...s.state, tick: 0 })
  assert.deepEqual(cut(a), cut(b), why)
}

test('两台设备乱按一通：钟差几秒、延迟忽高忽低，停下来以后还是同一局', () => {
  for (let seed = 1; seed <= 10; seed++) {
    const r = rng(seed)
    const w = wires(() => 20 + r() * 260, (r() - 0.5) * 9000)
    const spec = { kind: 'level', i: seed % LEVELS.length } as const
    const a = new HalfSession(spec, w.a, { now: w.nowA })
    let b = new HalfSession(spec, w.b, { now: w.nowB, announce: false })
    const hold: Pair<Dir | -1> = [-1, -1]
    for (let f = 0; f < 1500; f++) {
      w.clock.t += 16
      for (const who of [0, 1]) if (r() < 0.05) hold[who] = r() < 0.3 ? -1 : (((r() * 4) | 0) as Dir)
      pump(a, [hold[0], -1])
      pump(b, [-1, hold[1]])
      if (f === 700) {
        // b 刷新：什么都不记得，a 把整局发过去
        w.here.on = false
        pump(a, [-1, -1])
        w.boxes[1].length = 0
        w.here.on = true
        b = new HalfSession({ kind: 'level', i: 0 }, w.b, { now: w.nowB, epoch: 0, announce: false })
        a.sendAll()
        hold[1] = -1
      }
    }
    for (let f = 0; f < 60; f++) {
      w.clock.t += 16
      pump(a, [-1, -1])
      pump(b, [-1, -1])
    }
    // 两边都跑到同一小步再比
    assert.ok(Math.abs(a.state.tick - b.state.tick) < 12, `钟对得不准：${a.state.tick} ${b.state.tick}`)
    for (let f = 0; f < 40 && a.state.tick !== b.state.tick; f++) {
      w.clock.t += 4
      pump(a.state.tick < b.state.tick ? a : b, [-1, -1])
    }
    assert.ok(a.state.tick > 600, '跑起来了')
    if (a.state.tick === b.state.tick) same(a, b, `种子 ${seed}`)
    else assert.fail('没对齐')
  }
})
