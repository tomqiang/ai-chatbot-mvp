import test from 'node:test'
import assert from 'node:assert/strict'
import { storyKeys } from '../features/story/lib/scope'
import { accountKey } from '../shared/lib/accountClient'

test('story content, logs, locks and cleanup never share a namespace between accounts', () => {
  const keysFor = (owner: string) => {
    const k = storyKeys(owner)
    const resources = [
      k.active, k.index, k.meta('same'), k.state('same'), k.days('same'),
      k.entry('same', 1), k.logIndex, k.log('same'), k.createLock, k.writeLock('same'),
    ]
    assert(resources.every((key) => key.startsWith(k.prefix)))
    return [...resources, k.clearLock]
  }
  const a = 'a'.repeat(32)
  const b = 'b'.repeat(32)
  const first = new Set(keysFor(a))
  for (const key of keysFor(b)) {
    assert(!first.has(key))
    assert(!key.startsWith(storyKeys(a).prefix))
  }
  assert.throws(() => storyKeys(''))
  assert.throws(() => storyKeys('*'))
})

test('a shared browser never selects an unowned game or preference key', (t) => {
  const dataset: { account?: string } = {}
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { documentElement: { dataset } } })
  t.after(() => { Reflect.deleteProperty(globalThis, 'document') })
  assert.throws(() => accountKey('interrogation:v1'))
  for (const key of ['interrogation:v1', 'jp-tab', 'ski-gear', 'workout-summary-seen:2026-12-14']) {
    dataset.account = 'a'.repeat(32)
    const a = accountKey(key)
    dataset.account = 'b'.repeat(32)
    assert.notEqual(accountKey(key), a)
    assert.notEqual(accountKey(key), key)
  }
})
