import test from 'node:test'
import assert from 'node:assert/strict'
import { APPS, groupApps, type AppInfo } from '../shared/apps'
import { addRecent, appAtPath, parseRecent, recentRow } from '../shared/lib/recentApps'

const ME = 'a'.repeat(32)
const OTHER = 'b'.repeat(32)

test('every app is in exactly one home page group, and a new one lands in the last', () => {
  const ids = groupApps().flatMap((group) => group.apps.map((app) => app.id))
  assert.deepEqual([...ids].sort(), APPS.map((app) => app.id).sort())
  const extra = { ...APPS[0], id: 'brand-new' } as unknown as AppInfo
  assert.equal(groupApps([...APPS, extra]).at(-1)!.apps.at(-1), extra)
})

test('the app opened last comes first, once, and the list stays short', () => {
  let value: string | undefined
  for (const app of APPS) value = addRecent(value, ME, app.id)
  value = addRecent(value, ME, 'story')
  const recent = parseRecent(value, ME)
  assert.equal(recent[0], 'story')
  assert.equal(recent.length, 6)
  assert.equal(new Set(recent).size, 6)
})

test('another account, a removed app or a broken cookie shows nothing of it', () => {
  const value = addRecent(undefined, ME, 'ski')
  assert.deepEqual(parseRecent(value, OTHER), [])
  assert.deepEqual(parseRecent(value, ''), [])
  assert.deepEqual(parseRecent(addRecent(value, OTHER, 'story'), OTHER), ['story'])
  assert.deepEqual(parseRecent(ME.slice(0, 12) + '.gone.ski.ski.<b>', ME), ['ski'])
  assert.deepEqual(parseRecent('garbage', ME), [])
})

test('the row is called 最近用过 only when a phone would show nothing but opened apps', () => {
  assert.deepEqual([recentRow([]).title, recentRow([]).ids.length], ['常用', 6])
  assert.equal(recentRow(['decider', 'ski', 'story']).title, '常用')
  const row = recentRow(['decider', 'ski', 'story', 'swing'])
  assert.equal(row.title, '最近用过')
  assert.deepEqual(row.ids.slice(0, 4), ['decider', 'ski', 'story', 'swing'])
  assert.equal(new Set(row.ids).size, 6)
})

test('pages inside an app count as that app', () => {
  assert.equal(appAtPath('/apps/workout/history')?.id, 'workout')
  assert.equal(appAtPath('/apps/ski')?.id, 'ski')
  assert.equal(appAtPath('/apps/skiing'), undefined)
  assert.equal(appAtPath('/'), undefined)
})
