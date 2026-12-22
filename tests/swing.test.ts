import test from 'node:test'
import assert from 'node:assert/strict'
import { applyChange, LogChange, Session } from '../features/swing/lib/storage'

const swing = { at: 2.1, fixed: false, tempo: 3, back: 0.9, down: 0.3, riseTop: 6.2, headTop: 4, riseImpact: 2, headTravel: 12, hipTop: 5, chestTop: 7, doubt: false }
const session = (id: string, date: string, riseTop = 6.2): Session => ({ id, date, club: '7号铁', view: 'face', note: '', swings: [{ ...swing, riseTop }] })

test('saving again replaces the session, newest day first', () => {
  let log = applyChange({ sessions: [] }, { action: 'save', session: session('aaaaaaaa', '2026-12-20') })
  log = applyChange(log, { action: 'save', session: session('bbbbbbbb', '2026-12-22') })
  log = applyChange(log, { action: 'save', session: session('aaaaaaaa', '2026-12-20', 1) })
  assert.deepEqual(log.sessions.map((s) => [s.id, s.swings[0].riseTop]), [['bbbbbbbb', 6.2], ['aaaaaaaa', 1]])
  assert.deepEqual(applyChange(log, { action: 'remove', id: 'bbbbbbbb' }).sessions.map((s) => s.id), ['aaaaaaaa'])
})

test('only numbers get in', () => {
  assert.equal(LogChange.safeParse({ action: 'save', session: session('aaaaaaaa', '2026-12-20') }).success, true)
  const kept = LogChange.parse({ action: 'save', session: { ...session('aaaaaaaa', '2026-12-20'), video: 'data:video/mp4;base64,AAAA' } })
  assert.equal(JSON.stringify(kept).includes('video'), false)
  assert.equal(LogChange.safeParse({ action: 'save', session: { ...session('aaaaaaaa', '12/20'), swings: [] } }).success, false)
})

test('"usual" compares the same club and camera side, from other sessions', async () => {
  const { usual, sentence, pct } = await import('../public/swing/format.mjs')
  const log = [session('aaaaaaaa', '2026-12-20', 2), session('bbbbbbbb', '2026-12-21', 4), session('cccccccc', '2026-12-22', 6), { ...session('dddddddd', '2026-12-22', 50), view: 'side' as const }]
  assert.deepEqual(usual(log, { id: 'x', club: '7号铁', view: 'face' }), { value: 4, count: 3 })
  assert.equal(usual(log, { id: 'aaaaaaaa', club: '7号铁', view: 'face' }), null)
  assert.match(sentence({ bodyRiseTop: 7 }, 'top', { value: 4 }), /更高/)
  assert.equal(pct(-0.01), '0.0%')
})

// A drawn-up swing: still for a second, hands start back at 1.0, top at 1.9, ball at 2.2.
const frames = (legs: number, chest: number, shake = 0) => Array.from({ length: 90 }, (_, i) => {
  const t = i / 30, up = Math.min(1, Math.max(0, (t - 1) / 0.9)), hand = t < 1.9 ? 0.6 - 0.35 * up : 0.25 + Math.min(1, (t - 1.9) / 0.3) * 0.35
  const p = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 1 }))
  const set = (a: number, b: number, y: number) => { p[a] = { x: 0.45, y, visibility: 1 }; p[b] = { x: 0.55, y, visibility: 1 } }
  p[0].y = 0.2 - chest * up; set(11, 12, 0.3 - chest * up); set(23, 24, 0.6 - legs * up); set(15, 16, hand); set(27, 28, 0.9 - shake * up)
  return { t, p, poseCount: 1 }
})

test('the start is where the hands leave, not where they are already up', async () => {
  const { startOfSwing, extras, source } = await import('../public/swing/extra.mjs')
  const start = startOfSwing(frames(0.02, 0.02), 1.3, 0.56)
  assert.ok(start >= 0.95 && start <= 1.12, String(start))
  const m = { address: 1, top: 1.9, impact: 2.2 }
  assert.match(source(extras(frames(0.03, 0.03), m, 0.56)), /腿伸直/)
  assert.match(source(extras(frames(0, 0.03), m, 0.56)), /上身/)
  assert.equal(extras(frames(0.02, 0.02), m, 0.56).moved, false)
  assert.equal(extras(frames(0.02, 0.02, 0.05), m, 0.56).moved, true)
})
