import test from 'node:test'
import assert from 'node:assert/strict'
import { Round } from '../features/golf/lib/schema'
import { inSeason, planDay } from '../features/ski/lib/pass'
import { applyLogChange, SkiLog, type SkiDay } from '../features/ski/lib/storage'
import { relink } from '../features/ski/lib/workoutSync'
import type { Session } from '../features/swing/lib/storage'
import { isEasy, isSki, isStrength } from '../features/workout/lib/kind'
import { muscleWeek } from '../features/workout/lib/muscles'
import type { Entry } from '../features/workout/lib/schema'
import { groupSessions } from '../features/workout/lib/sessions'
import { DEFAULT_SETTINGS } from '../features/workout/lib/storage'
import { buildActivities, overlaps, resolvePlans, swingMatches, type Sources } from '../features/sports/lib/activity'
import { addDays, dayIn, daysBetween, timeIn, weekStart } from '../features/sports/lib/dates'
import { heroOf } from '../features/sports/lib/hero'
import { assemble, contextOf, overview, usualCourse, type Everything } from '../features/sports/lib/load'
import { dayOptions, NO_WEATHER, type Weather } from '../features/sports/lib/recommendations'
import { Change, EMPTY_PROFILE, Plan, Profile, type PlanInput } from '../features/sports/lib/schema'
import { applyChange, dataKey, expired, readData, SportsError, StaleError, type SportsData } from '../features/sports/lib/storage'

let n = 0
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`
const NOW = '2026-12-27T20:00:00.000Z'
const TODAY = '2026-12-27' // 周日，雪场高峰日

const entry = (date: string, body: object, more: object = {}): Entry => ({ id: uuid(), date, createdAt: `${date}T20:00:00Z`, raw: '', source: 'text', note: null, minutes: null, ...body, ...more }) as Entry
const gym = (date: string, exercise: string, sets = 4, more = {}) => entry(date, { sport: 'gym', gym: { exercise, weightUnit: 'lb', sets: Array.from({ length: sets }, () => ({ reps: 8, weight: 100 })) } }, more)
const only = (date: string, exercise: string, more = {}) => entry(date, { sport: 'gym', gym: { exercise, weightUnit: 'lb', sets: [], session: true } }, more)
const range = (date: string, more = {}) => entry(date, { sport: 'golf', golf: { mode: 'session', place: null, balls: 60, clubs: ['7号铁'], notes: null } }, more)
const climb = (date: string) => entry(date, { sport: 'climb', climb: { gym: null, problems: [] } })
const round = (date: string, more: object = {}) => Round.parse({ id: uuid(), course: 'jackson-park', name: 'Jackson Park', date, holes: 18, score: 96, createdAt: date, updatedAt: date, ...more })
const swing = (date: string, club = '7号铁'): Session => ({ id: uuid(), date, club, view: 'face', note: '', swings: [{ at: 1, fixed: false, tempo: 3, back: 0.9, down: 0.3, riseTop: 2, headTop: 1, riseImpact: 3, headTravel: 5, hipTop: 1, chestTop: 1, doubt: false }] })
const src = (more: Partial<Sources> = {}): Sources => ({ entries: [], rounds: [], ski: [], swings: [], links: [], settings: DEFAULT_SETTINGS, ...more })
const planInput = (date: string, kind: PlanInput['kind'], more: object = {}): PlanInput => Change.options[3].shape.plan.parse({ id: uuid(), date, kind, title: kind, ...more })
const plan = (date: string, kind: PlanInput['kind'], more: object = {}): Plan => Plan.parse({ ...planInput(date, kind), createdAt: NOW, updatedAt: NOW, ...more })
const data = (more: Partial<SportsData> = {}): SportsData => ({ ...readData({}), ...more })
const world = (more: Partial<Everything> = {}): Everything =>
  assemble({ today: TODAY, now: '09:00', data: data(), entries: [], rounds: [], ski: SkiLog.parse({}), swing: { sessions: [] }, settings: DEFAULT_SETTINGS, missing: [], ...more })
const day = (date: string, more = {}) => ({ date, code: 1, hi: 12, lo: 5, rain: 0, snow: 0, wind: 8, sunrise: '07:55', sunset: '16:25', prob: 0, ...more }) as NonNullable<Weather['golf']>[number]
const fine: Weather = { ...NO_WEATHER, golf: [day(TODAY), day('2026-12-28')] }
const ids = (all: Everything, w: Weather = NO_WEATHER, date = TODAY) => dayOptions(contextOf(all, w), date).options.map((o) => o.id)
const why = (all: Everything, id: string, w: Weather = NO_WEATHER, date = TODAY) => dayOptions(contextOf(all, w), date).out.find((o) => o.id === id)?.why

// ---- 日期 ----
test('dates stay right across the two clock changes and in another time zone', () => {
  assert.equal(addDays('2027-03-13', 1), '2027-03-14')
  assert.equal(addDays('2027-03-14', 1), '2027-03-15')
  assert.equal(daysBetween('2026-10-31', '2026-11-02'), 2)
  assert.equal(weekStart('2027-03-14'), '2027-03-08') // 周日算在前一个周一开始的那周
  assert.equal(weekStart('2027-03-15'), '2027-03-15')
  // 拨快那天凌晨 2 点前后
  assert.equal(timeIn('America/Los_Angeles', new Date('2027-03-14T09:59:00Z')), '01:59')
  assert.equal(timeIn('America/Los_Angeles', new Date('2027-03-14T10:01:00Z')), '03:01')
  const late = new Date('2026-12-28T06:30:00Z')
  assert.equal(dayIn('America/Los_Angeles', late), '2026-12-27')
  assert.equal(dayIn('Asia/Shanghai', late), '2026-12-28')
  assert.equal(Profile.safeParse({ timezone: 'Mars/Base' }).success, false)
})

// ---- 一件事只算一次 ----
test('a round and the workout entry it wrote are one activity', () => {
  const wrote = entry('2026-12-20', { sport: 'golf', golf: { mode: 'round', score: 96, holes: 18, course: 'Jackson Park' } }, { minutes: 250 })
  const linked = round('2026-12-20', { log: { key: uuid(), entry: wrote.id } })
  const list = buildActivities(src({ entries: [wrote], rounds: [linked] }))
  assert.equal(list.length, 1)
  assert.equal(list[0].key, `golf:${linked.id}`)
  assert.equal(list[0].minutes, 250) // 日记没写时长，用健身记录里的
  assert.deepEqual(list[0].aliases, [`wk:${wrote.id}`])
  // 健身那边删了、又另外记了一场：不能算到旧日记头上
  const gone = round('2026-12-20', { log: { key: uuid(), entry: wrote.id, gone: true } })
  assert.equal(buildActivities(src({ entries: [wrote], rounds: [gone] })).length, 2)
})

test('a ski day is one activity, whether synced, typed by hand, or both', () => {
  const synced = only('2026-12-20', '滑雪', { minutes: 180 })
  const typed = only('2026-12-20', '滑雪')
  const d: SkiDay = { date: '2026-12-20', note: '人少', area: 'west', minutes: 200, workoutId: synced.id }
  const list = buildActivities(src({ entries: [synced, typed], ski: [d] }))
  assert.equal(list.length, 1)
  assert.equal(list[0].sport, 'ski')
  assert.equal(list[0].minutes, 200)
  assert.equal(list[0].aliases.length, 2)
  // 只在健身记录里记过的滑雪也认得
  assert.equal(buildActivities(src({ entries: [typed] }))[0].sport, 'ski')
})

test('skiing and stretching are not strength training', () => {
  const ski = only(TODAY, '滑雪')
  const stretch = only(TODAY, '拉伸')
  const legs = gym(TODAY, '深蹲')
  assert.deepEqual([ski, stretch, legs].map((e) => [isSki(e), isEasy(e), isStrength(e)]), [[true, false, false], [false, true, false], [false, false, true]])
  assert.deepEqual(buildActivities(src({ entries: [ski, stretch, legs] })).map((a) => a.sport).sort(), ['gym', 'recovery', 'ski'])
  assert.equal(groupSessions([ski, legs]).length, 2)
  assert.deepEqual(muscleWeek([ski], DEFAULT_SETTINGS).unmapped, [])
  assert.deepEqual(muscleWeek([only(TODAY, '某种怪动作')], DEFAULT_SETTINGS).unmapped, ['某种怪动作'])
})

test('a swing session follows the practice it was linked to, and comes back when that practice is deleted', () => {
  const practice = range('2026-12-26')
  const s = swing('2026-12-26')
  const link = { swing: s.id, to: `wk:${practice.id}`, objective: '', at: NOW }
  const joined = buildActivities(src({ entries: [practice], swings: [s], links: [link] }))
  assert.equal(joined.length, 1)
  assert.deepEqual(joined[0].linked, [`swing:${s.id}`])
  assert.equal(buildActivities(src({ swings: [s], links: [link] }))[0].sport, 'swing_analysis')
  // 只有一次练习才提议，两次就不猜；说过「不是」的不再问
  const one = buildActivities(src({ entries: [practice], swings: [s] }))
  assert.equal(swingMatches(one, []).length, 1)
  assert.equal(swingMatches(one, [{ ...link, to: null }]).length, 0)
  const two = buildActivities(src({ entries: [practice, range('2026-12-26', { createdAt: '2026-12-26T02:00:00Z' })], swings: [s] }))
  assert.equal(swingMatches(two, []).length, 0)
})

// ---- 计划对上记录 ----
test('a plan is done when the one matching record appears, and opens again when that record goes', () => {
  const p = plan('2026-12-26', 'gym')
  const e = gym('2026-12-26', '卧推')
  const [done] = resolvePlans([p], buildActivities(src({ entries: [e] })))
  assert.deepEqual([done.status, done.auto, done.matched?.key], ['completed', true, `wk:${e.id}`])
  assert.equal(resolvePlans([p], [])[0].status, 'planned')
  // 用户点过「就是这条」，之后那条删了
  const [lost] = resolvePlans([{ ...p, status: 'completed', activity: `wk:${e.id}` }], [])
  assert.deepEqual([lost.status, lost.lost], ['planned', true])
  // 说过不是这条
  assert.equal(resolvePlans([{ ...p, unlinked: [`wk:${e.id}`] }], buildActivities(src({ entries: [e] })))[0].status, 'planned')
  // 跳过的不会被改成完成
  assert.equal(resolvePlans([{ ...p, status: 'skipped' }], buildActivities(src({ entries: [e] })))[0].status, 'skipped')
})

test('a round never completes a practice plan, and two plans of one kind are never guessed', () => {
  const list = buildActivities(src({ rounds: [round('2026-12-26')] }))
  assert.equal(resolvePlans([plan('2026-12-26', 'golf_practice')], list)[0].status, 'planned')
  assert.equal(resolvePlans([plan('2026-12-26', 'golf_round')], list)[0].status, 'completed')
  assert.deepEqual(resolvePlans([plan('2026-12-26', 'golf_round'), plan('2026-12-26', 'golf_round')], list).map((p) => p.status), ['planned', 'planned'])
})

test('a plan matched to a workout entry still matches after that entry is taken in by a round', () => {
  const e = entry('2026-12-26', { sport: 'golf', golf: { mode: 'round', score: null, holes: 18, course: 'Jackson Park' } })
  const list = buildActivities(src({ entries: [e], rounds: [round('2026-12-26', { log: { key: uuid(), entry: e.id } })] }))
  assert.equal(resolvePlans([{ ...plan('2026-12-26', 'golf_round'), status: 'completed', activity: `wk:${e.id}` }], list)[0].lost, false)
})

test('overlap needs both start times', () => {
  const a = { date: TODAY, start: '10:00', minutes: 60 }
  assert.equal(overlaps(a, { date: TODAY, start: '10:59', minutes: 30 }), true)
  assert.equal(overlaps(a, { date: TODAY, start: '11:00', minutes: 30 }), false)
  assert.equal(overlaps(a, { date: TODAY, start: null, minutes: 30 }), false)
})

// ---- 存 ----
test('the same plan sent twice stays one, and an old page cannot overwrite a newer change', () => {
  const input = planInput(TODAY, 'ski')
  const first = applyChange(data(), { action: 'plan', plan: input, coach: true }, NOW)
  const saved = readData(first as Record<string, string>)
  assert.equal(saved.plans[0].origin, 'coach')
  assert.deepEqual(applyChange(saved, { action: 'plan', plan: input, coach: true }, NOW), {})
  const moved = readData(applyChange(saved, { action: 'patch', id: input.id, patch: { date: '2026-12-28' }, rev: 1 }, NOW) as Record<string, string>)
  assert.deepEqual([moved.plans[0].date, moved.plans[0].rev, moved.plans[0].title], ['2026-12-28', 2, 'ski'])
  assert.throws(() => applyChange(moved, { action: 'patch', id: input.id, patch: { date: TODAY }, rev: 1 }, NOW), StaleError)
  assert.throws(() => applyChange(data(), { action: 'patch', id: input.id, patch: {} }, NOW), SportsError)
})

test('one record cannot finish two plans, and unmatching remembers the refusal', () => {
  const a = plan(TODAY, 'gym', { activity: 'wk:x', status: 'completed' })
  const b = plan(TODAY, 'gym')
  assert.throws(() => applyChange(data({ plans: [a, b] }), { action: 'match', id: b.id, activity: 'wk:x' }, NOW), SportsError)
  const off = readData(applyChange(data({ plans: [a] }), { action: 'match', id: a.id, activity: null }, NOW) as Record<string, string>).plans[0]
  assert.deepEqual([off.status, off.activity, off.unlinked], ['planned', null, ['wk:x']])
})

test('skipping setup never wipes a profile filled in elsewhere', () => {
  const mine = Profile.parse({ setup: 'done', priorities: ['ski'] })
  assert.deepEqual(applyChange(data({ profile: mine }), { action: 'skip-setup' }, NOW), {})
  assert.equal(JSON.parse(applyChange(data(), { action: 'skip-setup' }, NOW).profile!).setup, 'skipped')
})

test('accounts never share a key, and the key holds no address', () => {
  assert.notEqual(dataKey('a@example.com'), dataKey('b@example.com'))
  assert.equal(dataKey('a@example.com').includes('@'), false)
})

test('one broken cell is skipped, not treated as an empty account, and old cells are dropped', () => {
  const p = plan(TODAY, 'gym')
  const got = readData({ [`plan:${p.id}`]: JSON.stringify(p), 'plan:bad': '{', 'check:2026-12-27': JSON.stringify({ date: TODAY, legs: 4 }) })
  assert.deepEqual([got.plans.length, got.checkins[0].legs], [1, 4])
  assert.deepEqual(expired({ 'check:2024-01-01': '{}', 'fb:2026-08-01:ski': '{}', 'fb:2026-12-01:ski': '{}', 'plan:bad': '{', profile: '{}' }, TODAY), ['check:2024-01-01', 'fb:2026-08-01:ski'])
  assert.throws(() => readData({ profile: '{' }))
})

// ---- 建议 ----
test('高峰日按实际到场时间区分下午和晚上滑雪', () => {
  const ski = (now: string) => overview(world({ now }), NO_WEATHER).today.options.find((x) => x.id === 'ski')
  assert.equal(ski('09:00')?.title, '下午去滑雪')
  assert.equal(ski('18:50')?.title, '晚上去滑雪')
})

test('with no records it still answers, and says what it does not know', () => {
  const o = overview(world(), NO_WEATHER)
  assert.equal(o.empty, true)
  assert.ok(o.today.options.length >= 3)
  assert.match(o.today.options.find((x) => x.id === 'ski')!.unknown.join(''), /降雪预报没拿到/)
  assert.deepEqual(o.progress, [])
  assert.equal(EMPTY_PROFILE.golf.target, null)
})

test('hard limits come before any preference', () => {
  const lover = data({ profile: Profile.parse({ priorities: ['ski', 'golf'] }) })
  // 9 月没有雪
  assert.equal(ids(world({ today: '2026-09-12', data: lover }), NO_WEATHER, '2026-09-12').includes('ski'), false)
  // 雪季里不营业的那天（按官网日历找一天）
  const shut = Array.from({ length: 120 }, (_, i) => addDays(TODAY, i)).find((d) => inSeason(d) && planDay(d).status === 'closed')
  if (shut) assert.match(why(world({ data: lover, today: shut }), 'ski', NO_WEATHER, shut)!, /不开/)
  // 晚上 8 点过去只剩不到一小时
  assert.ok(why(world({ data: lover, now: '20:10' }), 'ski'))
  // 封路
  const closed = { level: 'closed', myCar: { level: 'closed', title: '', detail: '' }, directions: [] } as unknown as Weather['road']
  assert.match(why(world({ data: lover }), 'ski', { ...NO_WEATHER, road: closed, roadAt: '08:00', roadOld: false })!, /封路/)
  // 日落前打不完 18 洞；大雨不去；没有天气时下午不推
  assert.match(why(world({ data: lover, now: '12:30' }), 'golf-18', fine)!, /16:25 日落/)
  assert.ok(why(world({ data: lover }), 'golf-9', { ...NO_WEATHER, golf: [day(TODAY, { rain: 20, code: 63 })] }))
  assert.match(why(world({ data: lover, now: '14:00' }), 'golf-9')!, /日落/)
  // 时间不够
  const busy = data({ profile: lover.profile, checkins: [{ date: TODAY, minutes: 60, overall: null, legs: null, arms: null, sleep: null, pain: false, at: '' }] })
  for (const id of ['ski', 'golf-18', 'golf-9']) assert.match(why(world({ data: busy }), id, fine)!, /今天只有 1 小时/, id)
})

test('tired legs push skiing back, and pain plans no training at all', () => {
  const check = (more: object) => ({ date: TODAY, minutes: null, overall: null, legs: null, arms: null, sleep: null, pain: false, at: '', ...more })
  const fresh = world({ data: data({ profile: Profile.parse({ priorities: ['ski'] }) }) })
  assert.equal(ids(fresh)[0], 'ski')
  assert.notEqual(ids(world({ data: { ...fresh.data, checkins: [check({ legs: 5 })] } }))[0], 'ski')
  const hurt = dayOptions(contextOf(world({ data: { ...fresh.data, checkins: [check({ pain: true })] } })), TODAY)
  assert.deepEqual(hurt.options.map((o) => o.kind), ['rest'])
  assert.match(hurt.options[0].reasons.join(''), /看医生/)
})

test('a refused suggestion stays away today, can be taken back, and is not refused tomorrow', () => {
  const no = data({ feedback: [{ date: TODAY, kind: 'ski', action: 'dismiss', reason: 'weather', note: '', at: NOW }] })
  const out = dayOptions(contextOf(world({ data: no })), TODAY)
  assert.equal(out.options.some((o) => o.kind === 'ski'), false)
  assert.deepEqual([out.out.find((x) => x.id === 'ski')?.said, out.out.find((x) => x.id === 'ski')?.why], [true, '你说过天气不合适'])
  assert.ok(ids(world({ data: no }), NO_WEATHER, '2026-12-28').includes('ski'))
  const back = data({ feedback: [{ date: TODAY, kind: 'ski', action: 'accept', reason: null, note: '', at: NOW }] })
  assert.ok(ids(world({ data: back })).includes('ski'))
})

test('leg day steps aside before a ski day, and exercises to avoid are never suggested', () => {
  const entries = ['深蹲', '腿举', '卧推', '坐姿划船'].flatMap((x, i) => [gym(addDays(TODAY, -8 - i), x), gym(addDays(TODAY, -15 - i), x)])
  const free = contextOf(world({ entries }))
  assert.ok(free.gym!.areas.some((a) => a.name === '腿'))
  const before = contextOf(world({ entries, data: data({ plans: [plan('2026-12-28', 'ski')] }) }))
  assert.equal(before.gym!.areas.some((a) => a.name === '腿'), false)
  const avoid = contextOf(world({ entries, data: data({ profile: Profile.parse({ gym: { avoid: ['深蹲'] } }) }) }))
  assert.equal(avoid.gym!.moves.some((m) => m.name === '深蹲'), false)
})

test('priorities, days off and what was just done change the order', () => {
  const golf = data({ profile: Profile.parse({ priorities: ['golf'] }) })
  assert.match(ids(world({ data: golf, now: '08:00' }), fine)[0], /^golf-/)
  const off = data({ profile: Profile.parse({ days: [2, 4] }) }) // 周日不在里面
  assert.equal(ids(world({ data: off }))[0], 'rest')
  const did = overview(world({ entries: [gym(TODAY, '卧推')] }), NO_WEATHER)
  assert.equal(heroOf(did).mode, 'done')
  assert.equal(heroOf(did).title, '今天健过身了')
})

test('the page says the plan first, then what was done, then a suggestion', () => {
  const p = plan(TODAY, 'ski', { title: '下午去滑雪', start: '15:00', minutes: 300 })
  const o = overview(world({ data: data({ plans: [p] }), entries: [gym(TODAY, '卧推')] }), NO_WEATHER)
  assert.deepEqual([heroOf(o).mode, heroOf(o).sub], ['plan', '15:00 到 20:00'])
  assert.equal(heroOf(overview(world(), NO_WEATHER)).mode, 'suggest')
  // 自己点完成的拉伸，没有对应记录也算今天动过
  const easy = plan(TODAY, 'recovery', { title: '拉伸', status: 'completed', minutes: 20 })
  assert.equal(heroOf(overview(world({ data: data({ plans: [easy] }) }), NO_WEATHER)).title, '今天活动过了')
})

test('the week shows each record once, and a planned day differently from a done one', () => {
  const d: SkiDay = { date: '2026-12-22', note: '', area: 'west', minutes: 120 }
  const o = overview(world({ ski: SkiLog.parse({ days: [d] }), entries: [only('2026-12-22', '滑雪')], data: data({ plans: [plan(TODAY, 'gym')] }) }), NO_WEATHER)
  assert.deepEqual(o.week.map((x) => x.sports.map((s) => [s.sport, s.done])), [[], [['ski', true]], [], [], [], [], [['gym', false]]])
  assert.equal(o.activeDays, 1)
})

test('the usual course comes from the profile, then from the rounds, and is never made up', () => {
  assert.equal(usualCourse(EMPTY_PROFILE, []), null)
  assert.equal(usualCourse(EMPTY_PROFILE, [round('2026-12-01'), round('2026-12-02', { course: 'west-seattle' }), round('2026-12-03')])?.id, 'jackson-park')
  assert.equal(usualCourse(Profile.parse({ golf: { courses: ['west-seattle'] } }), [round('2026-12-01')])?.id, 'west-seattle')
})

test('one app that cannot be read is named, and climbing alone still works', () => {
  const o = overview(world({ entries: [climb('2026-12-26')], missing: ['球场日记'] }), NO_WEATHER)
  assert.deepEqual(o.missing, ['球场日记'])
  assert.ok(o.today.options.some((x) => x.id === 'climb'))
})

// ---- 滑雪写进健身记录 ----
test('a ski day owes the workout log until it is written, and keeps one delivery id', () => {
  const a = uuid()
  const first = applyLogChange(SkiLog.parse({}), { action: 'add', date: TODAY, area: 'west', minutes: 180 }, a)
  assert.deepEqual([first.days[0].owed, first.days[0].syncId], [true, a])
  const again = applyLogChange(first, { action: 'add', date: TODAY, area: 'west', minutes: 240 }, uuid())
  assert.deepEqual([again.days.length, again.days[0].syncId, again.days[0].minutes], [1, a, 240])
})

test('a ski entry deleted in the workout log is not brought back until asked', () => {
  const log = SkiLog.parse({ days: [{ date: TODAY, note: '', workoutId: 'e1', syncId: uuid(), gone: true }] })
  const edited = applyLogChange(log, { action: 'add', date: TODAY, note: '粉雪' }, uuid())
  assert.equal(edited.days[0].owed, undefined)
  const next = uuid()
  const back = relink(edited, TODAY, next).days[0]
  assert.deepEqual([back.owed, back.syncId, back.gone, back.workoutId, back.note], [true, next, undefined, undefined, '粉雪'])
  // 删掉滑雪那天：健身那边还在的才要去删
  assert.equal(applyLogChange(log, { action: 'remove', date: TODAY }).drops, undefined)
  assert.deepEqual(applyLogChange(SkiLog.parse({ days: [{ date: TODAY, workoutId: 'e1' }] }), { action: 'remove', date: TODAY }).drops, ['e1'])
})
