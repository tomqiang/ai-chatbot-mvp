import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { repeatOf } from '../features/story/lib/repeat'
import { writeChapter } from '../features/story/lib/writeChapter'
import { newestStory, parseRecentStory, storyLine } from '../features/story/lib/recentKey'
import { mergeMomentDraft, isMomentDraft } from '../features/adventure/draft'
import { scoreBox, type Score } from '../features/lianliankan/lib/unsent'

const answer = (status: number, body: unknown) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })

test('故事书：同一章再要一次，拿回写好的，不多写', () => {
  const latest = { day: 5, userEvent: '下雪了' }
  assert.equal(repeatOf(6, '下雪了', 5, latest), 'write') // 正常写下一章，哪怕事件一样
  assert.equal(repeatOf(5, '下雪了', 5, latest), 'saved') // 上次断线，其实写好了
  assert.equal(repeatOf(5, '放晴了', 5, latest), 'behind') // 别的设备写的第 5 章
  assert.equal(repeatOf(3, '下雪了', 5, latest), 'behind')
  assert.equal(repeatOf(1, '开头', 0, null), 'write')
  assert.equal(repeatOf(undefined, '下雪了', 5, latest), 'write') // 老页面
  assert.equal(repeatOf('5', '下雪了', 5, latest), 'write')
})

test('故事书：断线后等服务器写完，再拿回那一章', async () => {
  const replies = [
    () => Promise.reject(new TypeError('Load failed')),
    () => Promise.resolve(answer(409, { error: '上一章还在生成中，请稍等。', busy: true })),
    () => Promise.resolve(answer(200, { day: 5, storyText: '雪停了。' })),
  ]
  let lost = 0
  const chapter = await writeChapter({
    send: () => replies.shift()!(),
    onLost: () => lost++,
    onBehind: async () => assert.fail(),
    wait: async () => {},
  })
  assert.equal(chapter.day, 5)
  assert.equal(lost, 1)
})

test('故事书：没断线时别人正在写，直接说，不傻等；一直没网会停下来', async () => {
  let sent = 0
  const opts = { onLost: () => {}, onBehind: async () => {}, wait: async () => {} }
  await assert.rejects(
    writeChapter({ ...opts, send: async () => (sent++, answer(409, { error: '上一章还在生成中，请稍等。', busy: true })) }),
    /上一章还在生成中/
  )
  assert.equal(sent, 1)
  sent = 0
  await assert.rejects(writeChapter({ ...opts, send: async () => { sent++; throw new TypeError('x') } }), /不会多写一章/)
  assert.equal(sent, 4)
  await assert.rejects(writeChapter({ ...opts, send: async () => answer(504, '<html>') }), /504/)
  let refreshed = false
  await assert.rejects(
    writeChapter({ ...opts, onBehind: async () => { refreshed = true }, send: async () => answer(409, { error: '已经写到第 7 章了', behind: true }) }),
    /第 7 章了$/
  )
  assert.ok(refreshed)
})

test('首页的「继续上次的故事」用世界名认，坏数据当没有', () => {
  const story = (id: string, updatedAt: string) => ({ storyId: id, worldId: 'middle_earth', createdAt: updatedAt, updatedAt, lastDay: 3 })
  const recent = newestStory([story('a', '2026-12-01T00:00:00Z'), story('b', '2026-12-05T00:00:00Z'), story('c', 'bad')])
  assert.equal(recent?.storyId, 'b')
  assert.match(storyLine(recent!), / · 第 3 章$/)
  assert.doesNotMatch(storyLine(recent!), /未命名/)
  assert.match(storyLine({ ...recent!, chapter: '雪夜' }), /第 3 章 雪夜$/)
  assert.equal(newestStory([]), null)
  assert.deepEqual(parseRecentStory(JSON.stringify(recent)), recent)
  for (const bad of [null, '', '{', '[]', '{"storyId":""}', '{"storyId":"a","day":"3"}']) assert.equal(parseRecentStory(bad), null)
})

test('日记草稿：别处改过的那天，两边写的都留着', () => {
  const draft = { date: '2026-12-27', moment: '早上滑雪，下午睡觉', previous: '早上滑雪' }
  assert.ok(isMomentDraft(draft))
  assert.deepEqual(mergeMomentDraft(draft, { moment: '早上滑雪' }), { draft, merged: false })
  const golf = mergeMomentDraft(draft, { moment: '早上滑雪\n打了 18 洞', photoId: 'p' })
  assert.equal(golf.merged, true)
  assert.equal(golf.draft.moment, '早上滑雪\n打了 18 洞\n，下午睡觉')
  assert.equal(golf.draft.previous, '早上滑雪\n打了 18 洞')
  assert.equal(golf.draft.previousPhoto, 'p')
  // 那天在别处被删掉了：自己写的还在
  assert.equal(mergeMomentDraft(draft, { moment: '' }).draft.moment, draft.moment)
  // 合起来超过 1200 字就先保住草稿
  const long = { ...draft, moment: '长'.repeat(1190), previous: '' }
  assert.equal(mergeMomentDraft(long, { moment: '别处写的很长一句话啊啊啊' }).draft.moment, long.moment)
  assert.ok(!isMomentDraft({ date: 'x', moment: '', previous: '' }))
  assert.ok(!isMomentDraft(null))
})

test('连连看：没存上的成绩留着，下次一起补，坏的那条不卡住后面的', async () => {
  let shelf: Score[] | undefined
  let online = false
  const seen: number[] = []
  const make = () =>
    scoreBox<{ ok: number }>(
      { read: () => shelf, write: (list) => (shelf = list) },
      async (s) => {
        if (!online) throw new TypeError('offline')
        seen.push(s.left)
        return s.left < 0 ? { ok: false, status: 400, json: async () => ({ ok: 0 }) } : { ok: true, status: 200, json: async () => ({ ok: s.left }) }
      }
    )
  const score = (left: number): Score => ({ difficulty: 'easy', layout: 'full', left, used: 9 })
  const first = make()
  first.add(score(10))
  await assert.rejects(first.send())
  assert.equal(shelf?.length, 1)
  online = true
  const next = make() // 关掉再打开
  next.add(score(-1))
  next.add(score(30))
  const [a, b] = await Promise.all([next.send(), next.send()])
  assert.deepEqual(seen, [10, -1, 30])
  assert.deepEqual([a, b], [{ ok: 30 }, null])
  assert.equal(shelf, undefined)
})

test('public/ 里没有第二份一样的大文件', () => {
  const sizes = new Map<number, string>()
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name)
      const info = statSync(path)
      if (info.isDirectory()) walk(path)
      else if (info.size > 1_000_000) {
        const twin = sizes.get(info.size)
        if (twin) assert.ok(!readFileSync(twin).equals(readFileSync(path)), `${twin} 和 ${path} 一样`)
        sizes.set(info.size, path)
      }
    }
  }
  walk('public')
})

test('两个 Godot 游戏都指到同一份引擎，大小和页面里写的对得上', async () => {
  const config = require('../next.config.js')
  const redirects = await config.redirects()
  for (const game of ['animal-bomb-party', 'animal-gold-miners']) {
    const rule = redirects.find((r: { source: string }) => r.source === `/games/${game}/index.wasm`)
    assert.ok(rule, game)
    const size = Number(readFileSync(`public/games/${game}/index.html`, 'utf8').match(/"index\.wasm":(\d+)/)?.[1])
    assert.equal(statSync('public' + rule.destination).size, size)
  }
})
