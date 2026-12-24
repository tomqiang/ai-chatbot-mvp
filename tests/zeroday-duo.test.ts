import test from 'node:test'
import assert from 'node:assert/strict'
import { newGame, step } from '../features/zeroday/lib/game'
import { heavy, quick, takeHeavy, takeQuick } from '../features/zeroday/lib/duo'

const wire = <T,>(v: T): T => JSON.parse(JSON.stringify(v))

test('两份快照合起来就是整局，少了坏了都不收', () => {
  const g = newGame()
  for (let i = 0; i < 60; i++) step(g, 0.05, { dx: 1, dy: -1 })
  const other = newGame()
  assert.ok(takeQuick(other, wire(quick(g))) && takeHeavy(other, wire(heavy(g))))
  assert.deepEqual(other, g)
  const before = wire(other)
  for (const bad of [null, {}, { t: 1 }, 'x', { t: 3, agent: {}, aegis: {} }]) assert.equal(takeQuick(other, bad), false)
  for (const bad of [null, {}, { chat: [] }]) assert.equal(takeHeavy(other, bad), false)
  assert.deepEqual(wire(other), before)
})

test('快照里没有对话和情报内容，单条够小', () => {
  const text = JSON.stringify(quick(newGame()))
  assert.ok(!/secrets|badge/.test(text))
  assert.ok(text.length < 2000, String(text.length))
})

test('快照之间自己走的表不会被拨回去，差太多才重对', () => {
  const g = newGame()
  const s = { ...quick(newGame()), t: 10 }
  takeQuick(g, s)
  assert.equal(g.t, 10)
  g.t = 10.15
  takeQuick(g, { ...s, t: 10.1 })
  assert.equal(g.t, 10.15)
  g.t = 12
  takeQuick(g, { ...s, t: 10.2 })
  assert.equal(g.t, 10.2)
})
