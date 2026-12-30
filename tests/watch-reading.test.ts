import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import * as React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { ClubTrend, Detail, Page } from '../features/watch/details'
import { clubOf, dropped, extended, failed, failedWords, loaded, nothing, problemOf, started, waited } from '../features/watch/reading'
import { meanHand } from '../features/watch/report'

const one = (id: string, at: number) => ({ id, started: at, sport: 'golf' }) as Detail
const page = (ids: [string, number][], next: string | null = null, clubs?: ClubTrend[]): Page => ({ sessions: ids.map((x) => one(...x)), older: [], total: ids.length, next, clubs })
const ids = (r: { page?: Page }) => r.page?.sessions.map((x) => x.id)

test('读得慢才说在读；确实没有和读不出来分得开', () => {
  assert.equal(started(nothing).slow, false)
  assert.equal(waited(started(nothing)).slow, true)
  assert.equal(waited(nothing).slow, false)
  const empty = loaded(started(nothing), page([]), 1)
  assert.equal(empty.problem, undefined); assert.deepEqual(ids(empty), [])
  const broken = failed(started(nothing), 'server')
  assert.equal(broken.page, undefined)
  assert.equal(failedWords(broken, ''), '网站暂时读不出来，手表记录没有丢。')
  assert.equal(failedWords(empty, ''), '')
})
test('失败留着上次读到的，登录失效就收起来，恢复后说明消失', () => {
  const good = loaded(nothing, page([['a', 2]]), 1000)
  const off = failed(started(good), 'offline')
  assert.deepEqual(ids(off), ['a']); assert.equal(off.at, 1000)
  assert.equal(failedWords(off, '14:05'), '没连上网，下面是 14:05 读到的。')
  const out = failed(started(off), 'login')
  assert.equal(out.page, undefined); assert.equal(out.at, undefined)
  assert.match(failedWords(out, '14:05'), /重新登录/)
  assert.equal(loaded(started(off), page([['b', 3], ['a', 2]]), 2000).problem, undefined)
})
test('断网、超时和网站出错分得清', () => {
  assert.equal(problemOf(new TypeError('Failed to fetch')), 'offline')
  assert.equal(problemOf(new Error('503'), false), 'offline')
  assert.equal(problemOf(new Error('503')), 'server')
  assert.equal(problemOf(new DOMException('', 'AbortError')), 'timeout')
})
test('翻出来的旧场次，刷新后还在；删掉的那场走势里也没有', () => {
  const first = loaded(nothing, page([['d', 4], ['c', 3]], '3|c'), 1)
  const more = extended(started(first), page([['c', 3], ['b', 2], ['a', 1]]))
  assert.deepEqual(ids(more), ['d', 'c', 'b', 'a']); assert.equal(more.page!.next, null)
  const again = loaded(started(more), page([['e', 5], ['d', 4]], '4|d'), 2)
  assert.deepEqual(ids(again), ['e', 'd', 'c', 'b', 'a']); assert.equal(again.page!.next, null)
  // 中间隔了很多新的：接不上，就从头来。
  assert.deepEqual(ids(loaded(started(more), page([['z', 90], ['y', 80]], '80|y'), 2)), ['z', 'y'])
  const trend = [{ club: '7号铁', points: [{ id: 'd', day: '2026-12-29', hand: 6, count: 12 }] }]
  const r = dropped(loaded(nothing, page([['d', 4]], null, trend), 1), 'd')
  assert.deepEqual([ids(r), r.page!.total, r.page!.clubs], [[], 0, []])
})
test('平均手速只算可靠的读数，满 10 球才给', () => {
  const balls = (n: number, hand: number) => Array.from({ length: n }, () => ({ hand }))
  assert.equal(meanHand(balls(9, 7)), null)
  assert.deepEqual(meanHand([...balls(10, 7), ...balls(3, 0.2), ...balls(2, 19), {}]), { hand: 7, count: 10 })
})
test('走势先看场数最多的杆，一场时说清还差什么', async () => {
  createRequire(__filename).extensions['.css'] = (module) => void (module.exports = {})
  Object.assign(globalThis, { React })
  const { ClubSpeeds } = await import('../features/watch/components/ClubSpeeds')
  const point = (id: string, day: string, hand: number) => ({ id, day, hand, count: 20 })
  const clubs = [{ club: '7号铁', points: [point('a', '2026-11-02', 6), point('b', '2026-12-29', 7)] }, { club: '1号木', points: [point('b', '2026-12-29', 9)] }]
  assert.equal(clubOf(clubs, null)?.club, '7号铁'); assert.equal(clubOf(clubs, '1号木')?.club, '1号木'); assert.equal(clubOf(clubs, '推杆')?.club, '7号铁')
  assert.equal(clubOf([], null), undefined)
  const html = renderToStaticMarkup(React.createElement(ClubSpeeds, { clubs }))
  assert.match(html, /12 月 29 日约 <b>25\.2<\/b> 公里\/时，20 球有读数。共 2 场 40 球。/); assert.match(html, /aria-pressed="true">7号铁/); assert.doesNotMatch(html, /NaN/)
  const single = renderToStaticMarkup(React.createElement(ClubSpeeds, { clubs: clubs.slice(1) }))
  assert.match(single, /再打一场满 10 球的/); assert.doesNotMatch(single, /polyline|NaN/)
  assert.equal(renderToStaticMarkup(React.createElement(ClubSpeeds, { clubs: [] })), '')
})
