import test from 'node:test'
import assert from 'node:assert/strict'
import { addRun, elapsedMs, FORGOT_MS, mergeIntoDay, runTimes, setLevel, startSession, togglePause, undoRun } from '../features/ski/lib/session'

const M = 60_000
const t0 = Date.parse('2026-12-28T23:00:00Z')

test('count runs with levels, ignore double taps, undo', () => {
  let s = startSession('2026-12-28', t0, 'central', 'green')
  s = addRun(s, t0 + 12 * M)
  s = addRun(s, t0 + 12 * M + 500) // 连按
  s = setLevel(s, 'blue')
  s = addRun(s, t0 + 22 * M)
  s = addRun(s, t0 + 33 * M)
  assert.equal(s.runs.length, 3)
  assert.deepEqual(s.runs.map((r) => r.level), ['green', 'blue', 'blue'])
  assert.deepEqual(runTimes(s), { last: 11 * M, avg: 11 * M })
  s = undoRun(s)
  assert.equal(s.runs.length, 2)
})

test('pause does not count, and a forgotten end stops at the last run', () => {
  let s = startSession('2026-12-28', t0, null)
  s = addRun(s, t0 + 10 * M)
  s = togglePause(s, t0 + 10 * M)
  s = togglePause(s, t0 + 40 * M) // 30 分钟午饭
  s = addRun(s, t0 + 50 * M)
  assert.equal(elapsedMs(s, t0 + 50 * M), 20 * M)
  assert.equal(elapsedMs(s, t0 + 50 * M + FORGOT_MS + M), 20 * M) // 忘了点结束
  assert.equal(elapsedMs(s, t0 + 60 * M), 30 * M)
})

test('merge into a day that already has a record keeps the diary', () => {
  let s = startSession('2026-12-28', t0, 'west', 'green')
  s = addRun(s, t0 + 10 * M)
  s = setLevel(s, 'double')
  s = addRun(s, t0 + 20 * M)
  const old = { note: '第一天', area: 'central' as const, minutes: 60, runs: 3, levelRuns: { green: 3 }, terrain: ['green' as const], good: '转弯稳了', workoutId: 'w1', photos: [] }
  const c = mergeIntoDay(old, s, t0 + 30 * M)
  assert.equal(c.date, '2026-12-28')
  assert.equal(c.note, '第一天')
  assert.equal(c.area, 'central')
  assert.equal(c.minutes, 90)
  assert.equal(c.more.runs, 5)
  assert.deepEqual(c.more.levelRuns, { green: 4, double: 1 })
  assert.deepEqual(c.more.terrain, ['green', 'black'])
  assert.equal(c.more.good, '转弯稳了')
  assert.equal('workoutId' in c.more, false)
  assert.equal('photos' in c.more, false)
  // 结束页上改了总趟数
  assert.equal(mergeIntoDay(old, s, t0 + 30 * M, 7).more.runs, 7)
})

test('a first record takes the session area', () => {
  let s = startSession('2026-12-28', t0, 'silverfir')
  s = addRun(s, t0 + 9 * M)
  const c = mergeIntoDay(undefined, s, t0 + 9 * M)
  assert.equal(c.area, 'silverfir')
  assert.equal(c.minutes, 9)
  assert.equal(c.more.runs, 1)
  assert.deepEqual(c.more.levelRuns, { blue: 1 })
})
