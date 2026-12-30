import test from 'node:test'
import assert from 'node:assert/strict'
import { officialHours } from '../features/ski/lib/hours'

// 照官网日历 12-29 再读一遍的几天
test('official hours after the 12-29 re-read', () => {
  assert.deepEqual(officialHours('west', '2026-12-30'), ['09:00', '21:00'])
  assert.deepEqual(officialHours('west', '2026-12-31'), ['09:00', '21:00'])
  assert.deepEqual(officialHours('west', '2027-01-06'), ['13:00', '21:00'])
  assert.equal(officialHours('west', '2027-01-04'), null)
  assert.deepEqual(officialHours('central', '2026-12-30'), ['09:00', '21:00'])
  assert.deepEqual(officialHours('silverfir', '2026-12-31'), ['09:00', '17:00'])
  assert.deepEqual(officialHours('alpental', '2026-12-30'), ['09:00', '16:00'])
  assert.equal(officialHours('east', '2026-12-30'), null)
  assert.deepEqual(officialHours('east', '2027-02-15'), ['09:00', '16:00'])
  assert.equal(officialHours('central', '2027-05-01'), null)
})
