import test from 'node:test'
import assert from 'node:assert/strict'
import { Measurement, Routine, awards, dashboard, projects, recentGym, routineFrom } from '../features/workout/lib/training'
import { golfVisits } from '../features/workout/lib/compare'
import { SaveRequest, type Entry, type Settings } from '../features/workout/lib/schema'
const base = { id: 'a', date: '2026-12-17', createdAt: '2026-12-17T08:00:00Z', raw: '', source: 'manual' } as const
const settings: Settings = { weightUnit: 'lb', distanceUnit: 'yd', exercises: [], gyms: [] }
const gym: Entry = { ...base, sport: 'gym', gym: { exercise: '卧推', weightUnit: 'kg', sets: [{ weight: 60, reps: 8 }] } }
const uid = '00000000-0000-4000-8000-000000000001'

test('repeat combines exercise rows in order and converts units without modifying the log', () => {
  const row: Entry = { ...base, sport: 'gym', gym: { exercise: '卧推', weightUnit: 'lb', sets: [{ weight: 120, reps: 6 }] } }
  const moves = routineFrom([gym, row], 'lb')
  assert.deepEqual(moves, [
    {
      name: '卧推',
      targets: [
        { weight: 132.3, reps: 8 },
        { weight: 120, reps: 6 },
      ],
    },
  ])
  assert.deepEqual(routineFrom([gym], 'kg')[0].targets, [{ weight: 60, reps: 8 }])
  const plan = { id: uid, unit: 'lb', name: 'A', rest: 90, moves }
  assert(Routine.safeParse(plan).success)
  assert(!Routine.safeParse({ ...plan, moves: [...moves, ...moves] }).success)
  assert(!Routine.safeParse({ ...plan, moves: [] }).success)
})
test('recent workout skips simple descriptions and counts unique days', () => {
  const next: Entry = {
    ...base,
    date: '2026-12-18',
    sport: 'gym',
    gym: { weightUnit: 'lb', session: true, exercise: 'legs', sets: [] },
  }
  assert.deepEqual(recentGym([gym, next]), [gym])
  const info = dashboard([gym, gym], [], settings, base.date)
  assert.equal(info.days, 1)
  assert.match(info.suggestion, /卧推/)
})
test('body tracking validates dates, at least one value and percentages', () => {
  const m = { date: '2026-12-17', kg: null, waist: null, chest: null, fat: null, arm: null }
  assert(!Measurement.safeParse(m).success)
  assert(Measurement.safeParse({ ...m, waist: 76 }).success)
  assert(!Measurement.safeParse({ ...m, fat: 101 }).success)
  assert(!Measurement.safeParse({ ...m, date: '2026-02-30', kg: 80 }).success)
})
test('streak spans the new year and ignores duplicate entries', () => {
  const all = ['2026-12-21', '2026-12-21', '2026-12-30', '2027-01-06', '2027-01-12', '2027-02-28'].map((date) => ({ ...gym, date }))
  const result = awards(all, {}, [])
  assert.equal(result.find((a) => a.name === '周周见')?.value, 4)
  assert.equal(result[0].value, 5)
})
test('climbing groups named routes by gym and reports the first send', () => {
  const climb = (place: string, date: string, sent: boolean): Entry => ({
    ...base,
    sport: 'climb',
    date,
    climb: { gym: place, problems: [{ grade: 'V5', color: null, angle: null, project: 'roof', sent, attempts: 3 }] },
  })
  const list = projects(
    [climb('A', '2026-12-14', false), climb('B', '2026-12-15', false), climb('A', '2026-12-16', true), climb('A', '2026-12-17', true)],
    settings
  )
  assert.equal(list.length, 2)
  assert.equal(list[1].attempts, 9)
  assert.equal(list[1].first, '2026-12-16')
  assert.equal(list[0].first, undefined)
})
test('golf comparison separates visits, normalizes distance and flags curve estimates', () => {
  const bucket = (time: string, unit: 'm' | 'yd'): Entry => ({
    ...base,
    id: time,
    sport: 'golf',
    createdAt: time,
    golf: {
      mode: 'range',
      club: '7号铁',
      distanceUnit: unit,
      shots: [100, 110, 180].map((carry) => ({
        carry,
        offline: null,
        curve: 6,
        launch: null,
        ballSpeed: null,
        total: null,
        spin: null,
      })),
    },
  })
  const rows = golfVisits([bucket('2026-12-17T09:00:00Z', 'm'), bucket('2026-12-17T15:00:00Z', 'yd')], '7号铁', 'yd')
  assert.equal(rows.length, 2)
  assert.equal(rows[0].median, 110)
  assert.equal(rows[1].median, 120.3)
  assert.equal(rows[0].shots[0].side, 2)
  assert.equal(rows[0].shots[0].estimated, true)
})
test('an offline receipt needs a UUID, timestamp and account scope', () => {
  const body = { date: base.date, entries: [gym], source: 'manual', raw: '' }
  assert(SaveRequest.safeParse(body).success)
  const delivery = { owner: 'a'.repeat(32), id: uid, at: base.createdAt }
  assert(SaveRequest.safeParse({ ...body, delivery }).success)
  assert(!SaveRequest.safeParse({ ...body, delivery: { ...delivery, owner: '' } }).success)
})
