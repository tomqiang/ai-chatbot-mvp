import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { APPS, groupApps } from '../shared/apps'
import { ALIASES, searchApps } from '../shared/lib/appSearch'
import { GAMES, GAME_FILTERS, gameLine, gamesWith } from '../shared/gameInfo'
import { settledDays, lastLaDates } from '../shared/lib/aiUsage'

const files = (dir: string, end: RegExp): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? files(path, end) : end.test(name) ? [path] : []
  })

test('找 app：名字、英文、拼音、首字母、别名都找得到', () => {
  for (const app of APPS) {
    assert.ok(ALIASES[app.id], app.id)
    assert.equal(searchApps(app.shortName)[0].id, app.id, app.shortName)
    assert.equal(searchApps(app.name)[0].id, app.id, app.name)
    for (const word of ALIASES[app.id].split(' ')) assert.ok(searchApps(word).some((a) => a.id === app.id), `${app.id}: ${word}`)
  }
  const first = (q: string) => searchApps(q)[0]?.id
  assert.equal(first('llk'), 'lianliankan')
  assert.equal(first('riji'), 'adventure')
  assert.equal(first('SKI'), 'ski')
  assert.equal(first('ｓｋｉ'), 'ski')
  assert.equal(first('密室'), 'toyshop')
  assert.equal(first('泡泡堂'), 'animal-bomb-party')
  assert.deepEqual(searchApps('  '), [])
  assert.deepEqual(searchApps('没有这个'), [])
  // 一样合适时，最近用过的在前
  assert.equal(searchApps('高尔夫', ['swing'])[0].id, 'swing')
})

test('总览：过完的日子只读一次，今天和昨天每次都读', () => {
  const dates = lastLaDates(5, new Date('2026-12-22T17:00:00Z'))
  const day = JSON.stringify({ open: { ski: '1' }, ai: {} })
  const { days, missing } = settledDays(dates, { [dates[0]]: day, [dates[1]]: day, [dates[2]]: day, [dates[3]]: '{坏' })
  assert.deepEqual(missing, [dates[0], dates[1], dates[3], dates[4]])
  assert.deepEqual(days[dates[2]].open, { ski: '1' })
})

test('触屏上输入框至少 16px，页面可以双指放大', () => {
  assert.match(readFileSync('app/globals.css', 'utf8'), /pointer: coarse[\s\S]*font-size: max\(16px/)
  assert.doesNotMatch(readFileSync('app/layout.tsx', 'utf8'), /maximumScale|userScalable/)
})

test('页面里没有浏览器自带的提示框，白字不会淡到看不清', () => {
  for (const file of ['app', 'features', 'shared'].flatMap((dir) => files(dir, /\.tsx?$/))) {
    assert.doesNotMatch(readFileSync(file, 'utf8'), /(^|[^.\w])(window\.)?alert\(/m, file)
  }
  for (const file of ['app', 'features', 'shared'].flatMap((dir) => files(dir, /\.css$/))) {
    const faint = readFileSync(file, 'utf8').match(/^\s*color: rgba\(255, 255, 255, 0\.[1-3]\d*\)/m)
    assert.equal(faint, null, `${file}: ${faint?.[0]}`)
  }
})

test('挑游戏：游戏那一组每个都写了怎么玩，和「要键盘」的标记对得上', () => {
  const games = groupApps().find((g) => g.name === '游戏')!.apps
  for (const app of games) {
    const info = GAMES[app.id]
    assert.ok(info, app.id)
    assert.ok(info.solo || info.coop || info.versus, app.id)
    assert.equal(Boolean(app.needsKeyboard), !info.touch, app.id)
    // 两个人的游戏要说清楚是一台还是两台
    assert.equal(Boolean(info.coop || info.versus), Boolean(info.sameScreen || info.online), app.id)
    assert.match(gameLine(app.id), / · /)
  }
  for (const f of GAME_FILTERS) assert.ok(gamesWith(f.id).length > 0, f.id)
  assert.equal(gameLine('ski'), '')
})
