import test from 'node:test'
import assert from 'node:assert/strict'
import { free, GEM_COUNT, makeHouse, spread } from '../features/maze/lib/corner/map'
import { BEAM, clear, newMover, move, SMOKE, spotted, SPEED, where } from '../features/maze/lib/corner/rules'
import { CornerSession } from '../features/maze/lib/corner/session'
import type { Link, Msg } from '../features/maze/lib/link'
import { rng, type Dir } from '../features/maze/lib/types'

test('每栋房子都走得通、没有死路，宝石离门口有点距离', () => {
  for (let seed = 0; seed < 120; seed++) {
    const m = makeHouse(seed)
    const d = spread(m, m.doors[0])
    m.wall.forEach((w, i) => {
      if (w) return
      assert.ok(d[i] >= 0, `种子 ${seed}`)
      const ways = ([0, 1, 2, 3] as Dir[]).filter((k) => free(m, i, k) !== null).length
      assert.ok(ways >= 2 || m.doors.includes(i), `种子 ${seed} 有死路`)
    })
    assert.equal(new Set(m.gems).size, GEM_COUNT)
    for (const g of m.gems) for (const door of m.doors) assert.ok(spread(m, door)[g] >= 3)
    assert.ok(d[m.post] >= 8, '守卫别一开局就站在门口')
  }
})

test('手电照得到面前，照不到背后、墙后和烟雾后面；贴身总看得见', () => {
  const m = makeHouse(1)
  m.wall.fill(false)
  const at = (x: number, y: number) => y * m.w + x
  const g = newMover(at(5, 5), 1)
  assert.equal(spotted(m, g, newMover(at(10, 5), 1), null), true)
  assert.equal(spotted(m, g, newMover(at(2, 5), 1), null), false)
  assert.equal(spotted(m, g, newMover(at(13, 5), 1), null), false)
  assert.equal(spotted(m, g, newMover(at(10, 5), 1), { x: 8, y: 5.5, left: 3 }), false)
  assert.equal(spotted(m, g, newMover(at(4, 5), 1), { x: 5, y: 5, left: 3 }), true)
  g.running = true
  assert.equal(spotted(m, g, newMover(at(11, 5), 1), null), false)
  g.running = false
  m.wall[at(7, 5)] = true
  assert.equal(clear(m, 5.5, 5.5, 10.5, 5.5), false)
  assert.equal(spotted(m, g, newMover(at(10, 5), 1), null), false)
  assert.ok(BEAM.run < BEAM.walk && SMOKE.r > 1)
})

test('走路不穿墙；守卫跑得比小偷快一点', () => {
  const r = rng(4)
  const m = makeHouse(3)
  const p = newMover(m.doors[0], 1)
  for (let i = 0; i < 4000; i++) {
    move(m, p, [Math.floor(r() * 4) as Dir, Math.floor(r() * 4) as Dir], r() < 0.5, SPEED.thief, 0.03)
    assert.equal(m.wall[p.at] || m.wall[p.to], false)
    const [x, y] = where(m, p)
    assert.equal(m.wall[Math.floor(y) * m.w + Math.floor(x)], false)
  }
  assert.ok(SPEED.guard.run > SPEED.thief.run && SPEED.thief.run > SPEED.guard.walk)
})

// 两台设备打完一整场：消息有快有慢，打到一半还刷新一次
function match(seed: number, delay: number, reload: boolean) {
  const clock = { t: 0 }
  const boxes: { at: number; m: Msg; fast: boolean }[][] = [[], []]
  const r = rng(seed)
  const link = (seat: 0 | 1): Link => {
    const put = (m: Msg, fast: boolean) => {
      const last = fast ? 0 : Math.max(0, ...boxes[1 - seat].filter((x) => !x.fast).map((x) => x.at))
      boxes[1 - seat].push({ at: Math.max(clock.t + delay * (0.5 + r()), last), m: JSON.parse(JSON.stringify(m)), fast })
    }
    return {
      seat,
      ping: 0,
      mateHere: true,
      send: (m) => put(m, false),
      fast: (m) => put(m, true),
      take() {
        const now = boxes[seat].filter((x) => x.at <= clock.t)
        boxes[seat] = boxes[seat].filter((x) => x.at > clock.t)
        return now.map((x) => x.m)
      },
    }
  }
  const spec = { kind: 'random', diff: 'std', seed } as const
  const s = [new CornerSession(spec, link(0)), new CornerSession({ ...spec, seed: seed + 1 }, link(1), { announce: false })]
  const way = (x: CornerSession, goal: number): Dir[] => {
    const d = spread(x.house, goal)
    return ([0, 1, 2, 3] as Dir[]).filter((k) => {
      const n = free(x.house, x.me.to, k)
      return n !== null && d[n] < d[x.me.to]
    })
  }
  const ends: string[] = []
  let reloaded = false
  for (let f = 0; f < 60 * 420 && !(s[0].over && s[1].over); f++) {
    clock.t += 1 / 60
    s.forEach((x, k) => {
      for (const m of x.link.take()) x.receive(m)
      let dirs: Dir[] = []
      if (x.role === 'thief') {
        const rest = x.house.gems.filter((_, i) => !(x.gems & (1 << i)))
        const goal = x.bag >= 1 + ((seed + x.round) % 3) || !rest.length ? x.house.doors[1] : rest[0]
        dirs = rest.includes(x.me.to) && x.bag < 1 + ((seed + x.round) % 3) ? [] : way(x, goal)
      } else dirs = x.lit ? way(x, x.thief.to) : way(x, x.house.gems[Math.floor(x.left / 9) % GEM_COUNT])
      if (x.phase === 'end' && x.clock > 1.5 && k === 1 && !x.last) x.next()
      x.frame(1 / 60, dirs, x.lit || x.left < 30, x.lit && x.role === 'thief')
    })
    if (s[0].phase === 'end' && s[1].phase === 'end' && s[0].round === s[1].round && !ends[s[0].round]) {
      assert.equal(s[0].how, s[1].how)
      assert.equal(s[0].won, s[1].won)
      assert.deepEqual(s[0].score, s[1].score)
      ends[s[0].round] = s[0].how!
    }
    if (reload && !reloaded && s[0].round === 1 && s[0].phase === 'run' && s[0].left < 74) {
      reloaded = true
      boxes[1] = []
      s[1] = new CornerSession({ ...spec, seed: 5 }, link(1), { epoch: 0, announce: false })
      s[0].sendAll()
    }
  }
  assert.ok(s[0].over && s[1].over, `种子 ${seed} 没打完：${s.map((x) => `${x.round}${x.phase}`)}`)
  assert.deepEqual(s[0].score, s[1].score)
  assert.equal(ends.filter(Boolean).length, 4)
  assert.notEqual(s[0].role, s[1].role)
  return ends
}

test('两台设备打完整场：延迟高也好、中途刷新也好，每一局的结果两边都一样', () => {
  const all: string[] = []
  for (let seed = 1; seed <= 8; seed++) all.push(...match(seed, seed % 2 ? 0.03 : 0.25, seed % 3 === 0))
  assert.ok(all.includes('caught') && all.includes('out'), all.join())
})
