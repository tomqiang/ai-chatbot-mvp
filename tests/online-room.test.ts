import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { createClient } from 'redis'
import { back, create, isCode, join, leave, RoomError, say, seatOf, stream, waiting, type Db, type SeatNo } from '../shared/online/room'

// 要真的 Redis 才测得出脚本和 XREAD。机器上没有 redis-server 就跳过。
const has = spawnSync('redis-server', ['--version']).status === 0
const PORT = 16397
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const HERE = { game: 'zeroday', name: '暗网潜行' }
const id = (c: string) => c.repeat(16)

test('联机房间（真的 Redis）', { skip: has ? false : '没有 redis-server' }, async (t) => {
  const server = spawn('redis-server', ['--port', String(PORT), '--save', '', '--appendonly', 'no'], { stdio: 'ignore' })
  const open = async () => {
    const c = createClient({ url: `redis://127.0.0.1:${PORT}`, socket: { reconnectStrategy: (n) => (n > 40 ? new Error('no redis') : 50) } })
    c.on('error', () => {})
    await c.connect()
    return { call: (args: string[]) => c.sendCommand(args), close: () => void c.disconnect().catch(() => {}) } satisfies Db & { close(): void }
  }
  const db = await open()
  t.after(() => {
    db.close()
    server.kill()
  })
  const listen = async (room: string, seat: SeatNo, after: string, o: { lifeMs?: number; blockMs?: number } = {}) => {
    const reader = await open()
    const stop = new AbortController()
    const got: [string, string, string?][] = []
    const done = stream(reader, room, seat, { after, signal: stop.signal, send: (...e) => got.push(e), blockMs: 200, ...o }).catch((e) => {
      if (!stop.signal.aborted) throw e
    })
    return { got, msgs: () => got.filter((e) => e[0] === 'msg').flatMap((e) => JSON.parse(e[1])), done, stop: () => (stop.abort(), reader.close()) }
  }

  await t.test('开房、用码进、坐满、回座、陌生人', async () => {
    const a = await create(db, id('a'), id('1'), HERE, () => '0427')
    assert.deepEqual([a.seat, a.code, isCode(a.code)], [0, '0427', true])
    assert.deepEqual(await waiting(db, id('b')), [{ code: '0427', ...HERE }])
    assert.deepEqual(await waiting(db, id('a')), [])
    const b = await join(db, id('b'), '0427', 'u')
    assert.deepEqual([b.room, b.seat], [a.room, 1])
    assert.deepEqual(await waiting(db, id('c')), [])
    await assert.rejects(join(db, id('c'), '0427', 'u'), RoomError)
    await assert.rejects(join(db, id('c'), '9999', 'u'), RoomError)
    assert.equal((await back(db, id('b'), a.room, HERE))?.seat, 1)
    assert.equal(await back(db, id('c'), a.room, HERE), null)
    assert.equal(await seatOf(db, a.room, id('c')), null)
    // 码被占了就换一个
    const codes = ['0427', '0427', '0428']
    assert.equal((await create(db, id('d'), id('2'), HERE, () => codes.shift()!)).code, '0428')
  })

  await t.test('关了标签页的人可以换个浏览器回来，坐回自己空出来的位子', async () => {
    const a = await create(db, id('e'), id('3'), HERE, () => '1000')
    await join(db, id('f'), '1000', 'u')
    await leave(db, a.room, 0, false, '[]')
    assert.equal((await back(db, id('e'), a.room, HERE))?.seat, 0) // 只是刷新：座位还在
    await leave(db, a.room, 0, false, '[]')
    assert.equal((await join(db, id('9'), '1000', 'u')).seat, 0)
    await leave(db, a.room, 1, true, '[]')
    assert.equal(await seatOf(db, a.room, id('f')), null)
    assert.equal((await join(db, id('8'), '1000', 'u')).seat, 1)
  })

  await t.test('两个人同时抢最后一个位子，只有一个进得去', async () => {
    for (let i = 0; i < 15; i++) {
      const code = String(2000 + i)
      await create(db, id('a'), 'r'.repeat(10) + code, HERE, () => code)
      const got = await Promise.allSettled([join(db, id('b'), code, 'x' + i), join(db, id('c'), code, 'y' + i)])
      assert.equal(got.filter((g) => g.status === 'fulfilled').length, 1)
    }
  })

  await t.test('乱猜房间码会被拦下', async () => {
    for (let i = 0; i < 30; i++) await assert.rejects(join(db, id('c'), '9998', 'guess', 60_000_000), /没有这个房间/)
    await assert.rejects(join(db, id('c'), '9998', 'guess', 60_000_000), /太快/)
  })

  await t.test('消息只到对面，断了按编号补', async () => {
    const a = await create(db, id('a'), id('4'), HERE, () => '3000')
    const b = await join(db, id('b'), '3000', 'u')
    const one = await listen(a.room, 1, b.after)
    for (let i = 0; i < 10; i++) await say(db, a.room, 0, JSON.stringify([{ i }]))
    await say(db, a.room, 1, '[{"mine":1}]')
    await wait(120)
    one.stop()
    assert.deepEqual(one.msgs().map((m) => m.i), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
    const last = one.got.at(-1)![2]!
    for (let i = 10; i < 15; i++) await say(db, a.room, 0, JSON.stringify([{ i }]))
    const two = await listen(a.room, 1, last)
    await wait(120)
    two.stop()
    assert.deepEqual(two.msgs().map((m) => m.i), [10, 11, 12, 13, 14])
  })

  await t.test('流到点会叫浏览器换一条，然后自己收工', async () => {
    const a = await create(db, id('a'), id('5'), HERE, () => '4000')
    const s = await listen(a.room, 0, a.after, { lifeMs: 400, blockMs: 150 })
    await wait(700)
    s.stop()
    await s.done
    const names = s.got.map((e) => e[0])
    assert.equal(names[0], 'ready')
    assert.ok(names.includes('beat') && names.includes('again'))
  })
})

test('Redis 不支持 BLOCK 也能用', async () => {
  let asked = 0
  const fake: Db = {
    async call(args) {
      if (args.includes('BLOCK')) throw new Error('ERR unsupported option BLOCK')
      return ++asked === 2 ? [['k', [['5-0', ['s', '1', 'm', '[1]']]]]] : null
    },
  }
  const stop = new AbortController()
  const got: string[] = []
  await stream(fake, 'x', 0, { after: '0-0', signal: stop.signal, send: (e, d) => (got.push(e + d), e === 'msg' && stop.abort()) })
  assert.deepEqual(got, ['ready1', 'msg[1]'])
})
