import test from 'node:test'
import assert from 'node:assert/strict'
import { APPS } from '../shared/apps'
import {
  AI_USE_APP,
  estimateCostUsd,
  lastLaDates,
  summarizeUsage,
} from '../shared/lib/aiUsage'
import { formatCost, formatLastUsed, sortRows, type OverviewRow } from '../features/overview/lib'
import { CHANGELOG, latestChangeFor } from '../app/changelog/entries'

test('every AI use maps to a real app', () => {
  const ids = new Set(APPS.map((app) => app.id))
  for (const app of Object.values(AI_USE_APP)) assert.ok(ids.has(app), app)
  assert.equal(AI_USE_APP.parse, 'workout')
  assert.equal(AI_USE_APP.diary, 'adventure')
})

test('cost estimate uses the price table and refuses unknown models', () => {
  // gpt-4o-mini: $0.15 / $0.60 per 1M tokens
  assert.equal(estimateCostUsd('gpt-4o-mini', 1_000_000, 1_000_000), 0.75)
  // dated model names still match their base model
  assert.equal(estimateCostUsd('gpt-4o-mini-2024-07-18', 1_000_000, 0), 0.15)
  // longest prefix wins: gpt-4o-mini must not be priced as gpt-4o
  assert.notEqual(estimateCostUsd('gpt-4o-mini', 1_000_000, 0), 2.5)
  assert.equal(estimateCostUsd('some-new-model', 1000, 1000), null)
  assert.equal(estimateCostUsd('', 1000, 1000), null)
})

test('lastLaDates walks back calendar days in Los Angeles', () => {
  // 2026-12-22 09:00 PST = 17:00 UTC
  const dates = lastLaDates(3, new Date('2026-12-22T17:00:00Z'))
  assert.deepEqual(dates, ['2026-12-22', '2026-12-21', '2026-12-20'])
  // just after midnight Los Angeles, still yesterday in UTC terms of the date line
  assert.equal(lastLaDates(1, new Date('2026-01-01T07:30:00Z'))[0], '2025-12-31')
})

test('summarizeUsage adds today / 7 / 30 day windows and keeps missing as zero', () => {
  const openDays = Array.from({ length: 30 }, () => ({}) as Record<string, string>)
  const aiDays = Array.from({ length: 30 }, () => ({}) as Record<string, string>)
  openDays[0] = { workout: '2' }
  openDays[6] = { workout: '3' }
  openDays[29] = { workout: '5' }
  aiDays[0] = { 'workout:calls': '4', 'workout:in': '1000', 'workout:out': '500', 'workout:costMicro': '2500' }
  aiDays[10] = { 'workout:calls': '1', 'workout:unknownCost': '1' }
  const usage = summarizeUsage(['workout', 'ski'], { workout: '1766420000000' }, openDays, aiDays)
  assert.equal(usage.workout.today.opens, 2)
  assert.equal(usage.workout.last7.opens, 5)
  assert.equal(usage.workout.last30.opens, 10)
  assert.equal(usage.workout.today.aiCalls, 4)
  assert.equal(usage.workout.today.costUsd, 0.0025)
  assert.equal(usage.workout.last30.aiCalls, 5)
  assert.equal(usage.workout.last30.unknownCostCalls, 1)
  assert.equal(usage.workout.lastUsedAt, 1766420000000)
  assert.equal(usage.ski.lastUsedAt, null)
  assert.equal(usage.ski.last30.opens, 0)
})

test('every changelog entry says which app it belongs to', () => {
  const ids = new Set(APPS.map((app) => app.id))
  for (const entry of CHANGELOG) {
    assert.ok(entry.apps === 'all' || entry.apps.length > 0, entry.title)
    if (entry.apps !== 'all') {
      for (const id of entry.apps) assert.ok(ids.has(id), `${entry.title}: ${id}`)
    }
  }
  assert.ok(latestChangeFor('overview'))
  const mine = CHANGELOG.filter((entry) => entry.apps !== 'all' && entry.apps.includes('swing')).map((entry) => entry.date)
  assert.ok(mine.length)
  assert.equal(latestChangeFor('swing')?.date, mine.sort().at(-1))
})

test('overview formatting never invents numbers', () => {
  assert.equal(formatLastUsed(null), '尚无记录')
  assert.equal(formatCost(0), '$0')
  assert.equal(formatCost(0.00123), '$0.0012')
  assert.equal(formatCost(1.5), '$1.50')
})

test('rows sort by the chosen key, missing data last', () => {
  const row = (id: string, lastUsedAt: number | null, opens: number): OverviewRow => ({
    id: id as OverviewRow['id'],
    name: id,
    shortName: id,
    href: `/apps/${id}`,
    gradient: '',
    group: '更多',
    needsKeyboard: false,
    usage: {
      lastUsedAt,
      today: { opens: 0, aiCalls: 0, tokensIn: 0, tokensOut: 0, costUsd: 0, unknownCostCalls: 0 },
      last7: { opens: 0, aiCalls: 0, tokensIn: 0, tokensOut: 0, costUsd: 0, unknownCostCalls: 0 },
      last30: { opens, aiCalls: 0, tokensIn: 0, tokensOut: 0, costUsd: 0, unknownCostCalls: 0 },
    },
    latestUpdate: null,
  })
  const rows = [row('ski', null, 0), row('workout', 200, 1), row('story', 100, 9)]
  assert.deepEqual(sortRows(rows, 'recent', 'last30').map((r) => r.id), ['workout', 'story', 'ski'])
  assert.deepEqual(sortRows(rows, 'opens', 'last30').map((r) => r.id), ['story', 'workout', 'ski'])
})

test('date strings must be real calendar dates', async () => {
  const { isRealDate } = await import('../shared/lib/dateString')
  assert.equal(isRealDate('2026-12-22'), true)
  assert.equal(isRealDate('2026-02-31'), false)
  assert.equal(isRealDate('2026-13-01'), false)
  assert.equal(isRealDate('2024-02-29'), true)
  assert.equal(isRealDate('2026-02-29'), false)
})
