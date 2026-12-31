import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { SkiDay, SkiError, SkiLog, applyLogChange, getLog, redis as skiRedis, updateLog } from '../features/ski/lib/storage'
import { bodyOfDay, editOther, editSki, removeEntry, saveSki } from '../features/ski/lib/fromWorkout'
import { settle } from '../features/ski/lib/workoutSync'
import { buildActivities } from '../features/sports/lib/activity'
import { save } from '../features/watch/save'
import { Session } from '../features/watch/model'
import { syncHistory } from '../features/watch/history'
import { buildAnalysisFacts } from '../features/workout/lib/analysis'
import { ownerKey } from '../features/workout/lib/auth'
import { calendarDays, practiceStats } from '../features/workout/lib/calendar'
import { burn } from '../features/workout/lib/calories'
import { isEasy, isStrength, sportOf } from '../features/workout/lib/kind'
import { muscleWeek } from '../features/workout/lib/muscles'
import { AiResult, toDrafts } from '../features/workout/lib/parse'
import { packPending, unpackPending } from '../features/workout/lib/pendingCard'
import { monthReview } from '../features/workout/lib/review'
import { EntryBody, SaveRequest, type Entry, type SkiBody, type StoredEntry } from '../features/workout/lib/schema'
import { groupSessions, totalMinutes } from '../features/workout/lib/sessions'
import { asShown, mergeSki, skiWorkoutBody, splitSki } from '../features/workout/lib/ski'
import { skiStats, gymStats } from '../features/workout/lib/stats'
import { addEntries, DEFAULT_SETTINGS, listEntries, listStored, redis } from '../features/workout/lib/storage'
import { buildFacts } from '../features/workout/lib/summary'

const DAY = '2026-12-30'
const SAID = '3 个小时，6 次绿道，2 次蓝道'
const row = (id: string, date: string, more: object = {}): StoredEntry =>
  ({ id, date, createdAt: `${date}T20:00:00Z`, raw: '', source: 'manual', ...skiWorkoutBody('west', 180, ''), ...more }) as StoredEntry
const ski = (more: Partial<SkiBody['ski']> = {}, rest: Partial<SkiBody> = {}): SkiBody => ({ sport: 'ski', ski: { area: null, runs: null, levels: {}, vertical: null, ...more }, minutes: null, note: null, ...rest })
const tom = ski({ runs: 8, levels: { green: 6, blue: 2 } }, { minutes: 180 })

// ---- 打字和截图 ----
const ai = (entries: object[]) => {
  const blank = { sport: 'ski', image: null, exercise: null, exerciseKnown: false, focus: null, sets: [], weightUnit: null, golfMode: null, club: null, shots: [], distanceUnit: null, speedUnit: null, heightUnit: null, score: null, holes: null, course: null, balls: null, place: null, clubs: [], gym: null, problems: [], ski: null, minutes: null, note: null }
  return toDrafts(AiResult.parse({ entries: entries.map((e) => ({ ...blank, ...e })), dayOffset: 0, unparsed: null }), DEFAULT_SETTINGS, 0)
}
const said = (more: object = {}) => ({ area: null, runs: null, green: null, blue: null, black: null, double: null, vertical: null, verticalUnit: null, ...more })

test(`「${SAID}」整理成一张滑雪卡，总数由代码加`, () => {
  const [d, ...none] = ai([{ minutes: 180, ski: said({ green: 6, blue: 2 }) }])
  assert.equal(none.length, 0)
  assert.ok(d.sport === 'ski')
  assert.deepEqual([d.ski, d.minutes], [{ area: null, runs: 8, levels: { green: 6, blue: 2 }, vertical: null }, 180])
})

test('滑雪 app 的截图：米换成英尺，只有总数也行', () => {
  const [d] = ai([{ minutes: 126, ski: said({ area: 'west', runs: 7, vertical: 742, verticalUnit: 'm' }) }])
  assert.ok(d.sport === 'ski')
  assert.deepEqual(d.ski, { area: 'west', runs: 7, levels: {}, vertical: 2434 })
})

test('AI 说成健身的滑雪也认回来，几段加成一张，别的运动不受影响', () => {
  const drafts = ai([{ sport: 'gym', focus: '滑雪', minutes: 60 }, { ski: said({ runs: 3 }), minutes: 60 }, { ski: said({ blue: 5 }), minutes: 90 }, { sport: 'gym', focus: '腿' }])
  assert.deepEqual(drafts.map((d) => d.sport), ['ski', 'gym'])
  assert.ok(drafts[0].sport === 'ski')
  assert.deepEqual([drafts[0].ski.runs, drafts[0].ski.levels, drafts[0].minutes], [8, { blue: 5 }, 210])
})

test('没保存的滑雪卡刷新后还在', () => {
  const pending = { id: 'x', drafts: [{ ...tom, key: 'k' }], date: DAY, raw: SAID, typed: SAID, source: 'text' as const, unparsed: null, images: [], touched: false }
  assert.equal(unpackPending(packPending(pending))?.pending.drafts[0].sport, 'ski')
})

// ---- 旧记录归类 ----
test('旧的滑雪记录读出来是滑雪，数据库里的样子不变', () => {
  const old = row('a', DAY)
  const before = JSON.stringify(old)
  const [plain] = asShown([old], [])
  assert.ok(plain.sport === 'ski')
  assert.deepEqual([plain.minutes, plain.ski.runs, plain.diary, 'gym' in plain], [180, null, false, false])
  const day = SkiDay.parse({ date: DAY, area: 'west', minutes: 180, note: '', runs: 7, levelRuns: { green: 5 }, vertical: 2434, workoutId: 'a' })
  const [full] = asShown([old], [day])
  assert.ok(full.sport === 'ski')
  assert.deepEqual([full.ski, full.note, full.diary], [{ area: 'west', runs: 7, levels: { green: 5 }, vertical: 2434 }, null, true])
  assert.equal(JSON.stringify(old), before)
  // 别处改过的备注照样看得到
  assert.equal(asShown([{ ...old, note: '膝盖疼' }], [day])[0].note, '膝盖疼')
  // 日记那边断开了，就不拿它的数
  assert.equal(asShown([old], [{ ...day, gone: true }])[0].diary, false)
  const squat = row('b', DAY, { gym: { exercise: '深蹲', sets: [], weightUnit: 'lb', session: true } })
  assert.equal(asShown([squat], [day])[0].sport, 'gym')
})

test('滑雪单独算一项：日历、统计、回顾、小结都是滑雪，不算力量，不进肌群', () => {
  const days = [SkiDay.parse({ date: DAY, area: 'west', minutes: 180, runs: 8, levelRuns: { green: 6, blue: 2 }, workoutId: 'a' })]
  // 同一天手打过另一条，隔了大半天
  const all = asShown([row('a', DAY), row('b', DAY, { createdAt: `${DAY}T06:00:00Z`, minutes: 200, note: null }), row('c', '2026-12-20', { minutes: 60 })], days)
  assert.ok(all.every((e) => sportOf(e) === 'ski' && !isStrength(e) && !isEasy(e)))
  assert.deepEqual(calendarDays(all).map((d) => d.sports), [['ski'], ['ski']])
  assert.equal(practiceStats(calendarDays(all), 'ski').active, 2)
  assert.deepEqual(groupSessions(all).map((x) => [x.sport, x.entries.length]), [['ski', 2], ['ski', 1]])
  assert.equal(totalMinutes(all), 240)
  const stats = skiStats(all, DAY)
  assert.deepEqual([stats.total.days, stats.total.runs, stats.total.minutes, stats.week.runs], [2, 8, 240, 8])
  assert.deepEqual(stats.total.levels, { green: 6, blue: 2 })
  assert.deepEqual(gymStats(all, DEFAULT_SETTINGS, null, DAY).items, [])
  const month = monthReview(all, DEFAULT_SETTINGS, '2026-12')
  assert.deepEqual([month.sportDays, month.minutes, month.ski?.runs], [{ gym: 0, golf: 0, climb: 0, ski: 2 }, 240, 8])
  assert.ok(Object.values(muscleWeek(all, DEFAULT_SETTINGS).sets).every((n) => n === 0))
  assert.deepEqual([burn(all, 70).bySport.gym, burn(all, 70).bySport.ski], [0, 980])
  const { facts } = buildFacts(all, DEFAULT_SETTINGS, '2026-12-28')
  assert.match(facts, /滑雪（不算力量训练）：.*180 分钟，Summit West，一共 8 趟，绿道 6 趟，蓝道 2 趟。/)
  assert.equal(facts.match(/滑雪（/g)?.length, 1)
  assert.match(buildAnalysisFacts(all[0], all, DEFAULT_SETTINGS), /一共 8 趟.*\n上次滑雪是/)
})

test('运动教练里，日记、同步的和手打的仍是一次', () => {
  const days = [SkiDay.parse({ date: DAY, minutes: 180, runs: 8, workoutId: 'a' })]
  const list = (s: SkiDay[]) => buildActivities({ entries: asShown([row('a', DAY), row('b', DAY)], s), rounds: [], ski: s, swings: [], links: [], settings: DEFAULT_SETTINGS })
  assert.deepEqual(list(days).map((a) => [a.key, a.sport]), [[`ski:${DAY}`, 'ski']])
  assert.deepEqual(list([]).map((a) => [a.sport, a.legs]), [['ski', true]])
})

// ---- 合并 ----
test('按这次的改：写了的换掉，没写的留着，趟数不加倍', () => {
  const have = ski({ area: 'west', runs: 8, levels: { blue: 8 }, vertical: 2500 }, { minutes: 126, note: '新鞋压脚' })
  const a = mergeSki(have, tom, 'update')
  assert.deepEqual([a.ski, a.minutes, a.note], [{ area: 'west', runs: 8, levels: { green: 6, blue: 2 }, vertical: 2500 }, 180, '新鞋压脚'])
  assert.deepEqual(mergeSki(a, tom, 'update'), a)
  // 只改总数：分难度的还对得上就留，对不上就不留
  assert.deepEqual(mergeSki(have, ski({ runs: 9 }), 'update').ski.levels, { blue: 8 })
  assert.deepEqual(mergeSki(have, ski({ runs: 7 }), 'update').ski, { area: 'west', runs: 7, levels: {}, vertical: 2500 })
  assert.equal(mergeSki(have, ski({}, { note: '下午雪软' }), 'update').note, '新鞋压脚；下午雪软')
})

test('又滑了一场：趟数、时长和落差加上去', () => {
  const b = mergeSki(ski({ runs: 5, levels: { blue: 3 } }, { minutes: 60 }), ski({ runs: 8, levels: { green: 6, blue: 2 }, vertical: 900 }, { minutes: 180 }), 'add')
  assert.deepEqual([b.ski.runs, b.ski.levels, b.ski.vertical, b.minutes], [13, { green: 6, blue: 5 }, 900, 240])
})

test('一次交几条：滑雪拿出来合成一条，旧页面写成健身的也认', () => {
  const legacy = { sport: 'gym', gym: { exercise: '滑雪', sets: [], weightUnit: 'lb', session: true }, minutes: 60 }
  const body = SaveRequest.parse({ date: DAY, raw: '', source: 'manual', entries: [legacy, { sport: 'climb', climb: { problems: [] } }, tom], newExercises: ['滑雪'] })
  const s = splitSki(body.entries)
  assert.equal(body.ski, 'update') // 离线队列里的旧记录没有这一项
  assert.deepEqual([s.ski?.minutes, s.ski?.ski.runs, s.names], [240, 8, ['滑雪']])
  assert.deepEqual(s.others.map((o) => [o.body.sport, o.at]), [['climb', 1]])
  assert.equal(EntryBody.safeParse(ski({ runs: 201 })).success, false)
})

// ---- 三处来源，真 Redis ----
test('滑雪 app、手表和健身记录写的是同一天同一条', { skip: process.env.WATCH_TEST_REDIS !== 'local' }, async (t) => {
  assert.equal(process.env.REDIS_URL, 'redis://127.0.0.1:16481/15')
  const db = await redis()
  t.after(async () => void (await Promise.all([db.quit(), (await skiRedis()).quit()])))
  const fresh = () => `${randomUUID()}@example.invalid`
  const how = (more: object = {}) => ({ mode: 'update' as const, raw: SAID, source: 'text' as const, ...more })
  const delivery = (user: string) => ({ id: randomUUID(), owner: ownerKey(user), at: new Date().toISOString() })
  const skiDay = async (user: string, date = DAY) => (await getLog(user)).days.find((d) => d.date === date)
  const shown = async (user: string, date = DAY) => (await listEntries(user, date, date)).filter((e): e is Extract<Entry, { sport: 'ski' }> => e.sport === 'ski')
  const app = async (user: string, change: object, date = DAY) =>
    settle(user, await updateLog(user, (log) => applyLogChange(log, { action: 'add', date, note: '', area: null, minutes: null, ...change } as never, randomUUID())))
  const START = Date.parse('2025-12-18T22:00:00Z') / 1000
  const WATCH = '2025-12-18'
  const watch = (user: string, n: number) =>
    Session.parse({ id: randomUUID(), owner: ownerKey(user), schemaVersion: 1, revision: 1, started: START, ended: START + 3600, active: 3000, sport: 'ski', area: 'west', timezone: 'America/Los_Angeles', localDate: WATCH,
      runs: Array.from({ length: n }, (_, i) => ({ id: randomUUID(), start: START + i * 200, end: START + i * 200 + 150, confirmed: true, descent: 30.48, level: 'blue', origin: 'estimated' })) })

  await t.test('直接记：一条，存成原来的样子，趟数在日记里，原话留着', async () => {
    const user = fresh()
    const d = delivery(user)
    const saved = await saveSki(user, DAY, tom, how({ delivery: d }))
    assert.ok(saved?.sport === 'ski')
    assert.deepEqual([saved.ski.runs, saved.minutes, saved.raw, saved.source, saved.diary], [8, 180, SAID, 'text', true])
    const [stored, ...none] = await listStored(user, DAY, DAY)
    assert.equal(none.length, 0)
    assert.deepEqual([stored.sport, stored.sport === 'gym' && stored.gym], ['gym', { exercise: '滑雪', sets: [], weightUnit: 'lb', session: true }])
    const day = await skiDay(user)
    assert.deepEqual([day?.levelRuns, day?.workoutId, day?.owed, day?.terrain], [{ green: 6, blue: 2 }, stored.id, undefined, ['green', 'blue']])
    // 同一次重发，哪怕选的是加上去，也只算一次
    await saveSki(user, DAY, tom, how({ delivery: d, mode: 'add' }))
    assert.deepEqual([(await shown(user)).length, (await skiDay(user))?.runs], [1, 8])
    // 旧手机应用读到的历史和以前一个样
    const history = (await syncHistory(user, { owner: ownerKey(user), offset: 0 })) as { rows: { sport: string; title: string; minutes: number }[] }
    assert.deepEqual(history.rows.map((r) => [r.sport, r.title, r.minutes]), [['ski', '滑雪', 180]])
  })

  await t.test('滑雪 app 先记过：按这次的改不加倍，选加上去才加，日记别的内容不动', async () => {
    const user = fresh()
    await app(user, { area: 'west', minutes: 126, note: '第一天', more: { runs: 7, legs: 4, next: '重心往前' } })
    await saveSki(user, DAY, tom, how())
    let day = await skiDay(user)
    assert.deepEqual([day?.runs, day?.minutes, day?.legs, day?.next, day?.note, day?.area], [8, 180, 4, '重心往前', '第一天', 'west'])
    await saveSki(user, DAY, ski({ runs: 2 }, { minutes: 30 }), how({ mode: 'add' }))
    day = await skiDay(user)
    assert.deepEqual([day?.runs, day?.minutes, (await shown(user)).length], [10, 210, 1])
    // 健身记录先记、滑雪 app 后改，也是同一条
    await app(user, { minutes: 200, more: { runs: 9 } })
    const [e, ...none] = await shown(user)
    assert.deepEqual([none.length, e.minutes, e.ski.runs], [0, 200, 9])
  })

  await t.test('手表传过再手记，手记过再传手表，都只有一条，手表照样能传', async () => {
    const user = fresh()
    const a = watch(user, 7)
    assert.equal((await save(user, a)).result, 'saved')
    await saveSki(user, WATCH, tom, how())
    assert.deepEqual([(await shown(user, WATCH)).length, (await skiDay(user, WATCH))?.runs, (await skiDay(user, WATCH))?.vertical], [1, 8, 700])
    assert.equal((await save(user, a)).result, 'repeated')
    const b = watch(user, 2)
    assert.equal((await save(user, b)).result, 'saved')
    assert.deepEqual([(await shown(user, WATCH)).length, (await skiDay(user, WATCH))?.runs], [1, 10])
    // 手表也记过的一天，在健身记录里删掉，日记留着
    await removeEntry(user, (await shown(user, WATCH))[0].id)
    const day = await skiDay(user, WATCH)
    assert.deepEqual([(await shown(user, WATCH)).length, day?.gone, day?.runs, day?.workoutId], [0, true, 10, undefined])
  })

  await t.test('先在健身记录里记，手表再传也认得那条', async () => {
    const user = fresh()
    await saveSki(user, WATCH, ski({ area: 'central' }, { note: '试靴子' }), how())
    assert.equal((await save(user, watch(user, 7))).result, 'saved')
    const [e, ...none] = await shown(user, WATCH)
    assert.deepEqual([none.length, e.ski.runs, e.ski.area, e.note], [0, 7, 'central', '试靴子'])
  })

  await t.test('以前手打的「滑雪」：新记的接到它上面，时长和备注不丢', async () => {
    const user = fresh()
    const [old] = await addEntries(user, DAY, '滑了三小时', 'text', [{ sport: 'gym', gym: { exercise: '滑雪', sets: [], weightUnit: 'lb', session: true }, minutes: 180, note: '鞋压脚' }])
    assert.deepEqual((await shown(user)).map((e) => [e.id, e.minutes, e.diary]), [[old.id, 180, false]])
    await saveSki(user, DAY, ski({ levels: { green: 6, blue: 2 } }), how())
    const [e, ...none] = await shown(user)
    assert.deepEqual([none.length, e.id, e.minutes, e.note, e.ski.runs, e.raw], [0, old.id, 180, '鞋压脚', 8, '滑了三小时'])
  })

  await t.test('改、换日期、换运动、删', async () => {
    const user = fresh()
    const first = (await saveSki(user, DAY, tom, how()))!
    const edited = await editSki(user, first.id, '2026-12-29', ski({ area: 'central', runs: 5, levels: { blue: 5 } }, { minutes: 90, note: '改过' }))
    assert.ok(edited?.sport === 'ski')
    assert.deepEqual([edited.id, edited.date, edited.ski.runs, edited.note], [first.id, '2026-12-29', 5, '改过'])
    assert.deepEqual((await getLog(user)).days.map((d) => d.date), ['2026-12-29'])
    // 挪到已经有滑雪的那天：不合并，也不盖掉
    await saveSki(user, DAY, tom, how())
    await assert.rejects(editSki(user, first.id, DAY, tom), SkiError)
    assert.equal((await getLog(user)).days.length, 2)
    // 改成健身：日记那边断开，之后同步不会把它写回滑雪
    const legs = await editOther(user, first.id, '2026-12-29', { sport: 'gym', gym: { exercise: '腿', sets: [], weightUnit: 'lb', session: true }, minutes: 60 })
    assert.equal(legs?.sport, 'gym')
    assert.deepEqual((await getLog(user)).days.map((d) => d.date), [DAY])
    // 健身改成滑雪：同一条，日记里多一天
    const back = await editSki(user, first.id, '2026-12-29', tom)
    assert.deepEqual([back?.id, back?.sport, (await skiDay(user, '2026-12-29'))?.workoutId], [first.id, 'ski', first.id])
    // 只在这里记过的，删了两边都没有；重新记是新的一条
    await removeEntry(user, first.id)
    assert.deepEqual([(await shown(user, '2026-12-29')).length, await skiDay(user, '2026-12-29')], [0, undefined])
    assert.ok(await saveSki(user, '2026-12-29', tom, how()))
    assert.equal((await shown(user, '2026-12-29')).length, 1)
  })

  await t.test('日记里另外写过东西的，在健身记录里删只断开；再记会接回来', async () => {
    const user = fresh()
    await app(user, { minutes: 126, more: { runs: 7, good: '转弯稳了' } })
    await removeEntry(user, (await shown(user))[0].id)
    assert.deepEqual([(await skiDay(user))?.gone, (await skiDay(user))?.good], [true, '转弯稳了'])
    await saveSki(user, DAY, tom, how())
    const day = await skiDay(user)
    assert.deepEqual([(await shown(user)).length, day?.gone, day?.good, day?.runs], [1, undefined, '转弯稳了', 8])
  })

  await t.test('两边同时记不丢，超出范围的不收', async () => {
    const user = fresh()
    await Promise.all([saveSki(user, DAY, tom, how()), app(user, { more: { legs: 3 } })])
    assert.equal((await getLog(user)).days.length, 1)
    assert.equal((await shown(user)).length, 1)
    assert.equal((await skiDay(user))?.legs, 3)
    await assert.rejects(saveSki(user, DAY, ski({ runs: 199 }), how({ mode: 'add' })), SkiError)
    assert.ok(SkiLog.safeParse(await getLog(user)).success)
    assert.ok(bodyOfDay((await skiDay(user))!).sport === 'ski')
  })
})
