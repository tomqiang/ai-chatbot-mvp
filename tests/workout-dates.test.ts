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
