import test from 'node:test'
import assert from 'node:assert/strict'
import { workoutDate } from '../features/workout/lib/dates'

test('Sunday backfills use the local weekday even if the parser guessed seven days ago', () => {
  for (const text of ['上周日打了高尔夫在练习场', '上周日打了高尔夫，80个球', '上个星期天打球', 'golf last Sun', 'last Sunday']) {
    assert.equal(workoutDate(text, '2026-12-21', -7), '2026-12-20')
  }
  assert.equal(workoutDate('上周日', '2026-12-20', 0), '2026-12-13')
  assert.equal(workoutDate('last Sunday', '2026-12-20', 0), '2026-12-13')
})

test('named weekdays cross month and year boundaries without shifting unrelated dates', () => {
  assert.equal(workoutDate('上周一', '2027-01-01', 0), '2026-12-21')
  assert.equal(workoutDate('打球上周六', '2027-01-01', 0), '2026-12-26')
  assert.equal(workoutDate('last Wednesday', '2027-01-01', 0), '2026-12-30')
  assert.equal(workoutDate('上上周日', '2026-12-21', -8), '2026-12-13')
  assert.equal(workoutDate('前天抱石', '2026-12-21', -2), '2026-12-19')
  assert.equal(workoutDate('80个球', '2026-12-21', 0), '2026-12-21')
})

test('a plain weekday or a written date is that day, not today', () => {
  const today = '2026-12-22' // Tuesday
  const cases: [string, string][] = [
    ['星期天爬了两小时', '2026-12-20'],
    ['周二练腿 深蹲 5x5', '2026-12-22'],
    ['周三练腿', '2026-12-16'],
    ['这周一卧推', '2026-12-21'],
    ['上周二练腿', '2026-12-15'],
    ['12月20日 卧推', '2026-12-20'],
    ['12月20号抱石', '2026-12-20'],
    ['12月30日 卧推', '2025-12-30'],
    ['2026年11月3日打球', '2026-11-03'],
    // not a day of the week
    ['一周三次卧推', today],
    ['这周三次了，练腿', today],
    ['每周二都练，今天深蹲', today],
    ['周六要比赛，今天先练腿', today],
    ['7号铁 20 球', today],
    ['2月30日 卧推', today],
  ]
  for (const [text, day] of cases) assert.equal(workoutDate(text, today, 0), day, text)
  assert.equal(workoutDate('昨天练的，周五休息', today, -1), '2026-12-21')
})
