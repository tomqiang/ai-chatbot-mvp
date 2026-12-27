import test from 'node:test'
import assert from 'node:assert/strict'
import { Round } from '../features/golf/lib/schema'
import { addDays, planDay } from '../features/ski/lib/pass'
import { changeText, reminders, seasonName, seasonOf, seasons, seasonStats, THIS_SEASON } from '../features/ski/lib/season'
import { quickSkills, skillFacts, skillsFor, SKILL_STATES } from '../features/ski/lib/skills'
import { applyLogChange, LogChange, SkiDay, SkiError, SkiLog, viewOf } from '../features/ski/lib/storage'
import { skiWorkoutBody } from '../features/ski/lib/workoutSync'
import type { Entry } from '../features/workout/lib/schema'
import { DEFAULT_SETTINGS } from '../features/workout/lib/storage'
import { assemble, contextOf, type Everything } from '../features/sports/lib/load'
import { dayOptions, NO_WEATHER, type Weather } from '../features/sports/lib/recommendations'
import { Profile } from '../features/sports/lib/schema'
import { readData, type SportsData } from '../features/sports/lib/storage'
import { versus } from '../features/sports/lib/versus'

let n = 0
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`
const TODAY = '2026-12-27'
const log = (more: object = {}) => SkiLog.parse(more)
type Edit = Parameters<typeof applyLogChange>[1]
const edit = (l: SkiLog, change: object) => applyLogChange(l, LogChange.parse(change) as Edit, uuid())
const day = (date: string, more: object = {}): SkiDay => SkiDay.parse({ date, ...more })

// ---- 日记 ----
test('an old ski day still reads, and adding the new fields keeps what was there', () => {
  const old = log({ days: [{ date: '2026-12-22', note: '人少', area: 'west', minutes: 180, workoutId: 'e1' }], settings: { passPrice: 400, origin: 'Seattle, WA' } })
  assert.deepEqual([old.settings.board, old.skills], ['ski', {}])
  const a = edit(old, { action: 'add', date: '2026-12-22', area: 'west', minutes: 180, note: '人少', more: { snow: ['powder'], legs: 4, skills: ['edge'], next: '膝盖再弯一点' } })
  assert.deepEqual([a.days[0].workoutId, a.days[0].legs, a.days[0].snow, a.days[0].owed], ['e1', 4, ['powder'], true])
  // 旧版页面发来的、没带新字段的，不会把它们清掉
  const b = edit(a, { action: 'add', date: '2026-12-22', area: 'central', minutes: 240, note: '' })
  assert.deepEqual([b.days.length, b.days[0].minutes, b.days[0].legs, b.days[0].next], [1, 240, 4, '膝盖再弯一点'])
  // 自己清掉的就是清掉了
  assert.equal(edit(b, { action: 'add', date: '2026-12-22', more: { legs: null } }).days[0].legs, null)
})

test('only sensible values are taken', () => {
  const bad = (more: object) => LogChange.safeParse({ action: 'add', date: TODAY, more }).success
  assert.equal(bad({ legs: 6 }), false)
  assert.equal(bad({ terrain: ['lava'] }), false)
  assert.equal(bad({ runs: -1 }), false)
  assert.equal(bad({}), true)
  assert.equal(LogChange.safeParse({ action: 'photo', date: TODAY, id: uuid(), image: 'data:image/png;base64,AA' }).success, false)
})

test('a reminder stays until it is ticked, and a new wording starts again', () => {
  let l = edit(log(), { action: 'add', date: '2026-12-22', more: { next: '重心往前' } })
  assert.deepEqual(reminders(l.days).map((d) => d.next), ['重心往前'])
  l = edit(l, { action: 'next', date: '2026-12-22', done: true })
  assert.deepEqual(reminders(l.days), [])
  assert.equal(edit(l, { action: 'add', date: '2026-12-22', more: { next: '重心往前' } }).days[0].nextDone, true)
  assert.equal(reminders(edit(l, { action: 'add', date: '2026-12-22', more: { next: '看远一点' } }).days).length, 1)
})

test('photos reach the page as addresses only the owner can open, never as storage links', () => {
  const view = viewOf(log({ days: [{ date: TODAY, photos: [{ id: uuid(), photo: { url: 'https://secret.example/x', pathname: 'x' } }] }] }))
  assert.ok(!JSON.stringify(view).includes('secret'))
  assert.match(view.days[0].photos![0].src, /^\/api\/ski\/photo\/2026-12-27\//)
})

test('the workout log keeps the same short entry as before', () => {
  assert.deepEqual(skiWorkoutBody('west', 180, '人少'), { sport: 'gym', gym: { exercise: '滑雪', sets: [], weightUnit: 'lb', session: true }, minutes: 180, note: 'The Summit · Summit West · 人少' })
})

// ---- 技能 ----
test('a skill only moves when the skier says so', () => {
  const many = log({ days: Array.from({ length: 30 }, (_, i) => day(addDays('2026-12-20', i), { skills: ['parallel'] })) })
  assert.equal(many.skills.parallel, undefined) // 练了 30 天也不自动升级
  assert.deepEqual(skillFacts('parallel', many.days), { days: 30, first: '2026-12-20', last: '2027-01-18' })
  let l = edit(many, { action: 'skill', id: 'parallel', date: '2026-12-20', state: 'learning' })
  l = edit(l, { action: 'skill', id: 'parallel', date: '2026-12-26', state: 'can' })
  l = edit(l, { action: 'skill', id: 'parallel', date: '2026-12-26', state: 'steady' }) // 同一天改两次只留最后的
  l = edit(l, { action: 'skill', id: 'parallel', date: '2026-12-27', note: '左转更稳' })
  assert.deepEqual(l.skills.parallel.history, [{ date: '2026-12-20', state: 'learning' }, { date: '2026-12-26', state: 'steady' }])
  assert.deepEqual([l.skills.parallel.state, l.skills.parallel.note], ['steady', '左转更稳'])
  assert.throws(() => edit(l, { action: 'skill', id: 'flying', date: TODAY, state: 'can' }), SkiError)
})

test('skiing and snowboarding have their own lists, and own skills can be added and removed', () => {
  const ids = (b: 'ski' | 'snowboard') => skillsFor(b, {}).map((s) => s.id)
  assert.equal(ids('ski').filter((x) => ids('snowboard').includes(x)).length, 0)
  assert.equal(ids('ski').length, 15)
  const id = uuid()
  let l = edit(log(), { action: 'add-skill', id, name: '侧滑', board: 'ski' })
  l = edit(l, { action: 'add-skill', id, name: '侧滑', board: 'ski' }) // 重发一次
  assert.deepEqual([skillsFor('ski', l.skills).length, skillsFor('snowboard', l.skills).length], [16, 15])
  l = edit(l, { action: 'add', date: TODAY, more: { skills: [id, 'edge'] } })
  l = edit(l, { action: 'drop-skill', id })
  assert.deepEqual([l.days[0].skills, l.skills[id]], [['edge'], undefined])
  assert.equal(SKILL_STATES.length, 5)
})

test('the quick list puts wanted skills first, then recent ones', () => {
  let l = edit(log(), { action: 'skill', id: 'mogul', date: TODAY, goal: true })
  l = edit(l, { action: 'add', date: TODAY, more: { skills: ['powder'] } })
  assert.deepEqual(quickSkills('ski', l.skills, l.days).slice(0, 2).map((s) => s.id), ['mogul', 'powder'])
})

// ---- 雪季 ----
test('a season runs from summer to summer and never fills in missing hours', () => {
  assert.deepEqual([seasonOf('2026-06-30'), seasonOf('2026-07-01'), seasonOf('2027-04-01')], [2025, 2026, 2026])
  assert.equal(seasonName(1999), '1999–00')
  const l = log({
    settings: { passPrice: 400 },
    days: [day('2025-12-30', { minutes: 60 }), day('2026-12-22', { minutes: 180, enjoy: 5, snow: ['powder'], area: 'west', skills: ['edge'] }), day('2026-12-26', { enjoy: 3, snow: ['ice'], area: 'west' }), day('2027-01-05', { minutes: 120, enjoy: 5, snow: ['powder'], runs: 9 })],
    skills: { edge: { state: 'can', history: [{ date: '2026-02-01', state: 'learning' }, { date: '2026-12-22', state: 'can' }] }, pole: { state: 'learning', history: [{ date: '2026-01-01', state: 'learning' }] } },
  })
  const s = seasonStats(l, THIS_SEASON)
  assert.deepEqual([s.days, s.minutes, s.timed, s.perDay, s.perHour], [3, 300, 2, 133, null])
  assert.deepEqual(s.areas, [{ name: 'Summit West', days: 2 }])
  assert.deepEqual(s.snow, [{ name: '粉雪', days: 2, enjoy: 5 }]) // 只有一天的冰不拿来比
  assert.deepEqual(s.best.map((d) => d.date), ['2026-12-22', '2027-01-05'])
  assert.deepEqual(s.changes.map(changeText), ['换刃从「正在学习」到「可以完成」'])
  assert.deepEqual(s.months.filter((m) => m.days).map((m) => [m.month, m.days]), [[12, 2], [1, 1]])
  const before = seasonStats(l, 2025)
  assert.deepEqual([before.days, before.perDay], [1, null]) // 去年的雪票价不知道
  assert.deepEqual(seasons(l.days), [2026, 2025])
  assert.equal(seasonStats(log(), THIS_SEASON).enjoy, null)
})
test('every hour logged gives a cost per hour', () => {
  assert.equal(seasonStats(log({ settings: { passPrice: 300 }, days: [day('2026-12-22', { minutes: 300 })] }), THIS_SEASON).perHour, 60)
})

// ---- 滑雪以后的建议 ----
const data = (more: Partial<SportsData> = {}): SportsData => ({ ...readData({}), ...more })
const world = (more: Partial<Everything> = {}): Everything => assemble({ today: TODAY, now: '09:00', data: data(), entries: [] as Entry[], rounds: [], ski: log(), swing: { sessions: [] }, settings: DEFAULT_SETTINGS, missing: [], ...more })
const sun = (date: string, more = {}) => ({ date, code: 1, hi: 12, lo: 5, rain: 0, snow: 0, wind: 8, sunrise: '07:55', sunset: '16:25', prob: 0, ...more }) as NonNullable<Weather['golf']>[number]
const WEEK = Array.from({ length: 7 }, (_, i) => addDays(TODAY, i))
const weather = (golf = {}, snowCm = 0, maxC = -2): Weather => ({ ...NO_WEATHER, golf: WEEK.map((d) => sun(d, golf)), snow: WEEK.map((date) => ({ date, snowCm, maxC, minC: -6 })) })

test('tired legs written after skiing carry over to the next day', () => {
  const short = world({ ski: log({ days: [day('2026-12-26', { minutes: 60, legs: 5 })] }) })
  assert.match(contextOf(short).body.notes.join(''), /昨天滑雪 1 小时，滑完记的腿累是 5\/5/)
  assert.equal(contextOf(world({ ski: log({ days: [day('2026-12-26', { minutes: 60, legs: 2 })] }) })).body.legsUsed, null)
})

test('a favourite area that closes too early gives way to one that is still open', () => {
  const p = data({ profile: Profile.parse({ ski: { areas: ['central'] } }) })
  assert.equal(planDay(TODAY).areas.find((a) => a.area.id === 'central')!.until, '16:00')
  const late = dayOptions(contextOf(world({ data: p, now: '14:55' }), weather()), TODAY)
  assert.equal(late.options.find((o) => o.kind === 'ski')?.area, 'west')
  const early = dayOptions(contextOf(world({ data: p, now: '09:00' }), weather()), TODAY)
  assert.equal(early.options.find((o) => o.kind === 'ski')?.area, 'central')
})

// ---- 滑雪还是打球 ----
const sat = '2027-01-02'
test('hard limits come before taste when skiing and golf are compared', () => {
  const rain = versus(contextOf(world(), weather({ rain: 14, code: 65 }, 12)), sat)
  assert.deepEqual([rain.pick, rain.golf.can, rain.golf.option], ['ski', false, null])
  assert.match(rain.reasons.join(''), /打球不行/)
  const love = contextOf(world({ data: data({ profile: Profile.parse({ priorities: ['golf'] }) }) }), weather({ rain: 14, code: 65 }, 12))
  assert.equal(versus(love, sat).pick, 'ski') // 再喜欢打球，下大雨也不推
})

test('unknown weather is said to be unknown, never guessed', () => {
  const v = versus(contextOf(world(), NO_WEATHER), sat)
  assert.equal(v.ski.facts.find((f) => f.name === '新雪')?.value, '预报没拿到')
  assert.equal(v.golf.facts.find((f) => f.name === '天气')?.value, '没拿到')
  assert.ok(v.golf.confirm.some((x) => x.includes('没拿到')))
  assert.ok(v.golf.confirm.some((x) => x.includes('开球时间')))
})

test('both sides show their own day, and a plan already made is respected', () => {
  const w = weather({}, 0)
  w.golf![6] = sun(sat, { hi: 15, wind: 3 })
  w.snow![6] = { date: sat, snowCm: 20, maxC: -5, minC: -9 }
  const v = versus(contextOf(world({ rounds: [Round.parse({ id: uuid(), course: 'jackson-park', name: 'Jackson Park', date: '2026-12-01', holes: 18, score: 96, createdAt: 'x', updatedAt: 'x' })] }), w), sat)
  assert.equal(v.golf.facts.find((f) => f.name === '气温')?.value, '5 到 15 度')
  assert.match(v.ski.facts.find((f) => f.name === '新雪')!.value, /20 cm（预报）/)
  assert.equal(v.golf.option?.course, 'jackson-park')
  assert.ok(v.others.every((o) => o.kind !== 'ski' && o.kind !== 'golf_round'))
})
