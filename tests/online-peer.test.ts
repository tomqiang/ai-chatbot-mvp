import test from 'node:test'
import assert from 'node:assert/strict'
import { Peer, type Env, type Msg } from '../shared/online/peer'

// 两个 Peer 接在一条会丢、会乱、会重的线上，时间自己拨。
function pair(o: { drop?: number; shuffle?: boolean; seed?: number; games?: [string, string] } = {}) {
  let now = 1000
  let r = o.seed ?? 1
  const rand = () => (r = (r * 16807) % 2147483647) / 2147483647
  const wire: { to: 0 | 1; at: number; env: string }[] = []
  const got: Msg[][] = [[], []]
  const mates: boolean[][] = [[], []]
  const byes: boolean[][] = [[], []]
  const peers: Peer[] = []
  const make = (i: 0 | 1, client = 'client' + i) =>
    new Peer(client, o.games?.[i] ?? 'g', {
      transmit(env: Env) {
        const lossy = env.t === 'm' || env.t === 'a' || env.t === 'f'
        if (lossy && rand() < (o.drop ?? 0)) return
        const n = lossy && rand() < 0.1 ? 2 : 1
        for (let k = 0; k < n; k++) wire.push({ to: (1 - i) as 0 | 1, at: now + 20 + (o.shuffle && lossy ? rand() * 200 : 0), env: JSON.stringify(env) })
      },
      deliver: (m) => got[i].push(m),
      mate: (fresh) => mates[i].push(fresh),
      bye: (f) => byes[i].push(f),
      rtc() {},
      pong() {},
    }, () => now)
  peers.push(make(0), make(1))
  const run = (ms: number, each?: () => void) => {
    for (const end = now + ms; now < end; now += 10) {
      for (const w of wire.filter((x) => x.at <= now)) {
        wire.splice(wire.indexOf(w), 1)
        peers[w.to].receive(JSON.parse(w.env), 100)
      }
      if (now % 100 === 0) for (const p of peers) {
        p.tick()
        if (p.linked) p.resend(500)
      }
      each?.()
    }
  }
  return { peers, got, mates, byes, run, make, wire }
}

test('一边打招呼，两边就认得；消息按顺序到', () => {
  const t = pair()
  t.peers[1].hello()
  t.run(200)
  assert.deepEqual([t.peers[0].together, t.peers[1].together], [true, true])
  assert.deepEqual(t.mates, [[true], [true]])
  for (let i = 0; i < 50; i++) t.peers[0].send({ k: 'x', i })
  t.peers[1].send({ k: 'y' })
  t.run(1000)
  assert.deepEqual(t.got[1].map((m) => m.i), [...Array(50).keys()])
  assert.equal(t.got[0].length, 1)
})

test('丢三成、乱序、重复，照样一条不漏、不重、不乱', () => {
  for (let seed = 1; seed <= 8; seed++) {
    const t = pair({ drop: 0.3, shuffle: true, seed })
    t.peers[0].hello()
    t.run(300)
    let i = 0
    t.run(3000, () => {
      if (i < 200) {
        t.peers[0].send({ k: 'x', i })
        t.peers[1].send({ k: 'x', i })
        i++
      }
    })
    t.run(15000)
    for (const who of [0, 1]) assert.deepEqual(t.got[who].map((m) => m.i), [...Array(200).keys()])
  }
})

test('快消息只留最新的，不会倒退', () => {
  const t = pair({ shuffle: true, seed: 5 })
  t.peers[0].hello()
  t.run(300)
  let i = 0
  t.run(2000, () => t.peers[0].sendFast({ k: 's', i: i++ }))
  t.run(500)
  const seen = t.got[1].map((m) => m.i as number)
  assert.ok(seen.length > 20)
  for (let k = 1; k < seen.length; k++) assert.ok(seen[k] > seen[k - 1])
})

test('对方刷新页面：告诉游戏来了新的一页，旧消息不会混进来', () => {
  const t = pair()
  t.peers[1].hello()
  t.run(200)
  t.peers[0].send({ k: 'old' })
  t.peers[1] = t.make(1)
  t.peers[1].hello()
  t.run(300)
  assert.deepEqual(t.mates[0], [true, true])
  assert.deepEqual(t.mates[1], [true, true])
  assert.equal(t.got[1].length, 0)
  t.peers[0].send({ k: 'new' })
  t.peers[1].send({ k: 'back' })
  t.run(300)
  assert.deepEqual(t.got[1].map((m) => m.k), ['new'])
  assert.deepEqual(t.got[0].map((m) => m.k), ['back'])
})

test('断一会儿再接上：不算新的一页，断的时候发的也补上', () => {
  const t = pair()
  t.peers[1].hello()
  t.run(200)
  t.peers[0].lapse()
  t.peers[0].send({ k: 'while-away' })
  t.wire.length = 0
  t.run(100)
  t.peers[0].hello()
  t.peers[0].ping()
  t.run(1500)
  assert.deepEqual(t.mates[0], [true, false])
  assert.deepEqual(t.got[1].map((m) => m.k), ['while-away'])
})

test('开着不同的游戏：认得对方，但不传游戏消息', () => {
  const t = pair({ games: ['a', 'b'] })
  t.peers[1].hello()
  t.run(200)
  assert.equal(t.peers[0].linked, true)
  assert.equal(t.peers[0].together, false)
  assert.equal(t.peers[0].mateGame, 'b')
  t.peers[0].send({ k: 'x' })
  t.run(500)
  assert.deepEqual(t.got[1], [])
  assert.deepEqual(t.mates, [[], []])
})

test('没送到的攒太多就两边重来，而不是一直涨', () => {
  const t = pair()
  t.peers[1].hello()
  t.run(200)
  for (let i = 0; i < 401; i++) t.peers[0].send({ k: 'x', i })
  t.wire.splice(0, t.wire.length - 1)
  t.run(500)
  assert.deepEqual(t.mates, [[true, true], [true, true]])
  t.peers[0].send({ k: 'ok' })
  t.run(300)
  assert.equal(t.got[1].at(-1)?.k, 'ok')
})

test('说再见：旧页面晚到的再见不会赶走新页面', () => {
  const t = pair()
  t.peers[1].hello()
  t.run(200)
  const old = t.peers[1].sid
  t.peers[1] = t.make(1)
  t.peers[1].hello()
  t.run(200)
  t.peers[0].receive({ t: 'bye', s: old }, 0)
  assert.equal(t.peers[0].linked, true)
  t.peers[0].receive({ t: 'bye', s: t.peers[1].sid, forever: true }, 0)
  assert.equal(t.peers[0].linked, false)
  assert.deepEqual(t.byes[0], [true])
})
