import test from 'node:test'
import assert from 'node:assert/strict'
import { COURSES } from '../public/golf/courses.mjs'
import * as F from '../public/golf/format.mjs'
import { createQueue, memoryStore } from '../public/golf/queue.mjs'
import { photoSize } from '../public/golf/form.mjs'
import { Change, Round, type RoundInput } from '../features/golf/lib/schema'
import { facts, MARK, twin, workoutEntry } from '../features/golf/lib/workout'
import { lastSwing } from '../features/golf/lib/swing'
import { compare, golfGrade, readDays, skiGrade, weekendDates, type Day } from '../features/golf/lib/weather'
import { EntryBody, type Entry } from '../features/workout/lib/schema'

let n = 0
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`
const round = (date: string, score: number | null = null, more: Partial<Round> = {}): Round =>
  Round.parse({ id: uuid(), course: 'jackson-park', name: 'Jackson Park', date, holes: 18, score, createdAt: date, updatedAt: date, ...more })
const golf = (id: string, date: string, more: object = {}, rest: object = {}): Entry =>
  ({ id, date, createdAt: date + 'T20:00:00Z', raw: '', source: 'text', sport: 'golf', golf: { mode: 'round', score: null, holes: null, course: null, ...more }, note: null, minutes: null, ...rest }) as Entry
const card = (scores: (number | null)[], pars: number[]): Round['card'] => scores.map((score, i) => ({ hole: i + 1, par: pars[i], score, putts: null, fairway: null, penalty: 0 }))

test('the course table is complete and its hole pars add up', () => {
  assert.equal(COURSES.length, 64)
  assert.equal(new Set(COURSES.map((c) => c.id)).size, 64)
  for (const c of COURSES as any[]) {
    assert.ok(c.lat > 47 && c.lat < 48.2 && c.lon > -122.9 && c.lon < -121.7, c.id)
    assert.ok(c.site === undefined || c.site.startsWith('https://'), c.id)
    if (c.pars) assert.equal([...c.pars].reduce((a, b) => a + +b, 0), c.par, c.id)
    if (c.pars) assert.equal(c.pars.length, c.holes, c.id)
    for (const [name, yards, rating, slope] of c.tees ?? []) assert.ok(name && yards > 1000 && rating > 55 && rating < 80 && slope >= 55 && slope <= 155, c.id)
    const [x, y] = F.place(c.lat, c.lon)
    assert.ok(x > 0 && y > 0 && x < 1900 && y < 1930, c.id)
  }
})

test('a course is found by the names people type, and never guessed between two', () => {
  const id = (s: string) => F.matchCourse(s)?.id ?? null
  assert.equal(id('Jefferson Park Golf Course'), 'bill-wright')
  assert.equal(id('jackson park'), 'jackson-park')
  assert.equal(id('Blue Heron'), 'tolt')
  assert.equal(id('Chambers Bay'), 'chambers-bay')
  assert.equal(id('Willows Run'), null)
  assert.equal(id('Pebble Beach'), null)
  assert.equal(id(''), null)
  assert.equal(id('Jackson Park Par 3'), 'jackson-short')
  assert.equal(id('Battle Creek Golf Course'), 'battle-creek')
  assert.equal(id('Williams Nine'), 'meadow-park-williams')
  assert.equal(id('High Cedars Golf Club'), 'high-cedars')
  assert.equal(id('North Shore Golf Course'), 'cedar-irons')
  // 每个球场用自己的名字都能找回自己
  for (const c of COURSES) assert.equal(id(c.name), c.id, c.name)
  assert.equal(F.sameCourse('West Seattle GC', 'west-seattle', 'West Seattle'), true)
  assert.equal(F.sameCourse('Bellevue', 'west-seattle', 'West Seattle'), false)
})

test('a nine-hole course next to an eighteen is its own course, with its own holes and check-in', () => {
  for (const [big, short] of [['jackson-park', 'jackson-short'], ['bill-wright', 'bill-wright-short'], ['meadow-park', 'meadow-park-williams'], ['battle-creek', 'battle-creek-short'], ['high-cedars', 'high-cedars-short']]) {
    const c = F.byId(short)!
    assert.deepEqual([c.holes, c.pars!.length, F.siblings(F.byId(big)).map((x: any) => x.id)], [9, 9, [short]])
  }
  assert.deepEqual(F.blankCard(F.byId('jackson-short'), 9).map((h: any) => h.par), Array(9).fill(3))
  const r = round('2026-12-20', 33, { course: 'jackson-short', name: 'Jackson Park · 9 洞短场', holes: 9 })
  assert.equal(F.roundPar(r), 27)
  assert.deepEqual([...F.progress([r]).first.keys()], ['jackson-short'])
  // 在 18 洞场打了前九，不算去过短场
  assert.deepEqual([...F.progress([round('2026-12-20', 45, { holes: 9 })]).first.keys()], ['jackson-park'])
})

test('a little snow is not called rain', () => {
  assert.equal(F.wet({ code: 73, snow: 0.4, rain: 0.7 }), '不到 1 厘米')
  assert.equal(F.wet({ code: 73, snow: 3, rain: 4.3 }), '下雪 3 厘米')
  assert.equal(F.wet({ code: 71, snow: 0.3, rain: 6 }), '雨夹雪，一共 6 毫米')
  assert.equal(F.wet({ code: 61, snow: 0, rain: 0.7 }), '雨 0.7 毫米')
  assert.equal(F.wet({ code: 3, snow: 0, rain: 0 }), '不下雨')
})

test('the workout entry takes what the diary says and keeps what was added there', () => {
  const r = round('2026-12-20', 91, { note: '推杆稳了', minutes: 270 })
  const first = workoutEntry(r, null, null)
  assert.deepEqual(first.body, { sport: 'golf', golf: { mode: 'round', score: 91, holes: 18, course: 'Jackson Park' }, note: MARK + '推杆稳了', minutes: 270 })
  EntryBody.parse(first.body)
  const was = facts(r)
  // 在健身那边改了时长、写了自己的备注
  const there = golf('e1', '2026-12-20', { score: 91, holes: 18, course: 'Jackson Park' }, { note: '膝盖有点酸', minutes: 300 })
  const later = workoutEntry({ ...r, score: 90, note: '其实是 90' }, there, was)
  assert.equal((later.body as any).golf.score, 90)
  assert.equal(later.body.minutes, 300)
  assert.equal(later.body.note, '膝盖有点酸')
  // 日记改了日期和球场，健身那条跟着走
  const moved = workoutEntry({ ...r, date: '2026-12-21', name: 'Bellevue' }, there, was)
  assert.equal(moved.date, '2026-12-21')
  assert.equal((moved.body as any).golf.course, 'Bellevue')
  // 第一次接上一条旧记录：日记空着的项留原来的
  const joined = workoutEntry(round('2026-12-20'), golf('e2', '2026-12-20', { score: 88, holes: 18 }, { minutes: 200 }), null)
  assert.equal((joined.body as any).golf.score, 88)
  assert.equal(joined.body.minutes, 200)
  EntryBody.parse(workoutEntry(round('2026-12-20', 91, { note: '长'.repeat(1000) }), null, null).body)
})

test('a round already in the workout log is joined, unless it is not clear which one', () => {
  const r = round('2026-12-20', 91)
  const none = new Set<string>()
  assert.equal(twin(r, [golf('a', '2026-12-20', { course: 'Jackson Park GC', score: 91 })], none)?.id, 'a')
  assert.equal(twin(r, [golf('a', '2026-12-20')], none)?.id, 'a')
  assert.equal(twin(r, [golf('a', '2026-12-20', { score: 95 })], none), null)
  assert.equal(twin(r, [golf('a', '2026-12-20', { course: 'Bellevue' })], none), null)
  assert.equal(twin(r, [golf('a', '2026-12-19')], none), null)
  assert.equal(twin(r, [golf('a', '2026-12-20'), golf('b', '2026-12-20')], none), null)
  assert.equal(twin(r, [golf('a', '2026-12-20')], new Set(['a'])), null)
})

test('milestones follow the dates, not the order they were written', () => {
  const a = round('2026-05-01', 104)
  const b = round('2026-06-01', 97)
  const c = round('2026-07-01', 97, { course: 'bellevue', name: 'Bellevue' })
  const d = round('2026-08-01', 89)
  const m = F.milestones([c, a, d, b])
  assert.deepEqual(m.get(a.id), ['第一篇球场日记'])
  assert.deepEqual(m.get(b.id), ['第一次破 100', '个人最好'])
  assert.deepEqual(m.get(c.id), ['这个球场的第一篇'])
  assert.deepEqual(m.get(d.id), ['第一次破 90', '个人最好'])
  assert.equal(F.versusLast(d, [a, b, c, d]), -8)
  assert.equal(F.versusLast(a, [a, b, c, d]), null)
  assert.deepEqual(F.nextGoal([a, b, c, d]), { mark: 80, best: 89, need: 10, count: 4 })
  // 9 洞不和 18 洞比，也不算破百
  assert.deepEqual(F.milestones([a, round('2026-09-01', 45, { holes: 9 })]).size, 2)
  assert.ok(![...F.milestones([round('2026-09-01', 45, { holes: 9 })]).values()].flat().some((t) => t.includes('破')))
})

// 塔科马除了三个大场以外的
const REST = COURSES.filter((c) => c.area === '塔科马' && !['chambers-bay', 'meadow-park', 'home-course'].includes(c.id)).map((c) => c.id)

test('check-ins count each course once, and an area is complete on the day of its last course', () => {
  const tacoma = [round('2026-06-10', null, { course: 'home-course' }), round('2026-05-01', null, { course: 'chambers-bay' }), round('2026-05-20', null, { course: 'meadow-park' }), ...REST.map((course) => round('2026-04-02', null, { course, holes: 9 }))]
  const p = F.progress([...tacoma, round('2026-09-01', null, { course: 'chambers-bay' }), round('2026-09-02', null, { course: null, name: 'Pebble Beach' })])
  assert.deepEqual([p.done, p.total, p.full, p.first.get('chambers-bay')], [tacoma.length, 64, 1, '2026-05-01'])
  assert.deepEqual(p.areas.filter((a) => a.full).map((a) => [a.area, a.on]), [['塔科马', '2026-06-10']])
  assert.equal(p.areas.reduce((n, a) => n + a.list.length, 0), 64)
  // 徽章记在最后打的那一场上，删掉一场就没了
  assert.equal(F.milestones(tacoma).get(tacoma[0].id)![0], '集齐塔科马')
  assert.ok(![...F.milestones(tacoma.slice(1)).values()].flat().some((t) => t.startsWith('集齐')))
  const all = COURSES.map((c, i) => round(`2026-${String(1 + (i % 12)).padStart(2, '0')}-${String(1 + (i % 28)).padStart(2, '0')}`, null, { course: c.id, name: c.name }))
  assert.equal(F.progress(all).full, 7)
  assert.equal([...F.milestones(all).values()].flat().filter((t) => t === '64 个球场全部集齐').length, 1)
  assert.deepEqual(F.nextStops(all), [])
})

test('the next stop prefers wished-for courses, then the area closest to done, and only open ones', () => {
  const played = [round('2026-05-01', null, { course: 'chambers-bay' }), round('2026-05-20', null, { course: 'meadow-park' }), round('2026-05-21', null, { course: 'bellevue' }), ...REST.map((course) => round('2026-04-02', null, { course, holes: 9 }))]
  const winter = '2026-12-26'
  assert.deepEqual([F.nextStops(played, [], winter)[0].c.id, F.nextStops(played, [], winter)[0].why], ['home-course', '打完这个，塔科马就集齐了'])
  assert.equal(F.nextStops(played, ['white-horse'], winter)[0].c.id, 'white-horse')
  assert.equal(F.nextStops([], [], winter)[0].why, '离市区近，适合当第一站')
  assert.ok(!F.nextStops(played, ['green-lake'], winter).some((s) => ['green-lake', 'crossroads', 'chambers-bay'].includes(s.c.id)))
  assert.equal(F.nextStops(played, ['green-lake'], '2026-07-01')[0].c.id, 'green-lake')
})

test('the hole card adds up, and finds birdies, greens and putts', () => {
  const pars = [...'534454344'].map(Number)
  const scores = [4, 3, 5, 6, 5, 4, 1, 4, 4]
  const list = card(scores, pars)
  list[0].putts = 1
  list[1].putts = 2
  list[2].putts = 3
  const sum = F.cardSum(list)
  assert.deepEqual([sum.full, sum.score, sum.par, sum.over, sum.putts, sum.putted], [true, 36, 36, 0, 6, 3])
  assert.deepEqual(list.slice(0, 3).map(F.onGreen), [true, true, true])
  assert.equal(F.onGreen({ ...list[3], putts: 1 }), false)
  assert.equal(F.onGreen(list[3]), null)
  const r = round('2026-08-01', 36, { holes: 9, card: list })
  assert.deepEqual(F.moments(r), { ace: true, eagle: false, birdie: true })
  const s = F.shotStats([r])!
  assert.deepEqual(s.kinds.map((k) => k.count), [2, 5, 1, 1])
  assert.equal(s.putts, 2)
  assert.equal(s.greens, 100)
  assert.equal(F.shotStats([round('2026-08-01', 90)]), null)
  const h = F.holeHistory([r, round('2026-08-09', null, { card: card([6], [5]) })])
  assert.deepEqual(h[0], { hole: 1, par: 5, best: 4, average: 5, times: 2, bird: true })
  assert.equal(F.roundPar(round('2026-08-01', 45, { holes: 9 })), null)
})

test('a new card starts from the pars used last time, then the table', () => {
  const c = F.byId('jackson-park') as any
  assert.equal(F.blankCard(c, 18).map((h: any) => h.par).join(''), c.pars)
  assert.deepEqual(F.blankCard(c, 9, 10).map((h: any) => h.hole), [10, 11, 12, 13, 14, 15, 16, 17, 18])
  const past = [round('2026-08-01', null, { card: card([5], [4]) })]
  assert.equal(F.blankCard(c, 18, 1, past)[0].par, 4)
  assert.ok(F.blankCard(F.byId('crossroads'), 9).every((h: any) => h.par === 3))
})

test('the handicap estimate needs three rated rounds and uses the best ones', () => {
  const tee = { name: 'White', yards: 6000, rating: 70, slope: 113 }
  const rated = (d: number, score: number) => round(`2026-06-${String(d).padStart(2, '0')}`, score, { tee })
  assert.deepEqual(F.handicap([rated(1, 90), rated(2, 95), round('2026-06-03', 80)]), { value: null, count: 2 })
  assert.deepEqual(F.handicap([rated(1, 90), rated(2, 95), rated(3, 100)]), { value: 18, count: 3 })
  assert.deepEqual(F.handicap(Array.from({ length: 25 }, (_, i) => rated(i + 1, 90))), { value: 20, count: 20 })
})

test('the year in review and this time last year', () => {
  const list = [
    round('2025-12-24', 95, { note: '好冷' }),
    round('2026-03-01', 92, { mates: '老王、小李', minutes: 270 }),
    round('2026-04-01', 90, { mates: '老王', course: 'bellevue', name: 'Bellevue', weather: { code: 61, hi: 9, lo: 4, rain: 5, wind: 10 } }),
  ]
  const y = F.yearReview(list, '2026')
  assert.deepEqual([y.list.length, y.fresh, y.wet, y.minutes, y.mates[0]], [2, 1, 1, 270, ['老王', 2]])
  assert.equal(F.backThen(list, '2026-12-26')?.date, '2025-12-24')
  assert.equal(F.backThen(list, '2027-01-01')?.date, '2025-12-24')
  assert.equal(F.backThen(list, '2026-12-10'), null)
  assert.equal(F.today(new Date('2026-12-27T04:20:00Z')), '2026-12-26')
})

test('the last tee time leaves enough daylight', () => {
  assert.equal(F.lastTee('16:24', 18), '12:05')
  assert.equal(F.lastTee('16:24', 9), '14:10')
  assert.equal(F.lastTee('', 18), null)
})

const day = (more: Partial<Day> = {}): Day => ({ date: '2026-12-27', code: 3, hi: 9, lo: 3, rain: 0, wind: 8, prob: 20, snow: 0, sunrise: '07:57', sunset: '16:24', ...more })
test('golf or ski follows the weather and the pass', () => {
  assert.deepEqual([golfGrade(day()), golfGrade(day({ rain: 3 })), golfGrade(day({ rain: 9 })), golfGrade(day({ hi: 2 }))], [2, 1, 0, 0])
  assert.deepEqual([skiGrade(day({ hi: -2, snow: 12, rain: 10 }), { status: 'full', hours: 7 }), skiGrade(day({ hi: 4, rain: 12 }), { status: 'full', hours: 7 }), skiGrade(day({ hi: -2 }), { status: 'after3', hours: 6 }), skiGrade(day({ hi: -2 }), { status: 'after3', hours: 1 }), skiGrade(day({ hi: -2 }), { status: 'nopass', hours: 0 })], [2, 0, 1, 0, 0])
  // 12-27 是高峰日，雪票 15:00 后才能用
  assert.equal(compare('2026-12-27', day(), day({ hi: -2, snow: 5, rain: 4 })).pick, 'golf')
  assert.equal(compare('2026-12-27', day({ rain: 12 }), day({ hi: -2, snow: 5, rain: 4 })).pick, 'ski')
  assert.equal(compare('2026-07-04', day(), day()).ski, null)
  assert.deepEqual(weekendDates('2026-12-26'), ['2026-12-26', '2026-12-27'])
  assert.deepEqual(weekendDates('2026-12-27'), ['2026-12-27'])
  assert.deepEqual(weekendDates('2026-12-28'), ['2027-01-02', '2027-01-03'])
  const read = readDays({ daily: { time: ['2026-12-27', '2026-12-28'], weather_code: [3, null], temperature_2m_max: [8.6, 5], temperature_2m_min: [2.2, 1], precipitation_sum: [0.44, 0], sunset: ['2026-12-27T16:24', ''] } })
  assert.equal(read.length, 1)
  assert.deepEqual([read[0].hi, read[0].rain, read[0].sunset, read[0].prob], [9, 0.4, '16:24', null])
})

test('the last swing is compared with the same club and camera side', () => {
  const s = (id: string, date: string, riseTop: number, more = {}) => ({ id, date, club: '7号铁', view: 'face' as const, note: '', swings: [{ at: 1, fixed: false, tempo: null, back: null, down: null, riseTop, headTop: null, riseImpact: null, headTravel: null, hipTop: null, chestTop: null, doubt: false }], ...more })
  const log = { sessions: [s('aaaaaaaa', '2026-12-10', 6), s('bbbbbbbb', '2026-12-18', 4), s('cccccccc', '2026-12-15', 9, { club: '一号木' })] }
  assert.deepEqual(lastSwing(log), { date: '2026-12-18', club: '7号铁', count: 1, rise: 4, before: { date: '2026-12-10', rise: 6 } })
  assert.equal(lastSwing({ sessions: [] }), null)
})

test('map: zooming keeps the finger on the same place, and crowded pins merge', () => {
  const v = F.fit(COURSES.map((c) => F.place(c.lat, c.lon)), 390, 460)
  for (const c of COURSES) {
    const [x, y] = F.toScreen(v, F.place(c.lat, c.lon) as [number, number], 390, 460)
    assert.ok(x > 0 && y > 0 && x < 390 && y < 460, c.id)
  }
  const spot: [number, number] = [250, 200]
  const before: [number, number] = [(spot[0] - 195) / v.k + v.cx, (spot[1] - 230) / v.k + v.cy]
  const z = F.zoomAt(v, 2, ...spot, 390, 460)
  const after = F.toScreen(z, before, 390, 460)
  assert.ok(Math.hypot(after[0] - spot[0], after[1] - spot[1]) < 0.01)
  assert.equal(F.zoomAt(v, 1000, ...spot, 390, 460).k, F.MAX_ZOOM)
  const points = [{ x: 0, y: 0, weight: 0 }, { x: 10, y: 0, weight: 5 }, { x: 90, y: 0, weight: 0 }]
  assert.deepEqual(F.clusters(points).map((g: any) => g.list.length), [2, 1])
  assert.equal(F.clusters(points)[0].x, 10)
})

const input = (more: Partial<RoundInput> = {}) => ({ id: uuid(), course: null, name: '某个球场', date: '2026-12-20', ...more })
test('only a course and a day are needed, and odd input is refused', () => {
  const ok = Change.parse({ action: 'save', create: true, round: input() })
  assert.equal(ok.action === 'save' && ok.round.toWorkout, true)
  assert.equal(ok.action === 'save' && ok.round.toDiary, false)
  const bad = (r: object) => Change.safeParse({ action: 'save', create: true, round: r }).success
  assert.equal(bad(input({ name: ' ' })), false)
  assert.equal(bad(input({ date: '2026-02-30' })), false)
  assert.equal(bad(input({ score: 3 })), false)
  assert.equal(bad(input({ card: [...card([4], [4]), ...card([4], [4])] })), false)
  assert.equal(Change.safeParse({ action: 'photo', round: uuid(), id: uuid(), image: 'https://example.com/x.jpg' }).success, false)
})

test('offline changes show at once, go out in order and are never lost', async () => {
  const store = memoryStore()
  const sent: string[] = []
  let mode: 'down' | 'ok' | 'bad' = 'down'
  const q = createQueue({
    store,
    send: async (body: any) => {
      if (mode === 'down') throw new Error('offline')
      sent.push(body.action)
      return mode === 'bad' && body.action === 'save' ? { ok: false, status: 422, data: { error: '不行' } } : { ok: true, status: 200, data: {} }
    },
  } as any)
  const r = input({ score: 91 } as any)
  await q.add({ action: 'save', create: true, round: r }, { action: 'photo', round: r.id, id: 'p1', image: 'data:x' })
  await q.add({ action: 'want', course: 'bellevue', on: true })
  await q.flush()
  assert.equal(q.ops.length, 3)
  assert.equal(q.stuck, true)
  const seen = F.overlay({ rounds: [], want: [] }, q.ops)
  assert.equal(seen.rounds[0].score, 91)
  assert.equal(seen.rounds[0].photos[0].src, 'data:x')
  assert.deepEqual(seen.want, ['bellevue'])
  // 服务器说内容不行：那篇和它的照片留着，别的照发
  mode = 'bad'
  await q.flush()
  assert.deepEqual(sent, ['save', 'want'])
  assert.deepEqual(q.ops.map((o: any) => [o.body.action, o.failed]), [['save', '不行'], ['photo', undefined]])
  assert.equal(F.overlay({ rounds: [], want: [] }, q.ops).rounds[0].failed, '不行')
  // 改好重存
  await q.discard(r.id)
  mode = 'ok'
  await q.add({ action: 'save', create: true, round: r })
  await Promise.all([q.flush(), q.flush()])
  assert.deepEqual(sent, ['save', 'want', 'save'])
  assert.equal((await store.all()).length, 0)
})

test('one photo the server cannot store does not hold up the rest', async () => {
  const sent: string[] = []
  const q = createQueue({ store: memoryStore(), send: async (body: any) => (body.action === 'photo' ? { ok: false, status: 500, data: {} } : (sent.push(body.action), { ok: true, status: 200, data: {} })) } as any)
  const r = input()
  await q.add({ action: 'save', create: true, round: r }, { action: 'photo', round: r.id, id: 'p1', image: 'data:x' }, { action: 'want', course: 'bellevue', on: true })
  await q.flush()
  assert.deepEqual(sent, ['save', 'want'])
  assert.deepEqual([q.ops.length, q.stuck], [1, true])
})

test('a change to a round another device deleted does not bring it back on screen', () => {
  const r = input()
  assert.equal(F.overlay({ rounds: [], want: [] }, [{ body: { action: 'save', create: false, round: r } }]).rounds.length, 0)
  assert.equal(F.applyResult({ rounds: [r], want: ['x'] }, { removed: r.id, round: null }).rounds.length, 0)
})

test('text from the diary is escaped, and photos shrink in proportion', () => {
  assert.equal(F.esc('<img src=x onerror="a">'), '&lt;img src=x onerror=&quot;a&quot;&gt;')
  assert.deepEqual(photoSize(4032, 3024, 1280), [1280, 960])
  assert.deepEqual(photoSize(800, 600, 1280), [800, 600])
  assert.equal(F.diaryLine(round('2026-12-20', 91, { good: '推杆', note: '下雨\n了' })), '在 Jackson Park 打了 18 洞，91 杆。推杆 下雨 了')
})
