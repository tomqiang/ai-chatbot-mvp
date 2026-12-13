import test from 'node:test'
import assert from 'node:assert/strict'
import { buildChapterBundlePrompt, getWorldStyle } from '../features/story/llm/openaiHelper'
import { getWorldById } from '../features/story/lib/worlds'
import { clearAllDataAction } from '../app/actions/clearAllData'

test('the allow-final checkbox reaches the prompt', () => {
  const off = buildChapterBundlePrompt('摘要', '今日事件', undefined, false)
  const on = buildChapterBundlePrompt('摘要', '今日事件', undefined, true)
  assert.match(off, /主任务不能结束，本章不得完成主任务/)
  assert.match(on, /可以完成主任务并给出结局/)
  assert.doesNotMatch(on, /本章不得完成主任务/)
})

test('non-fantasy worlds are not described as Tolkien-style fantasy', () => {
  const world = getWorldById('future_city')
  assert.ok(world)
  const style = getWorldStyle(world)
  assert.equal(style.genre, '未来城市科幻')
  const prompt = buildChapterBundlePrompt('摘要', '今日事件', undefined, false, world.promptSnippet, undefined, style)
  assert.doesNotMatch(prompt, /托尔金/)
})

test('middle earth keeps its original genre and tone', () => {
  assert.deepEqual(getWorldStyle(getWorldById('middle_earth')), { genre: '托尔金式高奇幻', tone: '史诗、温暖、克制' })
})

test('clear-all server action refuses a missing or wrong secret', async () => {
  const previous = process.env.ADMIN_CLEAR_SECRET
  process.env.ADMIN_CLEAR_SECRET = 'right-secret'
  try {
    for (const secret of [undefined, '', 'wrong-secret', 'right-secre']) {
      const result = await clearAllDataAction('DELETE', secret)
      assert.equal(result.ok, false)
      assert.equal(result.error, 'Invalid admin clear secret')
    }
  } finally {
    if (previous === undefined) delete process.env.ADMIN_CLEAR_SECRET
    else process.env.ADMIN_CLEAR_SECRET = previous
  }
})
