import test from 'node:test'
import assert from 'node:assert/strict'
import { applyWords, mergeProgress, type Progress, type WordOp } from '../features/japanese/lib/sync'
import type { Card } from '../features/japanese/lib/srs'

const rewards = (xp: number, answers: number, day = '2026-12-22', streak = 1) => ({ xp, day, answers, shadows: 0, streak, best: streak })
const base: Progress = {
  learned: ['a', 'b'],
  listen: { a: { level: 1, at: 100 } },
  kana: { 'h:a': { score: 1, at: 100 }, 'h:i': { score: 1, at: 100 } } as Progress['kana'],
  rewards: rewards(80, 4),
  vocabNew: 20,
  vocabStar: ['v-x'],
}

test('answers given offline survive a refresh when the server has not moved', () => {
  const local: Progress = { ...base, kana: { ...base.kana, 'h:a': { score: 2, at: 200 } } as Progress['kana'], rewards: rewards(83, 5), learned: ['a', 'b', 'c'] }
  const merged = mergeProgress(base, local, structuredClone(base))
  assert.equal(merged.kana['h:a'].score, 2)
  assert.equal(merged.rewards?.xp, 83)
  assert.deepEqual(merged.learned, ['a', 'b', 'c'])
})

test('work from two devices is added together, never overwritten', () => {
  const local: Progress = { ...base, kana: { ...base.kana, 'h:a': { score: 2, at: 200 } } as Progress['kana'], rewards: rewards(83, 5), learned: ['b'], vocabStar: ['v-x', 'v-y'] }
  const server: Progress = {
    ...base,
    kana: { 'h:a': { score: 0, at: 150 }, 'h:i': { score: 3, at: 300 } } as Progress['kana'],
    rewards: rewards(90, 8),
    learned: ['a', 'b', 'd'],
    vocabNew: 30,
  }
  const m = mergeProgress(base, local, server)
  assert.equal(m.kana['h:a'].score, 2) // changed on both: the later one
  assert.equal(m.kana['h:i'].score, 3) // only the other device
  assert.deepEqual(m.rewards, { ...rewards(93, 9) })
  assert.deepEqual(m.learned, ['b', 'd']) // removed here, added there
  assert.deepEqual(m.vocabStar, ['v-x', 'v-y'])
  assert.equal(m.vocabNew, 30)
})

test('a new day here keeps its own count, and the plan that got further wins', () => {
  const plan = (day: string, cursor: number) => ({ day, number: 1, cursor, right: 0, earned: 0, previous: [], steps: [] }) as Progress['journey']
  const local = { ...base, rewards: rewards(81, 1, '2027-1-1', 2), journey: plan('2027-1-1', 3) }
  const server = { ...base, rewards: rewards(95, 9, '2026-12-31', 1), journey: plan('2026-12-31', 20) }
  const m = mergeProgress(base, local, server)
  assert.deepEqual([m.rewards?.xp, m.rewards?.answers, m.rewards?.day], [96, 1, '2027-1-1'])
  assert.equal(m.journey?.day, '2027-1-1')
  assert.equal(mergeProgress(base, { ...base, journey: plan('2026-12-22', 9) }, { ...base, journey: plan('2026-12-22', 4) }).journey?.cursor, 9)
})

test('unsaved words come back after a reload, but never replace a later review', () => {
  const card = (last: number): Card => ({ s: 1, d: 5, due: last + 1, last, first: 1, reps: 1, lapses: 0 })
  const op = (id: string, last?: number): WordOp => ({ id, card: last ? card(last) : undefined, rating: 3, at: last ?? 500, correction: false })
  const out = applyWords({ 'v-a': card(100), 'v-b': card(900), 'v-c': card(100) }, [op('v-a', 200), op('v-b', 200), op('v-c'), op('v-d', 300)])
  assert.deepEqual(Object.entries(out).map(([id, c]) => [id, c.last]), [['v-a', 200], ['v-b', 900], ['v-d', 300]])
})

test('retrying a save whose response was lost does not double rewards', () => {
  const local: Progress = { ...base, rewards: rewards(93, 9), learned: ['a', 'b', 'c'] }
  const merged = mergeProgress(base, local, structuredClone(local))
  assert.equal(merged.rewards?.xp, 93)
  assert.equal(merged.rewards?.answers, 9)
  assert.deepEqual(merged.learned, ['a', 'b', 'c'])
})
