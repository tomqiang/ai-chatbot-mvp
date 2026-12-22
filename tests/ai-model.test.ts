import test from 'node:test'
import assert from 'node:assert/strict'
import { AsyncLocalStorage } from 'node:async_hooks'
import { chatParams, DEFAULT_MODEL, isRetiredModel, modelFromEnv } from '../shared/lib/aiModel'
import { estimateCostUsd } from '../shared/lib/aiUsage'

test('retired model names are recognised, current ones are not', () => {
  for (const m of ['gpt-5', 'gpt-5-2025-08-07', 'gpt-5-mini', 'gpt-4.1-mini', 'gpt-4o-mini', 'gpt-4o-2024-11-20', 'o3', 'o4-mini'])
    assert.equal(isRetiredModel(m), true, m)
  for (const m of ['gpt-6-luna', 'gpt-6.2-sol', 'gpt-5.6-sol', 'gpt-6-sol']) assert.equal(isRetiredModel(m), false, m)
})

test('a retired model in the settings falls back instead of breaking the feature', () => {
  process.env.X_MODEL = 'gpt-4.1-mini'
  assert.equal(modelFromEnv('X_MODEL'), DEFAULT_MODEL)
  process.env.X_MODEL = ' gpt-6.2-sol '
  assert.equal(modelFromEnv('X_MODEL'), 'gpt-6.2-sol')
  delete process.env.X_MODEL
  assert.equal(modelFromEnv('X_MODEL'), DEFAULT_MODEL)
})

test('temperature goes only with no reasoning, and max_tokens is never sent', () => {
  assert.deepEqual(chatParams('gpt-6-luna', 180, 0.8), { reasoning_effort: 'none', temperature: 0.8, max_completion_tokens: 180 })
  const other = chatParams('gpt-6.2-sol', 180, 0.8)
  assert.equal(other.temperature, undefined)
  assert.ok(other.max_completion_tokens > 180)
})

test('the default model has a price, so the overview can show a cost', () => {
  assert.ok(estimateCostUsd(DEFAULT_MODEL, 1_000_000, 1_000_000)! > 0)
})

test('the caller is remembered before the first await in takeAiCall', async () => {
  // Node 24+ does not hand a context entered after an await back to the caller.
  const src = await import('node:fs').then((fs) => fs.readFileSync(new URL('../shared/lib/aiLimit.ts', import.meta.url), 'utf8'))
  assert.match(src, /export function takeAiCall\([^)]*\): Promise<void> \{\s*rememberAiCaller\(user, use\)/)
  const store = new AsyncLocalStorage<string>()
  const enter = () => { store.enterWith('tom'); return Promise.resolve().then(() => {}) }
  await enter()
  assert.equal(store.getStore(), 'tom')
})
