import assert from 'node:assert/strict'
import test from 'node:test'
import { applyLogChange, SkiLog } from '../features/ski/lib/storage'
import { applyChange } from '../features/swing/lib/storage'
import { startOfDayPlus } from '../features/japanese/lib/srs'
import { isRealDate } from '../shared/lib/dateString'
import { secretsMatch } from '../shared/lib/secrets'

test('ski applyLogChange 不改原对象且排序', () => {
  const log = SkiLog.parse({ days: [{ date: '2026-01-02', note: 'b' }] })
  const next = applyLogChange(log, { action: 'add', date: '2026-01-01', note: ' a ' })
  assert.equal(log.days.length, 1)
  assert.deepEqual(next.days.map((d) => d.date), ['2026-01-01', '2026-01-02'])
  assert.equal(next.days[0].note, 'a')
})

test('swing applyChange 同 id 替换不重复', () => {
  const session = {
    id: 'session-1', date: '2026-01-01', club: '7号铁', view: 'dtl' as const, note: '',
    swings: [{ at: 1, fixed: false, tempo: null, back: null, down: null, riseTop: null, headTop: null, riseImpact: null, headTravel: null, hipTop: null, chestTop: null, doubt: false }],
  }
  const once = applyChange({ sessions: [] }, { action: 'save', session })
  const twice = applyChange(once, { action: 'save', session: { ...session, note: 'x' } })
  assert.equal(twice.sessions.length, 1)
  assert.equal(twice.sessions[0].note, 'x')
})

test('startOfDayPlus 按日历天加（DST 切换日也是 0 点）', () => {
  process.env.TZ = 'America/Los_Angeles'
  const before = new Date(2026, 2, 7, 12).getTime() // 2026-03-08 DST 开始
  const due = new Date(startOfDayPlus(before, 2))
  assert.equal(due.getDate(), 9)
  assert.equal(due.getHours(), 0)
})

test('isRealDate 拒绝不存在的日期', () => {
  assert.equal(isRealDate('2026-02-29'), false)
  assert.equal(isRealDate('2024-02-29'), true)
  assert.equal(isRealDate('2026-13-01'), false)
})

test('secretsMatch 常量时间比较语义', () => {
  assert.equal(secretsMatch('abc', 'abc'), true)
  assert.equal(secretsMatch('abc', 'abd'), false)
  assert.equal(secretsMatch(null, 'abc'), false)
  assert.equal(secretsMatch('abc', undefined), false)
  assert.equal(secretsMatch('', ''), false)
})
