import test from 'node:test'
import assert from 'node:assert/strict'
import type { Entry } from '../features/workout/lib/schema'
import { ballsHit } from '../features/workout/lib/sessions'
import { nextPlan } from '../features/workout/lib/next'

const base = { id: 'a', date: '2026-12-17', createdAt: '2026-12-17T08:00:00Z', raw: '', source: 'manual' } as const
const bucket: Entry = { ...base, sport: 'golf', golf: { mode: 'session', balls: 100, place: null, clubs: [] } }
const samples: Entry = {
  ...base, id: 'b', sport: 'golf',
  golf: {
    mode: 'range', club: '7号铁', distanceUnit: 'yd',
    shots: [148, 152, 145].map((carry) => ({ carry, total: null, ballSpeed: null, launch: null, spin: null, offline: null })),
  },
}

test('measured shots within a bucket count once, in either order', () => {
  assert.equal(ballsHit([samples, bucket]), 100)
  assert.equal(ballsHit([bucket, samples]), 100)
  assert.equal(ballsHit([samples]), 3)
})

test('a separate visit on the same day still counts', () => {
  assert.equal(ballsHit([bucket, { ...samples, createdAt: '2026-12-17T11:00:00Z' }]), 100)
  assert.equal(ballsHit([bucket, { ...samples, createdAt: '2026-12-17T11:00:01Z' }]), 103)
})

test('backfilled dates stay separate even if saved together', () => {
  assert.equal(ballsHit([bucket, { ...samples, date: '2026-12-16' }]), 103)
})

test('the live plan respects the requested session unit', () => {
  const bench: Entry = { ...base, sport: 'gym', gym: { exercise: '卧推', weightUnit: 'lb', sets: [{ weight: 140, reps: 8 }] } }
  assert.equal(nextPlan([bench], '卧推', 'lb', base.date).suggestion?.weight, 145)
  assert.equal(nextPlan([bench], '卧推', 'kg', base.date).suggestion?.weight, 66)
})
