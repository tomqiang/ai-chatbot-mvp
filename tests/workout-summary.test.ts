import test from 'node:test'
import assert from 'node:assert/strict'
import { buildFacts } from '../features/workout/lib/summary'
import type { Entry, Settings } from '../features/workout/lib/schema'

const settings: Settings = { weightUnit: 'lb', distanceUnit: 'yd', exercises: [], gyms: [] }
let seq = 0
const base = (date: string) => ({
  id: `e${seq++}`,
  date,
  createdAt: `${date}T08:00:00Z`,
  raw: '',
  source: 'manual' as const,
})
const gym = (date: string, exercise: string, sets: { weight: number | null; reps: number | null }[]): Entry => ({
  ...base(date),
  sport: 'gym',
  gym: { exercise, weightUnit: 'lb', sets },
})
const shot = (carry: number) => ({ carry, total: null, ballSpeed: null, launch: null, spin: null, offline: null })
const golf = (date: string, carries: number[]): Entry => ({
  ...base(date),
  sport: 'golf',
  golf: { mode: 'range', club: '7号铁', shots: carries.map(shot), distanceUnit: 'yd' },
})
const climb = (date: string, problems: { grade: 'V3' | 'V4'; sent: boolean }[]): Entry => ({
  ...base(date),
  sport: 'climb',
  climb: {
    gym: null,
    problems: problems.map((p) => ({ grade: p.grade, color: null, angle: null, attempts: 2, sent: p.sent })),
  },
})

// Summary week: Monday 2026-12-14. Bench plateaued at 100x8 for weeks,
// incline dumbbell press still climbing, legs never trained.
function fixture(): Entry[] {
  const entries: Entry[] = []
  const mondays = ['2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30', '2026-12-07', '2026-12-14']
  for (const d of mondays) entries.push(gym(d, '卧推', [{ weight: 100, reps: 8 }, { weight: 100, reps: 7 }, { weight: 95, reps: 8 }]))
  const incline = [40, 42.5, 45, 47.5, 50, 50]
  mondays.forEach((d, i) => entries.push(gym(d, '上斜哑铃卧推', [{ weight: incline[i], reps: 10 }, { weight: incline[i], reps: 9 }])))
  entries.push(golf('2026-12-16', [140, 165, 120, 155, 150]))
  entries.push(climb('2026-12-09', [{ grade: 'V3', sent: true }, { grade: 'V3', sent: false }, { grade: 'V4', sent: false }, { grade: 'V4', sent: false }]))
  entries.push(climb('2026-12-17', [{ grade: 'V3', sent: true }, { grade: 'V3', sent: true }, { grade: 'V4', sent: true }, { grade: 'V4', sent: false }]))
  return entries
}

test('facts include muscle volume, trend, plateau, dispersion and candidates', () => {
  const { facts, count } = buildFacts(fixture(), settings, '2026-12-14')
  assert.ok(count > 0)
  // muscle volume vs previous four weeks
  assert.match(facts, /各肌群训练量/)
  assert.match(facts, /胸 [\d.]+ 组（前四周周均 [\d.]+ 组）/)
  // untrained areas called out, with a make-up candidate
  assert.match(facts, /完全没练到的部位：.*腿/)
  assert.match(facts, /候选建议/)
  assert.match(facts, /下周补一次腿/)
  // e1RM trend sequence and plateau detection for bench
  assert.match(facts, /卧推 最近五周每周最好估算 1RM/)
  assert.match(facts, /卧推：已经连续 \d+ 个训练周没超过/)
  // plateau candidate is a deload with a computed number
  assert.match(facts, /卧推 平台期：下周降载到 90 lb/)
  // progressing lift gets a try-next-weight candidate
  assert.match(facts, /上斜哑铃卧推 下次试 52\.5 lb × 8–10 次/)
  // golf dispersion computed from >= 4 shots
  assert.match(facts, /carry 标准差 \d+ yd/)
  // climb grade send-rate change
  assert.match(facts, /抱石各难度完成率变化/)
  assert.match(facts, /V3 完成率这周 100%/)
})

test('thin data says so instead of inventing numbers', () => {
  const entries = [gym('2026-12-15', '卧推', [{ weight: 100, reps: 8 }]), golf('2026-12-16', [150, 152])]
  const { facts } = buildFacts(entries, settings, '2026-12-14')
  assert.match(facts, /判断不了是不是平台期/)
  assert.match(facts, /球数太少算不了稳定性/)
  assert.match(facts, /判断不了休息节奏/)
  assert.doesNotMatch(facts, /平台期：下周降载/)
})

test('empty week still returns count 0', () => {
  const { count } = buildFacts(fixture(), settings, '2026-01-05')
  assert.equal(count, 0)
})
