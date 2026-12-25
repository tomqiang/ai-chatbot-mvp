import test from 'node:test'
import assert from 'node:assert/strict'
import { LANES, faces, freeCells, granted, mazeAnswers, packAnswers, rng, ruleFor, setupOf, travel, walk } from '../features/toyshop/lib/setup'
import { faceNow, hint, locksOpen, newState, open, step, validState, type Action, type Item, type State, type Who } from '../features/toyshop/lib/rules'
import { Session, type Msg, type Wire } from '../features/toyshop/lib/session'

const SEEDS = Array.from({ length: 120 }, (_, i) => i * 104729 + 1)

test('每道题的答案都只有一个，而且只看自己那一半解不开', () => {
  for (const seed of SEEDS) {
    const s = setupOf(seed)
    // 收银机：四个价钱互不相同
    assert.equal(new Set(s.till.price).size, 4)
    // 八音盒：每一列正好一只黄鸭子
    for (let c = 0; c < 6; c++) assert.deepEqual([0, 1, 2].filter((r) => s.shelf[r][c] === 'duck'), [s.tune[c]])
    assert.equal(s.shelf.flat().filter((t) => t === 'mduck').length, 3)
    // 装箱：六条心愿合起来一种住法，各看各的都至少五种
    const all = [...s.wishes[0], ...s.wishes[1]]
    assert.deepEqual(packAnswers(all), [s.home])
    assert.ok(all.every((w) => granted(w, s.home)))
    for (const half of s.wishes) assert.ok(packAnswers(half).length >= 5)
    // 搬家单走得通，不出地图，也不会走回头
    const path = travel(s.trip.start, s.trip.legs)!
    assert.equal(path.at(-1), s.trip.goal)
    assert.equal(new Set(path).size, path.length)
    // 机器人：每一轮对上的都是不同的规矩，最后一条「其他」兜底
    for (let salt = 0; salt < 4; salt++) {
      const three = faces(s.manual, seed, salt)
      assert.equal(new Set(three.map((f) => ruleFor(s.manual, f))).size, 3)
    }
  }
})

test('发条鸭：空屋子和只摆一件都走不通，一开始至少要挪两件', () => {
  for (const [start, dir, a, b] of LANES) {
    const lane = { start, dir, goals: [a, b] }
    assert.equal(walk(lane, []).found, false)
    for (const i of freeCells(lane)) assert.equal(walk(lane, [i]).found, false)
    const n = mazeAnswers(lane).length
    assert.ok(n >= 20 && n <= 80, `${lane.start} 有 ${n} 种`)
  }
  for (const seed of SEEDS) {
    const { maze } = setupOf(seed)
    assert.ok(mazeAnswers(maze).every((g) => g.filter((i) => maze.furn.includes(i)).length <= 1))
  }
})

// 只按规矩里给的信息，下一步该谁做什么。
function next(s: State): [Who, Action] {
  const p = setupOf(s.seed)
  const inHand = (w: Who, i: Item) => s.items[w].includes(i)
  const send = (from: Who, item: Item): [Who, Action] => [from, s.train.at === from ? { t: 'send', item } : { t: 'call' }]
  if (!s.till) return [0, { t: 'till', v: String(p.till.price[p.till.who]) }]
  if (!s.train.on) return [0, { t: 'wind' }]
  if (!s.crank) return inHand(1, 'crank') ? [1, { t: 'crank' }] : send(0, 'crank')
  if (!s.tune.ok) {
    const c = p.tune.findIndex((r, i) => s.pins[i] !== r)
    return [1, c >= 0 ? { t: 'pin', c, r: p.tune[c] } : { t: 'play' }]
  }
  if (!s.drawer) return [1, { t: 'drawer', v: p.rings }]
  if (!s.battery) {
    if (inHand(0, 'duckkey')) return send(0, 'duckkey')
    if (walk(p.maze, s.furn).found) return [1, { t: 'duck' }]
    const goal = mazeAnswers(p.maze)[0]
    const to = goal.find((g) => !s.furn.includes(g))!
    return [0, { t: 'furn', i: s.furn.findIndex((f) => !goal.includes(f)), to }]
  }
  if (!s.bot.on) return inHand(0, 'battery') ? [0, { t: 'bot' }] : send(1, 'battery')
  if (!s.bot.ok) return [0, { t: 'press', m: p.manual[ruleFor(p.manual, faceNow(s))].move }]
  if (!s.packed) {
    const toy = p.home.findIndex((slot, t) => s.pack[slot] !== t)
    return [1, { t: 'pack', toy, slot: p.home[toy] }]
  }
  if (!s.found) return [0, { t: 'map', at: p.trip.goal }]
  return [s.push[0] ? 1 : 0, { t: 'push', on: true }]
}

function finish(s: State): State {
  for (let i = 0; i < 80 && !s.out; i++) {
    const [who, a] = next(s)
    const after = step(s, who, a, 1000 + i)
    assert.notEqual(after, s, `卡住了：${who} ${JSON.stringify(a)}`)
    s = after
  }
  return s
}

test('从头能玩到推门出去', () => {
  for (const seed of SEEDS) {
    const s = finish(newState(seed, 0))
    assert.ok(s.out && s.ended > 0)
    assert.ok(validState(JSON.parse(JSON.stringify(s))))
  }
})

function anything(r: () => number, s: State): [Who, Action] {
  const n = (k: number) => Math.floor(r() * k)
  const p = setupOf(s.seed)
  if (r() < 0.12) return next(s)
  const who = n(2) as Who
  const list: Action[] = [
    { t: 'till', v: String(100 + n(900)) }, { t: 'wind' }, { t: 'send', item: s.items[who][n(3)] ?? null }, { t: 'call' }, { t: 'drawer', v: [n(5), n(5), n(5), n(5), n(5)] }, { t: 'crank' },
    { t: 'pin', c: n(6), r: n(3) }, { t: 'play' }, { t: 'furn', i: n(3), to: n(20) }, { t: 'duck' }, { t: 'bot' }, { t: 'press', m: n(4) }, { t: 'pack', toy: n(5), slot: n(6) - 1 },
    { t: 'map', at: n(25) }, { t: 'push', on: r() < 0.5 }, { t: 'hint', id: open(s, who)[0] ?? 'till' }, { t: 'drawer', v: p.rings },
  ]
  return [who, list[n(list.length)]]
}

test('乱点一气也走不进死路：随便停在哪一步，都还能通关', () => {
  for (let k = 0; k < 60; k++) {
    const r = rng(k + 1)
    let s = newState(k * 31 + 7, 0)
    for (let i = 0; i < 260 && !s.out; i++) {
      const [who, a] = anything(r, s)
      s = step(s, who, a, i)
      const all = [...s.items[0], ...s.items[1]]
      assert.equal(new Set(all).size, all.length) // 东西不会变多
      if (i % 20 === 0) assert.ok(finish(s).out)
    }
  }
})

test('没轮到的、不归自己管的动作都不算', () => {
  const s = newState(5, 0)
  const p = setupOf(5)
  const no: [Who, Action][] = [
    [1, { t: 'till', v: String(p.till.price[p.till.who]) }], [0, { t: 'drawer', v: p.rings }], [0, { t: 'wind' }], [0, { t: 'send', item: null }], [1, { t: 'play' }], [1, { t: 'duck' }],
    [1, { t: 'furn', i: 0, to: 9 }], [0, { t: 'furn', i: 0, to: p.maze.start }], [0, { t: 'furn', i: 0, to: p.maze.goals[1] }], [0, { t: 'press', m: 0 }], [0, { t: 'map', at: p.trip.goal }], [0, { t: 'push', on: true }],
    [0, { t: 'nope' } as unknown as Action], [1, { t: 'pin', c: 99, r: 0 }], [1, { t: 'pack', toy: 9, slot: 0 }], [0, { t: 'hint', id: 'map' }],
  ]
  for (const [who, a] of no) assert.equal(step(s, who, a, 1), s, JSON.stringify(a))
})

test('提示：眼下能做的每道题，两边都有三级，第三级照着做就行', () => {
  for (const seed of SEEDS.slice(0, 30)) {
    let s = newState(seed, 0)
    for (let i = 0; i < 80 && !s.out; i++) {
      for (const who of [0, 1] as const) for (const id of open(s, who)) for (const level of [1, 2, 3] as const) assert.ok(hint(s, who, id, level).length > 5)
      assert.ok(open(s, 0).length > 0)
      s = step(s, ...next(s), i)
    }
    assert.ok(locksOpen(s))
  }
})

// 一对假的连接：消息晚一会儿才到，顺序不变。
function pair(r: () => number) {
  const boxes: { at: number; m: Msg }[][] = [[], []]
  const clock = { t: 0 }
  const wire = (seat: 0 | 1): Wire => ({
    seat,
    mateHere: true,
    send(m) {
      const box = boxes[1 - seat]
      box.push({ at: Math.max(clock.t + 1 + Math.floor(r() * 6), box.at(-1)?.at ?? 0), m: JSON.parse(JSON.stringify(m)) })
    },
  })
  const deliver = (to: 0 | 1, s: Session) => {
    while (boxes[to].length && boxes[to][0].at <= clock.t) s.receive(boxes[to].shift()!.m)
  }
  return { clock, wire, deliver, boxes }
}

test('两台设备同时乱点，停下来以后一模一样，还能一起通关', () => {
  for (let k = 0; k < 25; k++) {
    const r = rng(k + 50)
    const net = pair(r)
    const swap = (k % 2) as Who // 主机也可以演修理间
    const a = new Session({ who: swap, wire: net.wire(0), seed: k + 9, now: () => net.clock.t })
    let b = new Session({ who: (1 - swap) as Who, wire: net.wire(1), ready: false, now: () => net.clock.t })
    b.greet()
    const settle = () => {
      for (let i = 0; i < 30; i++) {
        net.clock.t++
        net.deliver(0, a)
        net.deliver(1, b)
      }
    }
    settle()
    for (let i = 0; i < 400; i++) {
      net.clock.t++
      net.deliver(0, a)
      net.deliver(1, b)
      for (const s of [a, b]) {
        if (r() < 0.3) {
          const [who, act] = anything(r, s.state)
          if (who === s.who) s.act(act)
        }
      }
      if (i === 200) {
        // 搭档刷新了页面：什么都不记得，从主机那里拿回来
        settle()
        b = new Session({ who: b.who, wire: net.wire(1), ready: false, now: () => net.clock.t })
        a.receive({ k: '@mate', fresh: true })
        b.greet()
      }
    }
    settle()
    assert.deepEqual(a.state, b.state)
    for (let i = 0; i < 90 && !a.state.out; i++) {
      const [who, act] = next(a.state)
      assert.ok((a.who === who ? a : b).act(act))
      settle()
    }
    assert.ok(a.state.out && b.state.out)
  }
})

test('主机换了浏览器：从搭档那里把这一局拿回来', () => {
  const net = pair(() => 0)
  const old = new Session({ who: 0, wire: net.wire(0), seed: 77 })
  const b = new Session({ who: 1, wire: net.wire(1), ready: false })
  b.greet()
  const run = (a: Session) => {
    for (let i = 0; i < 12; i++) {
      net.clock.t++
      net.deliver(0, a)
      net.deliver(1, b)
    }
  }
  run(old)
  const p = setupOf(77)
  old.act({ t: 'till', v: String(p.till.price[p.till.who]) })
  b.act({ t: 'drawer', v: p.rings })
  run(old)
  const fresh = new Session({ who: 0, wire: net.wire(0), ready: false })
  assert.equal(fresh.act({ t: 'wind' }), false) // 还没拿回来，不能动
  fresh.greet()
  b.receive({ k: '@mate', fresh: true })
  run(fresh)
  assert.ok(fresh.ready && fresh.state.till && fresh.state.drawer)
  b.act({ t: 'pin', c: 0, r: 0 })
  run(fresh)
  assert.deepEqual(fresh.state, b.state)
})
