import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { localResumes, pickResumes } from '../app/home/resume'
import { DEFAULT_PREFS, MAX_FAVORITES, clockAt, editHome, firstName, greeting, homeChanges, mergeHome, moved, parseChanges, parsePending, parsePrefs, serverTimes, toggled, unsent, type HomePrefs } from '../shared/lib/homePrefs'
import { APPS, groupApps, type AppInfo } from '../shared/apps'
import { addRecent, appAtPath, parseRecent } from '../shared/lib/recentApps'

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

test('no folder holds a single app, and every folder has a name', () => {
  assert.deepEqual(groupApps().map((g) => g.name), ['运动', '我们', '游戏', '学习和工具'])
  assert.ok(groupApps().every((g) => g.apps.length > 1))
})

test('pages inside an app count as that app', () => {
  assert.equal(appAtPath('/apps/workout/history')?.id, 'workout')
  assert.equal(appAtPath('/apps/ski')?.id, 'ski')
  assert.equal(appAtPath('/apps/skiing'), undefined)
  assert.equal(appAtPath('/'), undefined)
})

test('首页怎么摆：旧的、坏的都认得出来，全部应用藏不掉', () => {
  assert.deepEqual(parsePrefs(null), DEFAULT_PREFS)
  assert.deepEqual(parsePrefs([]), DEFAULT_PREFS)
  const p = parsePrefs({ favorites: ['ski', 'gone', 'ski', 'golf', 3], order: ['all', 'today', 'x'], hidden: ['all', 'today', 'x'], compact: 'yes', theme: 'toString' })
  assert.deepEqual(p.favorites, ['ski', 'golf'])
  assert.deepEqual(p.order, ['all', 'today', 'resume', 'favorites', 'recent'])
  assert.deepEqual(p.hidden, ['today'])
  assert.equal(p.compact, false)
  assert.equal(p.theme, 'night')
  assert.equal(parsePrefs({ favorites: APPS.map((a) => a.id) }).favorites.length, MAX_FAVORITES)
  assert.deepEqual(parsePrefs({ favorites: [] }).favorites, []) // 全拿掉也算数，不会又冒出来
  assert.deepEqual(parsePrefs(JSON.parse(JSON.stringify(DEFAULT_PREFS))), DEFAULT_PREFS)
  assert.deepEqual(moved(['a', 'b', 'c'], 0, 2), ['b', 'c', 'a'])
  assert.deepEqual(moved(['a', 'b'], 0, -1), ['a', 'b'])
  assert.deepEqual(toggled(['a'], 'a'), [])
})

test('两台设备分别换背景和排序，未编辑的字段不随请求发送', () => {
  const first = { ...DEFAULT_PREFS, favorites: moved(DEFAULT_PREFS.favorites, 0, 4) }
  const patch = homeChanges(DEFAULT_PREFS, { ...DEFAULT_PREFS, theme: 'pine' })
  assert.deepEqual(parseChanges(patch), { theme: 'pine' })
  assert.deepEqual({ ...first, ...parseChanges(patch) }, { ...first, theme: 'pine' })
  assert.deepEqual(parseChanges({ favorites: [], compact: false }), { favorites: [], compact: false })
  assert.deepEqual(parseChanges(DEFAULT_PREFS), DEFAULT_PREFS)
  for (const invalid of [[], {}, { unknown: true }, { theme: 'invalid' }, { favorites: ['gone'] }, { hidden: ['all'] }]) {
    assert.equal(parseChanges(invalid), undefined)
  }
})

test('恢复默认以后点撤销，回到原来的布置', () => {
  const mine: HomePrefs = { ...DEFAULT_PREFS, theme: 'pine', favorites: ['maze', 'golf'], hidden: ['recent'], compact: true }
  const reset = editHome(mine, undefined, DEFAULT_PREFS, 1000, true)!
  assert.deepEqual(reset.prefs, DEFAULT_PREFS)
  const shown = { ...mine, ...reset.prefs }
  // 还没存就撤销
  const early = editHome(shown, reset, mine, 1200)!
  assert.deepEqual(parsePrefs(mergeHome(mine, early.prefs, early.at)), mine)
  // 恢复默认已经存好了再撤销
  const stored = mergeHome(mine, reset.prefs, reset.at)
  assert.deepEqual(parsePrefs(stored), DEFAULT_PREFS)
  const late = editHome(shown, undefined, mine, 3000)!
  assert.deepEqual(parsePrefs(mergeHome(stored, late.prefs, late.at)), mine)
  assert.equal(editHome(mine, undefined, mine, 1), undefined)
  // 「撤销」是从点恢复之前的那次画面里调的：一定要跟最新的样子比，不能跟那次画面比
  assert.match(readFileSync('app/home/useHomePrefs.ts', 'utf8'), /editHome\(latest\.current,/)
})

test('没网时改的首页，联网后不盖掉别的设备后来改的', () => {
  const now = 1_800_000_000_000
  const hour = 3_600_000
  // 手机 3 小时前没网时换了背景和常用；电脑 1 小时前改了常用
  const phone = editHome(DEFAULT_PREFS, undefined, { theme: 'pine', favorites: ['maze'] }, now - 3 * hour)!
  const pc = editHome(DEFAULT_PREFS, undefined, { favorites: ['golf', 'ski'] }, now - hour)!
  const saved = mergeHome(null, pc.prefs, serverTimes(pc.prefs, pc.at, now - hour, now - hour))
  const kept = parsePending(JSON.parse(JSON.stringify(phone)))!
  const merged = mergeHome(saved, kept.prefs, serverTimes(kept.prefs, kept.at, now, now))
  assert.deepEqual(merged.favorites, ['golf', 'ski'])
  assert.equal(merged.theme, 'pine')

  // 手机上留的是「恢复默认」：电脑后来改的那项留着
  const reset = editHome(DEFAULT_PREFS, undefined, {}, now - 3 * hour, true)!
  assert.deepEqual(mergeHome(saved, reset.prefs, reset.at).favorites, ['golf', 'ski'])
  // 真的后改，就听后改的
  assert.deepEqual(mergeHome(saved, phone.prefs, { theme: now, favorites: now }).favorites, ['maze'])

  // 手机的钟快了一天，也不会显得更新
  const ahead = { favorites: phone.at.favorites! + 24 * hour }
  assert.equal(serverTimes({ favorites: ['maze'] }, ahead, now + 24 * hour, now).favorites, now - 3 * hour)
  assert.equal(serverTimes({ theme: 'pine' }, { theme: now + 9 }, now, now).theme, now)
  // 网慢几秒不动时间，不然接着改的会输给前一次
  assert.equal(serverTimes({ theme: 'pine' }, { theme: now - 5000 }, now - 5000, now).theme, now - 5000)
  // 更新前就开着的页面没带时间，当作刚改的；更新前留在本机的算最早的
  assert.equal(serverTimes({ theme: 'pine' }, undefined, undefined, now).theme, now)
  assert.deepEqual(parsePending({ prefs: { theme: 'pine' } }), { prefs: { theme: 'pine' }, at: { theme: 0 } })
  assert.equal(serverTimes({ theme: 'pine' }, { theme: 0 }, now, now).theme, 0)
  assert.equal(parsePending({ prefs: null }), undefined)
  assert.equal(parsePending(undefined), undefined)
})

test('送的途中又改了：只留下没送到的那几项', () => {
  const sent = editHome(DEFAULT_PREFS, undefined, { theme: 'pine', compact: true }, 1)!
  assert.equal(unsent(sent, sent), undefined)
  const more = editHome({ ...DEFAULT_PREFS, ...sent.prefs }, sent, { theme: 'dusk' }, 2)!
  assert.deepEqual(unsent(more, sent), { prefs: { theme: 'dusk' }, at: { theme: 2 } })
})

test('问候和日期按时区来，名字只叫名', () => {
  const now = new Date('2026-12-28T04:30:00Z')
  assert.deepEqual(clockAt(now, 'America/Los_Angeles'), { hello: '晚上好', date: '12月27日 星期日' })
  assert.equal(clockAt(new Date('2026-12-28T08:00:00Z'), 'America/Los_Angeles').hello, '夜深了')
  assert.deepEqual([4, 5, 11, 13, 18, 23].map(greeting), ['夜深了', '早上好', '中午好', '下午好', '晚上好', '晚上好'])
  assert.equal(firstName(' Sam  Example '), 'Sam')
  assert.equal(firstName(undefined), '')
})

test('继续上次：只说真的没做完的，点过不提的不再出现，变了才回来', () => {
  const now = new Date('2026-12-28T20:00:00Z')
  const box: Record<string, unknown> = {
    'golf-draft:me': { id: 'r1', name: '海边球场', playing: true, card: [{ score: 4 }, { score: 5 }, { score: null }] },
    'diary-draft:me': { date: '2026-12-28', moment: '写到一半', previous: '' },
    'jp-today:me': { day: '2026-12-27', cursor: 3, total: 12 }, // 昨天的不算
    'toyshop:v1:me': { state: { out: false, v: 4, seed: 9 }, who: 0 },
    'interrogation:v1:me': { game: { status: 'failed', turn: 10 } }, // 结束了的不算
    'wk-pending:me': { at: now.getTime() - 9 * 86400000, pending: { id: 'x', drafts: [{}] } }, // 过期的卡片
    'workout-live-v2:other': { startedAt: 1, exercises: [] }, // 别人的
    'website-lab:me': 'broken',
  }
  const local = localResumes('me', (k) => box[k], now, '2026-12-28')
  assert.deepEqual(local.map((r) => r.href), ['/apps/golf#play', '/apps/adventure#memory', '/apps/toyshop#go'])
  assert.match(local[0].text, /记了 2 个洞/)
  const story = { id: 'story', app: 'story' as const, text: '', href: '/apps/story/s1', go: '接着写', mark: 's1-5' }
  assert.deepEqual(pickResumes(local, story, {}).map((r) => r.id), ['golf', 'adventure', 'story'])
  assert.deepEqual(pickResumes(local, story, { golf: local[0].mark, story: 's1-4' }).map((r) => r.id), ['adventure', 'story', 'toyshop'])
  assert.deepEqual(localResumes('me', () => { throw new Error('存储关了') }, now, '2026-12-28'), [])
  // 草稿刚开、什么都没填：不算没做完
  assert.deepEqual(localResumes('me', (k) => (k === 'golf-draft:me' ? { id: 'r', card: [{ score: null }] } : undefined), now, '2026-12-28'), [])
})

test('首页不加载 AI，也不在前端碰数据库', () => {
  for (const f of ['Home', 'Library', 'ResumeList', 'Customize']) {
    const code = readFileSync(`app/home/${f}.tsx`, 'utf8')
    assert.ok(!/openai|redis|homeStore/i.test(code), f)
  }
})
