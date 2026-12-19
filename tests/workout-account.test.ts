import test from 'node:test'
import assert from 'node:assert/strict'
import { api, get, peek } from '../features/workout/components/client'
import { pickToday } from '../features/workout/lib/pick'

test('switching accounts drops template results, including late responses from the first account', async (t) => {
  let owner = 'first'
  const url = '/api/workout/training?view=routines'
  let finish!: (response: Response) => void
  const delayed = new Promise<Response>((resolve) => { finish = resolve })
  Object.defineProperty(globalThis, 'window', { configurable: true, value: {} })
  t.after(() => { Reflect.deleteProperty(globalThis, 'window') })
  t.mock.method(globalThis, 'fetch', async (path: string, init: RequestInit) => {
    if (path.endsWith('/settings')) return Response.json({ owner })
    assert.equal(new Headers(init.headers).get('x-workout-owner'), owner)
    return path === url ? Response.json([owner]) : delayed
  })
  await api.settings()
  await get(url)
  assert.deepEqual(peek(url), ['first'])
  const late = get(url + '&pending')
  owner = 'second'
  await api.settings()
  assert.equal(peek(url), undefined)
  finish(Response.json(['first']))
  await assert.rejects(late, /账号已切换/)
  assert.equal(peek(url + '&pending'), undefined)
  await get(url)
  assert.deepEqual(peek(url), ['second'])
})

test('a first workout asks for weights instead of prescribing bodyweight bench press', () => {
  const pick = pickToday([], { weightUnit: 'lb', distanceUnit: 'yd', exercises: [], gyms: [] }, '2026-12-17')
  assert.ok(pick.moves.some((move) => move.name === '卧推'))
  assert.ok(pick.moves.every((move) => move.chooseWeight && move.weight === null))
})
