import test from 'node:test'
import assert from 'node:assert/strict'
import { monthGrid, monthStart, practiceStats, type CalendarDay } from '../features/workout/lib/calendar'

test('calendar pages across year boundaries and a short February without skipping a month', () => {
  assert.equal(monthStart('2026-01-31', 1), '2026-02-01')
  assert.equal(monthStart('2026-01-31', -1), '2025-12-01')
  assert.equal(monthStart('2024-02-29', 12), '2025-02-01')
  assert.equal(monthGrid('2024-02-01').at(-1), '2024-02-29')
  assert.equal(monthGrid('2026-02-01').at(-1), '2026-02-28')
})

test('calendar weeks start on Monday, including a six-row month', () => {
  assert.equal(monthGrid('2026-06-01')[0], '2026-06-01')
  const grid = monthGrid('2026-03-01')
  assert.deepEqual(grid.slice(0, 6), Array(6).fill(null))
  assert.equal(grid[6], '2026-03-01')
  assert.equal(grid[36], '2026-03-31')
})

test('streaks count dates once and break on gaps in the selected sport', () => {
  const days: CalendarDay[] = [
    { date: '2026-02-28', sports: ['gym', 'golf'], count: 5 },
    { date: '2026-03-01', sports: ['golf'], count: 1 },
    { date: '2026-03-02', sports: ['gym'], count: 2 },
    { date: '2026-03-04', sports: ['gym'], count: 4 },
  ]
  assert.deepEqual(practiceStats(days, null), { active: 4, longest: 3 })
  assert.deepEqual(practiceStats(days, 'gym'), { active: 3, longest: 1 })
  assert.deepEqual(practiceStats(days, 'golf'), { active: 2, longest: 2 })
  assert.deepEqual(practiceStats(days, 'climb'), { active: 0, longest: 0 })
})
