import test from 'node:test'
import assert from 'node:assert/strict'
import { listOldStories, takeOldStories } from '../features/story/lib/oldStories'

// A tiny in-memory stand-in for the Redis commands oldStories uses.
function fakeRedis() {
  const strings = new Map<string, string>()
  const hashes = new Map<string, Record<string, string>>()
  const zsets = new Map<string, Map<string, number>>()
  const tick = () => new Promise((resolve) => setTimeout(resolve, 1))
  const client = {
    strings,
    hashes,
    zsets,
    async mGet(keys: string[]) {
      await tick()
      return keys.map((key) => strings.get(key) ?? null)
    },
    async get(key: string) {
      await tick()
      return strings.get(key) ?? null
    },
    async set(key: string, value: string, options?: { NX?: boolean }) {
      await tick()
      if (options?.NX && strings.has(key)) return null
      strings.set(key, value)
      return 'OK'
    },
    async exists(key: string) {
      await tick()
      return strings.has(key) || hashes.has(key) || zsets.has(key) ? 1 : 0
    },
    async hGetAll(key: string) {
      await tick()
      return { ...(hashes.get(key) ?? {}) }
    },
    async zRangeWithScores(key: string) {
      await tick()
      return [...(zsets.get(key) ?? new Map())].map(([value, score]) => ({ value, score })).sort((a, b) => a.score - b.score)
    },
    async eval(_script: string, options: { keys: string[]; arguments: string[] }) {
      await tick()
      if (strings.get(options.keys[0]) === options.arguments[0]) strings.delete(options.keys[0])
      return 1
    },
    multi() {
      const ops: (() => unknown)[] = []
      const chain = {
        hGetAll(key: string) {
          ops.push(() => ({ ...(hashes.get(key) ?? {}) }))
          return chain
        },
        hSet(key: string, fields: Record<string, string>) {
          ops.push(() => hashes.set(key, { ...(hashes.get(key) ?? {}), ...fields }))
          return chain
        },
        zAdd(key: string, member: { score: number; value: string }) {
          ops.push(() => {
            const set = zsets.get(key) ?? new Map()
            set.set(member.value, member.score)
            zsets.set(key, set)
          })
          return chain
        },
        async exec() {
          await tick()
          return ops.map((op) => op())
        },
      }
      return chain
    },
  }
  return client
}

type Fake = ReturnType<typeof fakeRedis>
const asClient = (fake: Fake) => fake as never

function seed(fake: Fake) {
  fake.zsets.set('stories:index', new Map([['old-1', 100], ['old-2', 200]]))
  fake.hashes.set('story:meta:old-1', { storyId: 'stale-id', worldId: 'middle_earth', title: '旧故事一', lastDay: '2', createdAt: '2026-12-01T00:00:00Z' })
  fake.hashes.set('story:meta:old-2', { storyId: 'old-2', worldId: 'middle_earth', title: '旧故事二', lastDay: '1', createdAt: '2026-12-02T00:00:00Z' })
  fake.hashes.set('story:state:old-1', { day: '2', summary: '走到河边', worldId: 'middle_earth' })
  fake.zsets.set('story:index:old-1', new Map([['1', 1], ['2', 2]]))
  fake.hashes.set('story:entry:old-1:1', { day: '1', storyText: '第一章' })
  fake.hashes.set('story:entry:old-1:2', { day: '2', storyText: '第二章' })
}

const A = 'a'.repeat(32)
const B = 'b'.repeat(32)

test('the first account to take the old stories gets them whole, the other gets nothing', async () => {
  const fake = fakeRedis()
  seed(fake)
  assert.equal((await listOldStories(A, asClient(fake))).length, 2)
  assert.equal(await takeOldStories(A, asClient(fake)), 2)
  // Copied under A's library, meta id fixed, chapters and state included.
  assert.equal(fake.hashes.get(`library:${A}:meta:old-1`)?.storyId, 'old-1')
  assert.equal(fake.hashes.get(`library:${A}:entry:old-1:2`)?.storyText, '第二章')
  assert.equal(fake.hashes.get(`library:${A}:state:old-1`)?.summary, '走到河边')
  assert.equal(fake.zsets.get(`library:${A}:index`)?.size, 2)
  // Originals stay where they were.
  assert.equal(fake.hashes.get('story:meta:old-1')?.title, '旧故事一')
  // B can neither see nor take them now, and A taking again adds nothing.
  assert.deepEqual(await listOldStories(B, asClient(fake)), [])
  assert.equal(await takeOldStories(B, asClient(fake)), null)
  assert.equal(await takeOldStories(A, asClient(fake)), 0)
  assert.equal(fake.zsets.get(`library:${B}:index`), undefined)
})

test('two accounts taking at the same moment: only one wins', async () => {
  const fake = fakeRedis()
  seed(fake)
  const results = await Promise.all([takeOldStories(A, asClient(fake)), takeOldStories(B, asClient(fake))])
  assert.deepEqual(results.sort(), [2, null].sort())
})

test('the same account in two tabs copies once, not twice', async () => {
  const fake = fakeRedis()
  seed(fake)
  const results = await Promise.all([takeOldStories(A, asClient(fake)), takeOldStories(A, asClient(fake))])
  assert.deepEqual(results.sort(), [0, 2])
  assert.equal(fake.zsets.get(`library:${A}:index`)?.size, 2)
})

test('nothing waiting marks nothing as taken', async () => {
  const fake = fakeRedis()
  assert.equal(await takeOldStories(A, asClient(fake)), 0)
  assert.equal(fake.strings.has('stories:taken-by'), false)
  seed(fake)
  assert.equal(await takeOldStories(B, asClient(fake)), 2)
})
