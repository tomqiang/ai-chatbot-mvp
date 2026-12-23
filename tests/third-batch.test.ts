import test from 'node:test'
import assert from 'node:assert/strict'
import { describeStored, isRefused } from '../features/workout/lib/outbox'
import { packPending, unpackPending, type Pending } from '../features/workout/lib/pendingCard'

const card: Pending = {
  id: 'a', date: '2026-12-22', raw: '卧推 5x5', typed: '卧推 5x5', source: 'text', unparsed: null, images: [], touched: false,
  drafts: [{ key: 'k', sport: 'gym', gym: { exercise: '卧推', sets: [{ reps: 5, weight: 60 }], weightUnit: 'kg' } }],
}

test('only a record the server will never take is set aside', () => {
  for (const status of [400, 404, 413, 422]) assert.equal(isRefused(status), true, String(status))
  for (const status of [0, 401, 403, 408, 409, 429, 500, 503]) assert.equal(isRefused(status), false, String(status))
})

test('a stored record is described in one line, even when it is damaged', () => {
  assert.equal(describeStored(JSON.stringify({ date: '2026-12-20', raw: '深蹲 5x5', entries: [] })), '2026-12-20 深蹲 5x5')
  assert.equal(describeStored(JSON.stringify({ date: '2026-12-20', raw: '', entries: [{ sport: 'gym', gym: { exercise: '划船' } }, { sport: 'climb' }] })), '2026-12-20 划船、抱石')
  for (const bad of ['', 'null', '{', '{}', '{"entries":[null]}', '[]']) assert.equal(describeStored(bad), '内容读不出来', bad)
})

test('unsaved cards come back after a refresh, without pictures, for three days', () => {
  const now = Date.now()
  assert.deepEqual(unpackPending(packPending(card, now), now + 1000), { pending: card, lostImages: false })
  assert.equal(unpackPending(packPending(card, now), now + 4 * 86400000), null)
  const photo = packPending({ ...card, images: ['data:image/jpeg;base64,xx'], drafts: [{ key: 'c', sport: 'climb', climb: { problems: [] }, imageIndex: 0 }] }, now)
  assert.equal(photo.includes('base64'), false)
  assert.equal(unpackPending(photo, now)!.lostImages, true)
})

test('a damaged or older saved card is ignored', () => {
  for (const bad of [null, '', '{', '{}', '{"v":0}', JSON.stringify({ v: 1, at: Date.now(), pending: {} }), packPending({ ...card, drafts: [{ key: 'x', sport: 'gym' } as never] })])
    assert.equal(unpackPending(bad), null)
  const now = Date.now()
  // A future timestamp would otherwise never expire.
  assert.equal(unpackPending(packPending(card, now + 86_400_000), now), null)
  assert.ok(unpackPending(packPending(card, now + 60_000), now))
  assert.equal(unpackPending(JSON.stringify({ v: 1, at: now, pending: { ...card, id: 7 } }), now), null)
  assert.equal(unpackPending(JSON.stringify({ v: 1, at: now, pending: { ...card, drafts: 'x' } }), now), null)
})
