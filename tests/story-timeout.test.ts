import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import type { AddressInfo } from 'node:net'

// A story request that outlives the route's 60 seconds is killed without
// releasing its lock, so it must give up in time and must not try again.
test('a slow or failing model is asked once and gives up at the deadline', async () => {
  let calls = 0, hang = true
  const server = http.createServer((_request, response) => {
    calls++
    if (hang) return // never answers
    response.writeHead(500, { 'content-type': 'application/json' }).end('{"error":{"message":"down"}}')
  })
  await new Promise<void>((done) => server.listen(0, done))
  process.env.OPENAI_BASE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`
  process.env.OPENAI_API_KEY = 'test'
  const { generateChapterBundle, generateSummaryUpToDay, STORY_AI_MS } = await import('../features/story/llm/openaiHelper')
  try {
    assert.ok(STORY_AI_MS <= 52_000, 'leaves time to save and unlock')
    const started = Date.now()
    await assert.rejects(generateChapterBundle('摘要', '过桥', undefined, false, { signal: AbortSignal.timeout(200) }))
    const days = [1, 2].map((day) => ({ day, userEvent: '过桥', storyText: '过桥' }))
    await assert.rejects(generateSummaryUpToDay(days, 2, undefined, AbortSignal.timeout(200)))
    assert.ok(Date.now() - started < 3000)
    assert.equal(calls, 2)
    hang = false
    await assert.rejects(generateChapterBundle('摘要', '过桥', undefined, false, {}))
    assert.equal(calls, 3)
  } finally {
    server.closeAllConnections()
    server.close()
  }
})
