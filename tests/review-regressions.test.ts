import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import test from 'node:test'
import { climbQueue, type Op } from '../features/climb/lib/queue'
import { periodDate } from '../features/ski/lib/conditions'
import { forecastForDate } from '../features/ski/lib/pass'
import { createQueue, memoryStore } from '../public/golf/queue.mjs'
import { APPS } from '../shared/apps'

test('删除刚保存的日记：忽略迟到的响应，跳过旧照片，发送删除', async () => {
  for (const status of [200, 422]) {
    const sent: string[] = []
    const applied: string[] = []
    const store = memoryStore()
    let release!: () => void
    let start!: () => void
    const request = new Promise<void>((resolve) => { start = resolve })
    const delay = new Promise<void>((resolve) => { release = resolve })
    const q = createQueue({
      store,
      async send(body: { action: string }) {
        sent.push(body.action)
        if (body.action === 'save') {
          start()
          await delay
          return { ok: status === 200, status, data: {} }
        }
        return { ok: true, status: 200, data: {} }
      },
      onChange() {},
      onResult(_: unknown, body: { action: string }) { applied.push(body.action) },
    })
    await q.add({ action: 'save', round: { id: 'r' } }, { action: 'photo', round: 'r' })
    const flush = q.flush()
    await request
    await q.remove('r')
    assert.deepEqual((await store.all()).map((o) => o.body), [{ action: 'remove', id: 'r' }])
    release()
    await flush
    assert.deepEqual(sent, ['save', 'remove'])
    assert.deepEqual(applied, ['remove'])
    assert.deepEqual(await store.all(), [])
  }
})

function storage() {
  const data = new Map<string, string>()
  return {
    get length() { return data.size },
    key: (i: number) => [...data.keys()][i] ?? null,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => { data.set(k, v) },
    removeItem: (k: string) => { data.delete(k) },
  }
}
const attempt = (id: string): Op => ({
  action: 'try', id,
  item: { id: 'attempt-' + id, day: '2026-12-27', at: '2026-12-27T12:00:00Z', from: null, to: null, fell: null, why: null },
})

test('两页离线记录不覆盖，确认一条不丢另一条，账号隔离', () => {
  const store = storage()
  const a = climbQueue('me', store)
  const b = climbQueue('me', store)
  a.add(attempt('a'), 100)
  b.add(attempt('b'), 101)
  assert.deepEqual(climbQueue('me', store).list(), [attempt('a'), attempt('b')])
  assert.deepEqual(climbQueue('other', store).list(), [])
  a.done(attempt('a'))
  assert.deepEqual(b.list(), [attempt('b')])
  b.done(attempt('b'))
  assert.deepEqual(a.list(), [])
})

test('旧队列迁移后仍先记录再撤销，无法存储时可从内存重试', () => {
  const store = storage()
  const ops = [attempt('a'), { action: 'untry', id: 'a', item: 'attempt-a' }]
  store.setItem('climb-queue:me', JSON.stringify(ops))
  assert.deepEqual(climbQueue('me', store).list(), ops)
  assert.equal(store.getItem('climb-queue:me'), null)
  assert.deepEqual(climbQueue('me', store).list(), ops)
  const q = climbQueue('me', null)
  assert.equal(q.add(attempt('x')), false)
  assert.deepEqual(q.list(), [attempt('x')])
  q.done(attempt('x'))
  assert.equal(q.volatile, false)
})

test('山口预报按西雅图日期选取，优先白天，无预报时不回退到今天', () => {
  assert.equal(periodDate('2026-12-28T07:30:00Z'), '2026-12-27')
  assert.equal(periodDate('2026-07-02T07:30:00Z'), '2026-07-02')
  assert.equal(periodDate('invalid'), null)
  const periods = [{ date: '2026-12-27', isDay: false }, { date: '2026-12-28', isDay: true }, { date: '2026-12-28', isDay: false }]
  assert.equal(forecastForDate(periods, '2026-12-27'), periods[0])
  assert.equal(forecastForDate(periods, '2026-12-28'), periods[1])
  assert.equal(forecastForDate(periods, '2026-12-29'), undefined)
})

test('三份独立游戏页面各加载一次统计脚本，发送自己的应用 ID', () => {
  const games = APPS.filter((app) => app.staticGame)
  assert.equal(games.length, 3)
  const code = readFileSync('public/games/open.js', 'utf8')
  for (const { id } of games) {
    const html = readFileSync('public/games/' + id + '/index.html', 'utf8')
    const scripts = [...html.matchAll(/src="\/games\/open\.js" data-app="([^"]+)"/g)]
    assert.deepEqual(scripts.map((s) => s[1]), [id])
    const calls: unknown[] = []
    runInNewContext(code, {
      document: { currentScript: { dataset: { app: id } } },
      location: { protocol: 'https:' },
      fetch: async (url: string, init: RequestInit) => { calls.push([url, init.method, JSON.parse(String(init.body))]) },
    })
    assert.deepEqual(calls, [['/api/overview/open', 'POST', { appId: id }]])
  }
})
