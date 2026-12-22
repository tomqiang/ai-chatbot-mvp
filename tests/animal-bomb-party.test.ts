import test from 'node:test'
import assert from 'node:assert/strict'
import { applyEvent, emptyStats, GameEvent } from '../features/animal-bomb-party/lib/storage'

test('campaign keeps the best score only', () => {
  let stats = applyEvent(emptyStats(), { type: 'campaign', score: 900 }, 1)
  stats = applyEvent(stats, { type: 'campaign', score: 300 }, 2)
  assert.equal(stats.bestScore, 900)
  assert.equal(stats.updatedAt, 2)
})

test('versus counts matches, wins per character and games against the computer', () => {
  let stats = applyEvent(emptyStats(), GameEvent.parse({ type: 'versus', winner: 'yier' }))
  stats = applyEvent(stats, GameEvent.parse({ type: 'versus', winner: 'bubu', vsComputer: true, winnerIsComputer: true }))
  stats = applyEvent(stats, GameEvent.parse({ type: 'versus', winner: 'yier', vsComputer: true }))
  assert.equal(stats.matches, 3)
  assert.deepEqual(stats.wins, { yier: 2, bubu: 1 })
  assert.deepEqual(stats.vsComputer, { played: 2, won: 1 })
})

test('rejects unknown characters and negative scores', () => {
  assert.throws(() => GameEvent.parse({ type: 'versus', winner: 'panda' }))
  assert.throws(() => GameEvent.parse({ type: 'campaign', score: -1 }))
})
