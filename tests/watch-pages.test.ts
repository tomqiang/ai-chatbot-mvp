import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { redis } from '../features/workout/lib/storage'
import { ownerKey } from '../features/workout/lib/auth'
import { briefKey, dropDetail, indexKey, pageDetails, receiptKey } from '../features/watch/details'

const start = Date.parse('2025-01-18T22:00:00Z') / 1000

test('很多场时按页读：旧记录、低频运动和某一天都找得到，走势只比同一支杆', { skip: process.env.WATCH_TEST_REDIS !== 'local' }, async () => {
  assert.equal(process.env.REDIS_URL, 'redis://127.0.0.1:16481/15')
  const db = await redis()
  const owner = ownerKey(randomUUID() + '@example.invalid')
  try {
    const put = async (n: number, sport: string, swings: object[] = [], pad?: string) => {
      const at = start + n * 86400
      const s = { id: randomUUID(), owner, schemaVersion: 1, revision: 1, sport, started: at, ended: at + 60, active: 50, timezone: 'UTC',
        localDate: new Date(at * 1000).toISOString().slice(0, 10), runs: [], attempts: [], sets: [], card: [], round: false, swings, pad }
      await db.set(receiptKey(owner, s.id), JSON.stringify({ session: s, rows: [], versions: {} }))
      await db.zAdd(indexKey(owner), { score: at, value: s.id })
      return s
    }
    const balls = (club: string, n: number, hand: number, status = '已击球') => Array.from({ length: n }, (_, i) => ({ id: randomUUID(), time: start, club, status, hand: hand + (i % 2 ? 0.1 : -0.1) }))
    // 最早的一场抱石排在两百多场高尔夫后面，以前只看最近 200 场，查不到它。
    const climb = await put(0, 'climb')
    const golf: Awaited<ReturnType<typeof put>>[] = []
    for (let i = 1; i <= 230; i++) golf.push(await put(i, 'golf', i > 226 ? [...balls('7号铁', 12, 6), ...balls('7号铁', 5, 12, '试挥'), ...balls('1号木', i === 230 ? 9 : 10, 8)] : []))
    const old = await pageDetails(db, owner, { sport: 'climb' })
    assert.deepEqual([old.sessions.map((s) => s.id), old.total, old.next, old.clubs], [[climb.id], 1, null, undefined])

    let page = await pageDetails(db, owner, { sport: 'golf', limit: 60 })
    assert.equal(page.total, 230)
    assert.deepEqual(page.older.map((s) => s.id), [golf[230 - 61].id])
    assert.ok(!('owner' in page.sessions[0]))
    const clubs = page.clubs!
    assert.deepEqual(clubs.map((c) => [c.club, c.points.length]), [['7号铁', 4], ['1号木', 3]])
    assert.deepEqual(clubs[0].points.map((p) => p.id), golf.slice(226).map((s) => s.id))
    assert.ok(clubs[0].points.every((p) => p.count === 12 && p.hand === 6), '试挥不该算进去')
    const seen: string[] = []
    for (;;) {
      seen.push(...page.sessions.map((s) => s.id))
      if (!page.next) break
      page = await pageDetails(db, owner, { sport: 'golf', limit: 60, before: page.next })
      assert.equal(page.clubs, undefined)
    }
    assert.deepEqual(seen, golf.map((s) => s.id).reverse())
    const day = await pageDetails(db, owner, { sport: 'golf', day: golf[2].localDate })
    assert.deepEqual([day.sessions.map((s) => s.id), day.older.map((s) => s.id)], [[golf[2].id], [golf[1].id]])

    // 摘要丢了会重算；删了的那场连摘要一起没。
    assert.equal(await db.hLen(briefKey(owner)), 231)
    await db.del(briefKey(owner))
    assert.deepEqual((await pageDetails(db, owner, { sport: 'golf' })).clubs, clubs)
    await dropDetail(db, owner, golf[229].id)
    assert.equal(await db.hExists(briefKey(owner), golf[229].id), false)
    const left = await pageDetails(db, owner, { sport: 'golf' })
    assert.equal(left.clubs![0].points.length, 3); assert.equal(left.total, 229)

    // 一页太大就先给一部分，接着能读完，一场也不漏。
    const big: typeof golf = []
    for (let i = 0; i < 12; i++) big.push(await put(300 + i, 'golf', [], 'x'.repeat(200_000)))
    const first = await pageDetails(db, owner, { sport: 'golf', limit: 12 })
    assert.ok(first.sessions.length > 1 && first.sessions.length < 12)
    const second = await pageDetails(db, owner, { sport: 'golf', limit: 12, before: first.next! })
    assert.deepEqual([...first.sessions, ...second.sessions].slice(0, 12).map((s) => s.id), big.map((s) => s.id).reverse())
    assert.equal((await pageDetails(db, ownerKey('someone@example.invalid'))).total, 0)
  } finally {
    await db.quit()
  }
})
