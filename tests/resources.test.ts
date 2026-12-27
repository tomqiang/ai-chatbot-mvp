import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { createClient } from 'redis'
import * as React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import RedisCommandsQueue from '@redis/client/dist/lib/client/commands-queue'
import { SAMPLE, dbKey, draw, installMeter, weightOf } from '../shared/lib/dbMeter'
import { sumAiDay } from '../shared/lib/aiUsage'
import { FREE, addDays, formatBytes, formatCount, formatPercent, monthTrend, stockTrend, type Day, type Report } from '../features/overview/resources'

const run = (from: string, values: number[]): Day[] => values.map((value, i) => ({ date: addDays(from, i), value }))

test('抽样长期平均是准的，免费命令不算', () => {
  let seed = 7
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  let counted = 0
  for (let i = 0; i < 200_000; i++) counted += draw(1, random)
  const real = 200_000 * (1 + 1 / SAMPLE)
  assert.ok(Math.abs(counted / real - 1) < 0.03, String(counted))
  assert.equal(draw(0, () => 0), 0)
  assert.equal(weightOf(['PING']), 0)
  assert.equal(weightOf(['GET', 'a']), 1)
  assert.equal(weightOf(['EVAL', "redis.call('GET', 1) redis.call('SET', 1)", '0']), 3)
})

test('这个月：没记满 3 个整天不估，记满以后给出月底和到上限的日子', () => {
  // 26 号半路开始记，今天 28 号：只有 27 号是整天
  const early = monthTrend({ since: '2026-12-26', days: run('2026-12-26', [100, 500, 200]) }, '2026-12-28', 1000)
  assert.equal(early.used, 800)
  assert.equal(early.guess, null)
  assert.equal(early.wait, 2)
  assert.deepEqual(early.points.map((p) => p.value), [100, 600, 800])
  assert.equal(early.start, '2026-12-01')
  assert.equal(early.end, '2026-12-31')

  // 1 月 10 号，每天 100，今天已经 100
  const flow = { since: '2026-12-26', days: run('2026-12-26', Array(16).fill(100)) }
  const fine = monthTrend(flow, '2027-01-10', 10_000)
  assert.equal(fine.used, 1000)
  assert.equal(fine.guess, 3100)
  assert.equal(fine.hit, null)
  const tight = monthTrend(flow, '2027-01-10', 2000)
  assert.equal(tight.hit, '2027-01-20')
  assert.equal(monthTrend(flow, '2027-01-10', 900).hit, '2027-01-10')
  // 中间缺的日子当 0，不会断
  const gap = monthTrend({ since: '2027-01-01', days: [{ date: '2027-01-01', value: 5 }, { date: '2027-01-06', value: 5 }] }, '2027-01-08', null)
  assert.equal(gap.points.length, 8)
  assert.equal(gap.used, 10)
})

test('新的一个月从 0 开始，速度接着用上个月的', () => {
  const t = monthTrend({ since: '2026-12-20', days: run('2026-12-20', Array(12).fill(10)) }, '2027-01-01', 1000)
  assert.equal(t.used, 0)
  assert.equal(t.points.length, 1)
  assert.equal(t.guess, 310)
})

test('文件空间：涨得快给出日子，没涨就不猜', () => {
  const up = stockTrend(run('2026-12-20', [100, 200, 300, 400, 500]), 600, '2026-12-25', 1000)
  assert.equal(up.hit, '2026-12-29')
  assert.equal(stockTrend(run('2026-12-20', [600, 600, 600, 600, 600]), 600, '2026-12-25', 1000).hit, null)
  const first = stockTrend([], 600, '2026-12-25', 1000)
  assert.equal(first.guess, null)
  assert.equal(first.wait, 3)
  assert.equal(first.points.length, 1)
})

test('AI 每天的总数不把按功能的细分再加一遍', () => {
  assert.deepEqual(
    sumAiDay([
      { 'workout:calls': '2', 'workout:parse:calls': '2', 'workout:costMicro': '500', 'workout:parse:costMicro': '500' },
      { 'story:calls': '1', 'story:unknownCost': '1' },
    ]),
    { costMicro: 500, calls: 3, unknown: 1 },
  )
})

test('数字的写法', () => {
  assert.equal(formatCount(84_000), '8.4 万')
  assert.equal(formatCount(500_000), '50 万')
  assert.equal(formatBytes(1_000_000_000), '1 GB')
  assert.equal(formatBytes(312_000_000), '312 MB')
  assert.equal(formatPercent(1, 1000), '不到 1%')
  assert.equal(formatPercent(999, 1000), '99%')
})

test('页面：不够天数说还差几天，月中开始数的不说用不完，读不到就写读不到', async () => {
  // 样式文件在测试里不用，给个空的；tsx 按老写法编译 JSX，要全局的 React
  ;(globalThis as { React?: unknown }).React = React
  createRequire(__filename).extensions['.css'] = (module) => void (module.exports = {})
  const { ResourceView, nearLimit } = await import('../features/overview/ResourcePanel')
  const html = (tab: 'db' | 'files' | 'ai', report: Report) => renderToStaticMarkup(React.createElement(ResourceView, { tab, report }))
  const none: Report = { today: '2026-12-26', db: { since: '2026-12-26', days: [] }, files: null, ai: null }
  assert.match(html('db', none), /再记 3 个整天/)
  assert.match(html('files', none), /读不到/)
  assert.match(html('ai', none), /读不到/)

  const december = html('db', { ...none, today: '2026-12-31', db: { since: '2026-12-26', days: run('2026-12-26', Array(6).fill(1000)) } })
  assert.doesNotMatch(december, /用不完/)
  assert.match(december, /之前用掉的没算进来/)

  const january = html('db', { ...none, today: '2027-01-10', db: { since: '2026-12-26', days: run('2026-12-26', Array(16).fill(1000)) } })
  assert.match(january, /用不完/)
  const busy = html('db', { ...none, today: '2027-01-10', db: { since: '2026-12-26', days: run('2026-12-26', Array(16).fill(30_000)) } })
  assert.match(busy, /大约 1月17日到上限/)

  const files = html('files', { ...none, today: '2027-01-10', files: { bytes: 890_000_000, ops: 120, days: run('2027-01-01', Array(9).fill(890_000_000)) } })
  assert.match(files, /最近没有变大/)
  assert.match(files, /89%/)
  const full: Report = { ...none, files: { bytes: 890_000_000, ops: 1, days: [] } }
  assert.deepEqual([nearLimit('files', full), nearLimit('db', full), nearLimit('site', full)], [true, false, false])
  const ai = html('ai', { ...none, today: '2027-01-10', ai: { since: '2026-12-22', days: run('2027-01-01', Array(10).fill(0.1)), calls: 30, unknown: 0 } })
  assert.match(ai, /月底约 \$3\.10/)
})

const has = spawnSync('redis-server', ['--version']).status === 0
test('计数装在真的客户端上：普通命令、事务、脚本都算，事务不被插断', { skip: has ? false : '没有 redis-server' }, async (t) => {
  const PORT = 16398
  const server = spawn('redis-server', ['--port', String(PORT), '--save', '', '--appendonly', 'no'], { stdio: 'ignore' })
  const uninstall = installMeter(RedisCommandsQueue.prototype, () => 0, () => new Date('2027-01-05T20:00:00Z')) // 每批都记
  const c = createClient({ url: `redis://127.0.0.1:${PORT}`, socket: { reconnectStrategy: (n) => (n > 40 ? new Error('no redis') : 50) } })
  c.on('error', () => {})
  t.after(() => {
    uninstall()
    c.disconnect().catch(() => {})
    server.kill()
  })
  await c.connect()
  const counted = async () => Number(await c.hGet(dbKey('2027-01'), '2027-01-05'))
  const HIT = SAMPLE + 1

  await c.set('a', '1')
  const start = await counted()
  assert.equal(start, 2 * HIT) // SET 和这次 HGET
  const [one, two] = await c.multi().incr('a').get('a').exec()
  assert.deepEqual([one, two], [2, '2'])
  assert.equal(await counted(), start + 2 * HIT) // 整个事务一起算一次，加上这次 HGET
  assert.equal(await c.eval("return redis.call('GET', 'a')"), '2')
  assert.equal(await counted(), start + 4 * HIT)
  await Promise.all(Array.from({ length: 20 }, () => c.incr('a')))
  assert.equal(await c.get('a'), '22')
})

test('免费上限和官网查到的一致', () => {
  assert.equal(FREE.dbCommands, 500_000)
  assert.equal(FREE.fileBytes, 1_000_000_000)
})
