import test from 'node:test'
import assert from 'node:assert/strict'
import { Round } from '../features/golf/lib/schema'
import { SkiLog } from '../features/ski/lib/storage'
import type { Entry } from '../features/workout/lib/schema'
import { DEFAULT_SETTINGS } from '../features/workout/lib/storage'
import { factsKey } from '../features/sports/lib/aiReview'
import { overlapsWith } from '../features/sports/lib/clash'
import { addDays, daysBetween, weekday, weekStart } from '../features/sports/lib/dates'
import { goalTitle, goalView, measure, weekly } from '../features/sports/lib/goals'
import { assemble, contextOf, type Everything } from '../features/sports/lib/load'
import { METRIC_IDS } from '../features/sports/lib/metrics'
import { adjustments, planWeek, quotas } from '../features/sports/lib/planner'
import { NO_WEATHER, type Weather } from '../features/sports/lib/recommendations'
import { Change, Goal, Plan, Profile } from '../features/sports/lib/schema'
import { applyChange, readData, type SportsData } from '../features/sports/lib/storage'
import { compact, weekReview } from '../features/sports/lib/weekReview'

let n = 0
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`
const TODAY = '2026-12-28' // 周一
const NOW = '2026-12-28T17:00:00.000Z'
const data = (more: Partial<SportsData> = {}): SportsData => ({ ...readData({}), ...more })
const world = (more: Partial<Everything> = {}): Everything => assemble({ today: TODAY, now: '09:00', data: data(), entries: [] as Entry[], rounds: [], ski: SkiLog.parse({}), swing: { sessions: [] }, settings: DEFAULT_SETTINGS, missing: [], ...more })
const plan = (more: object = {}) => Plan.parse({ id: uuid(), date: TODAY, kind: 'gym', title: '去健身', createdAt: NOW, updatedAt: NOW, ...more })
const profile = (more: object = {}) => Profile.parse({ setup: 'done', ...more })
const skiDays = (...dates: string[]) => SkiLog.parse({ days: dates.map((date) => ({ date, minutes: 180 })) })
const sun = (date: string, more = {}) => ({ date, code: 1, hi: 12, lo: 5, rain: 0, snow: 0, wind: 8, sunrise: '07:55', sunset: '16:25', prob: 0, ...more }) as NonNullable<Weather['golf']>[number]
const WEEK = Array.from({ length: 7 }, (_, i) => addDays(TODAY, i))
const weather = (golf = {}, snowCm = 5): Weather => ({ ...NO_WEATHER, golf: WEEK.map((d) => sun(d, golf)), snow: WEEK.map((date) => ({ date, snowCm, maxC: -2, minC: -6 })) })
const gym = (id: string, date: string, minutes: number | null = 60): Entry => ({ id, date, createdAt: `${date}T20:00:00.000Z`, sport: 'gym', gym: { exercise: '卧推', weightUnit: 'lb', sets: [{ reps: 8, weight: 135 }] }, minutes, note: null }) as unknown as Entry
const card = (over: number, putts = 2) => Array.from({ length: 18 }, (_, i) => ({ hole: i + 1, par: 4, yards: null, score: 4 + over, putts, fairway: true, penalties: 0 }))
const round = (id: string, date: string, over: number, putts = 2): Round => Round.parse({ id: uuid(), date, name: 'Test Links', course: `c-${id}`, holes: 18, score: 72 + 18 * over, card: card(over, putts), createdAt: `${date}T20:00:00.000Z`, updatedAt: `${date}T20:00:00.000Z` })
const apply = (d: SportsData, change: object, measured: number | null = null): SportsData => {
  const fields = applyChange(d, Change.parse(change), NOW, measured)
  const raw: Record<string, string> = { profile: JSON.stringify(d.profile) }
  for (const p of d.plans) raw[`plan:${p.id}`] = JSON.stringify(p)
  for (const g of d.goals) raw[`goal:${g.id}`] = JSON.stringify(g)
  for (const [k, v] of Object.entries(fields)) if (v === null) delete raw[k]
    else raw[k] = v
  return readData(raw)
}
const input = (more: object = {}) => ({ id: uuid(), date: TODAY, kind: 'gym', title: '去健身', ...more })

// ---- 排一周 ----
test('a new user gets a light week, not a full one', () => {
  const w = planWeek(contextOf(world()), TODAY)
  assert.equal(w.days.length, 7)
  const picks = w.days.filter((d) => d.suggestion)
  assert.ok(picks.length >= 1 && picks.length <= 2, String(picks.length))
  assert.deepEqual(w.adjustments, [])
})

test('the week keeps to training days, wanted counts and rest', () => {
  const p = profile({ days: [1, 2, 4, 5, 6], priorities: ['golf', 'gym', 'ski'], gym: { perWeek: 2 }, golf: { practicePerWeek: 2, roundsPerWeek: 1 } })
  const w = planWeek(contextOf(world({ data: data({ profile: p }) }), weather()), TODAY)
  const got = w.days.flatMap((d) => (d.suggestion ? [{ date: d.date, kind: d.suggestion.kind }] : []))
  const times = (k: string) => got.filter((x) => x.kind === k).length
  assert.ok(got.length <= 5)
  assert.ok(got.every((x) => [1, 2, 4, 5, 6].includes(weekday(x.date))))
  assert.ok(times('gym') <= 2 && times('golf_practice') <= 2 && times('golf_round') <= 1 && times('ski') <= 2)
  assert.ok(times('gym') >= 1)
  for (const a of got) for (const b of got) if (a.date !== b.date && a.kind === 'gym' && b.kind === 'gym') assert.ok(Math.abs(daysBetween(a.date, b.date)) > 1)
  assert.equal(new Set(got.map((x) => x.date)).size, got.length)
})

test('days that already hold something are left alone, and what is done counts', () => {
  const p = profile({ gym: { perWeek: 1 }, priorities: ['gym'] })
  const mine = plan({ date: '2026-12-30', kind: 'custom', title: '游泳', locked: true })
  const w = planWeek(contextOf(world({ data: data({ profile: p, plans: [mine] }), entries: [gym('e1', TODAY)] }), weather()), TODAY)
  const wed = w.days.find((d) => d.date === '2026-12-30')!
  assert.deepEqual([wed.suggestion, wed.plans[0].title], [null, '游泳'])
  assert.equal(w.days[0].suggestion, null)
  assert.equal(w.days[0].done[0].sport, 'gym')
  assert.ok(w.days.every((d) => d.suggestion?.kind !== 'gym')) // 说好一周一次，已经练过了
})

test('two hard days never land next to each other', () => {
  const p = profile({ priorities: ['ski', 'golf'], golf: { roundsPerWeek: 3 } })
  const w = planWeek(contextOf(world({ data: data({ profile: p, plans: [plan({ date: '2026-12-31', kind: 'ski', title: '去滑雪' })] }), ski: skiDays('2026-12-20') }), weather()), TODAY)
  for (const d of ['2026-12-30', '2027-01-01']) {
    const s = w.days.find((x) => x.date === d)!.suggestion
    assert.ok(!s || !(s.kind === 'ski' || (s.kind === 'golf_round' && s.holes === 18)), `${d} ${s?.title}`)
  }
})

test('a day someone said no to does not offer the same thing again', () => {
  const c = (d: Partial<SportsData>) => planWeek(contextOf(world({ data: data({ profile: profile({ priorities: ['gym'], gym: { perWeek: 1 } }), ...d }) })), TODAY).days
  const first = c({}).find((d) => d.suggestion?.kind === 'gym')!
  const again = c({ feedback: [{ date: first.date, kind: 'gym', action: 'dismiss', reason: 'busy' as never, note: '', at: NOW }] })
  assert.notEqual(again.find((d) => d.date === first.date)!.suggestion?.kind, 'gym')
  const skipped = c({ plans: [plan({ date: first.date, status: 'skipped' })] })
  assert.notEqual(skipped.find((d) => d.date === first.date)!.suggestion?.kind, 'gym')
})

test('past weeks only show, they never suggest', () => {
  const w = planWeek(contextOf(world()), addDays(TODAY, -7))
  assert.ok(w.days.every((d) => !d.suggestion && !d.others.length))
})

test('a week or two of records is not averaged over four', () => {
  const entries = ['2026-12-22', '2026-12-24', '2026-12-26'].map((d, i) => gym(`e${i}`, d))
  assert.equal(quotas(contextOf(world({ entries }))).gym, 3)
})

test('things at the same hour are pointed out, not moved', () => {
  const a = plan({ start: '09:00', minutes: 60 })
  const b = plan({ start: '09:30', minutes: 60, kind: 'custom', title: '游泳' })
  const w = planWeek(contextOf(world({ data: data({ plans: [a, b] }) })), TODAY)
  assert.equal(w.days[0].clash.length, 1)
  assert.equal(overlapsWith({ date: TODAY, start: '10:00', minutes: 30 }, [a]).length, 0)
  assert.equal(overlapsWith({ date: TODAY, start: '09:59', minutes: 30 }, [a]).length, 1)
})

test('the seven days stay seven across a clock change', () => {
  const w = planWeek(contextOf(world({ today: '2027-03-12' })), '2027-03-12') // 3 月 14 日拨快一小时
  assert.deepEqual(w.days.map((d) => d.date), ['2027-03-12', '2027-03-13', '2027-03-14', '2027-03-15', '2027-03-16', '2027-03-17', '2027-03-18'])
})

// ---- 天气变了 ----
const golfPlan = (more: object = {}) => plan({ date: '2026-12-30', kind: 'golf_round', title: '去打 18 洞', holes: 18, ...more })
test('rain only raises a question about a planned round', () => {
  const p = golfPlan({ locked: true })
  const all = world({ data: data({ plans: [p] }), rounds: [round('r1', '2026-12-10', 1)] })
  assert.deepEqual(adjustments(contextOf(all, weather())), [])
  assert.deepEqual(adjustments(contextOf(all)), []) // 没拿到天气不算变坏
  const wet = adjustments(contextOf(all, weather({ code: 65, rain: 18, prob: 95 })))
  assert.equal(wet.length, 1)
  assert.equal(wet[0].plan.id, p.id)
  assert.notEqual(wet[0].option?.kind, 'golf_round')
  assert.equal(all.plans[0].status, 'planned') // 计划本身没动
  const kept = world({ data: data({ plans: [{ ...p, kept: wet[0].why }] }), rounds: [round('r1', '2026-12-10', 1)] })
  assert.deepEqual(adjustments(contextOf(kept, weather({ code: 65, rain: 18, prob: 95 }))), [])
})

test('accepting a change swaps once, however often it is sent', () => {
  const p = golfPlan({ locked: true })
  const d = data({ plans: [p] })
  const op = { action: 'adjust', id: p.id, rev: 1, why: '下雨', plan: input({ date: '2027-01-05' }) }
  const once = apply(d, op)
  assert.deepEqual(once.plans.map((x) => [x.status, x.date, x.reason]).sort(), [['cancelled', '2026-12-30', '下雨'], ['planned', '2026-12-30', '']])
  assert.equal(apply(once, op).plans.length, 2)
  assert.throws(() => apply(data({ plans: [{ ...p, rev: 2 }] }), op), /刚在别处改过/)
})

// ---- 锁住、一起采用 ----
test('a locked plan keeps its time until it is unlocked', () => {
  const p = plan({ start: '09:00', minutes: 60, locked: true })
  const d = data({ plans: [p] })
  const patch = (x: object) => apply(d, { action: 'patch', id: p.id, rev: 1, patch: x }).plans[0]
  assert.throws(() => patch({ date: '2026-12-29' }), /锁住/)
  assert.throws(() => patch({ minutes: 30 }), /锁住/)
  assert.equal(patch({ date: TODAY, start: '09:00', minutes: 60, note: '带水' }).note, '带水')
  assert.equal(patch({ status: 'skipped', reason: '没时间' }).status, 'skipped')
  assert.equal(patch({ locked: false, date: '2026-12-29' }).date, '2026-12-29')
})

test('taking the whole week twice adds it once and skips days already set', () => {
  const d = data({ plans: [plan({ date: '2026-12-29' })] })
  const op = { action: 'plans', plans: [input(), input({ date: '2026-12-29' }), input({ date: '2026-12-31', kind: 'ski', title: '去滑雪' })] }
  const once = apply(d, op)
  assert.deepEqual(once.plans.map((p) => p.date).sort(), ['2026-12-28', '2026-12-29', '2026-12-31'])
  assert.equal(apply(once, op).plans.length, 3)
  assert.equal(Change.safeParse({ action: 'plans', plans: [] }).success, false)
})

// ---- 目标 ----
const goal = (more: object) => Goal.parse({ id: uuid(), target: 1, metric: 'own', createdAt: NOW, rev: 1, ...more })
test('goals with nothing to count say so instead of showing zero progress', () => {
  const w = world()
  for (const m of METRIC_IDS) assert.ok(measure(m, w).note)
  const v = goalView(goal({ metric: 'golf-score', target: 89 }), w)
  assert.deepEqual([v.title, v.now.value, v.pct, v.done], ['打破 90', null, null, false])
})

test('goals are counted from the records', () => {
  const rounds = [round('r1', '2026-12-10', 1), round('r2', '2026-12-15', 1, 3), round('r3', '2026-12-20', 0)]
  const w = world({ rounds, entries: [gym('e1', TODAY), gym('e2', '2026-12-27')], ski: SkiLog.parse({ days: [{ date: '2026-12-22', minutes: 180, area: 'west' }, { date: '2026-12-26' }, { date: '2025-12-26', minutes: 60 }], skills: { edge: { state: 'can' } } }) })
  const v = (m: (typeof METRIC_IDS)[number], more = {}) => measure(m, w, more).value
  assert.deepEqual([v('golf-score'), v('golf-average'), v('golf-three-putt'), v('golf-fairway'), v('golf-courses')], [72, 84, 6, 100, 3])
  assert.deepEqual([v('ski-days'), v('ski-hours'), v('ski-areas'), v('ski-skill', { skill: 'edge' })], [2, 3, 1, 2])
  assert.deepEqual([v('gym-week'), v('days-week')], [1, 1]) // 周一才开始，昨天算上一周
  assert.equal(goalView(goal({ metric: 'golf-score', target: 71 }), w).done, false)
  assert.equal(goalView(goal({ metric: 'golf-score', target: 72 }), w).done, true)
})

test('progress for a number that should fall starts where it stood when the goal was set', () => {
  const w = world({ rounds: [round('r1', '2026-12-10', 1), round('r2', '2026-12-15', 1), round('r3', '2026-12-20', 1)] })
  const g = (more = {}) => goalView(goal({ metric: 'golf-average', target: 80, baseline: 100, ...more }), w)
  assert.equal(g().pct, 0.5)
  assert.equal(g({ baseline: null }).pct, null)
  assert.equal(g({ baseline: 85 }).pct, 0) // 退步了也不显示负的
  assert.equal(g({ deadline: '2026-12-28' }).left, '今天到期')
  assert.equal(g({ deadline: '2026-12-25' }).left, '3 天前到期')
})

test('goals can be set, changed, paused and removed without losing the starting point', () => {
  const id = uuid()
  const body = { id, metric: 'golf-average', target: 85, title: '' }
  let d = apply(data(), { action: 'goal', goal: body }, 92)
  assert.deepEqual([d.goals[0].baseline, d.goals[0].rev], [92, 1])
  d = apply(d, { action: 'goal', goal: { ...body, target: 80, active: false, rev: 1 } }, 88)
  assert.deepEqual([d.goals[0].baseline, d.goals[0].target, d.goals[0].active], [92, 80, false])
  assert.throws(() => apply(d, { action: 'goal', goal: { ...body, rev: 1 } }), /刚在别处改过/)
  assert.equal(apply(d, { action: 'drop-goal', id }).goals.length, 0)
  const bad = (g: object) => Change.safeParse({ action: 'goal', goal: { id, title: '', ...g } }).success
  assert.deepEqual([bad({ metric: 'own', target: 1 }), bad({ metric: 'days-week', target: 9 }), bad({ metric: 'ski-skill', target: 3 }), bad({ metric: 'days-week', target: 4 })], [false, false, false, true])
  assert.equal(goalTitle({ metric: 'ski-skill', target: 3, title: '', skill: 'edge' }), '换刃练到「比较稳定」')
  assert.equal(weekly([goalView(goal({ metric: 'days-week', target: 4 }), world()), goalView(goal({ title: '学会游泳' }), world())]).length, 1)
})

// ---- 复盘 ----
test('the review counts what was done, skipped and missed, and never fills in missing time', () => {
  const from = weekStart(addDays(TODAY, -1)) // 上一周 12-21 到 12-27
  const plans = [
    plan({ date: '2026-12-22', status: 'skipped', reason: '没时间' }),
    plan({ date: '2026-12-23', status: 'skipped', reason: '没时间', kind: 'golf_practice', title: '练推杆' }),
    plan({ date: '2026-12-24', kind: 'custom', title: '游泳', status: 'completed', minutes: 30 }),
    plan({ date: '2026-12-25', kind: 'climbing', title: '去抱石' }),
    plan({ date: '2026-12-26', status: 'cancelled' }),
  ]
  const all = world({ data: data({ plans }), entries: [gym('e1', '2026-12-21'), gym('e2', '2026-12-26', null), gym('e3', '2026-12-15')] })
  const r = weekReview(all, from)
  assert.deepEqual([from, r.over, r.days, r.minutes], ['2026-12-21', true, 3, 90])
  assert.deepEqual([r.planned, r.completed, r.skipped.length, r.open.length], [4, 1, 2, 1])
  assert.deepEqual(r.sports, [{ sport: 'gym', name: '健身', times: 2, minutes: 60, untimed: 1 }])
  assert.match(r.notes.join(''), /多动了 2 天/)
  assert.match(r.notes.join(''), /2 次是因为没时间/)
  assert.match(r.next.join(''), /排短一点/)
  assert.deepEqual(r.month.map((m) => m.from), ['2026-11-30', '2026-12-07', '2026-12-14', '2026-12-21'])
})

test('an empty account gets an empty review, and a fresh week is not called worse', () => {
  const r = weekReview(world(), TODAY)
  assert.deepEqual([r.days, r.minutes, r.planned, r.notes, r.highlights, r.goals], [0, 0, 0, [], [], []])
  const busy = weekReview(world({ entries: ['2026-12-21', '2026-12-23', '2026-12-25'].map((d, i) => gym(`e${i}`, d)) }), TODAY)
  assert.deepEqual(busy.notes, []) // 周一刚开始，不拿来和一整周比
})

// ---- 给 AI 的那一小份 ----
test('what goes to the AI is short sums, and it only changes when the records do', () => {
  const ski = SkiLog.parse({ days: [{ date: '2026-12-26', note: '和小明一起', area: 'west', next: '看远一点', photos: [] }] })
  const make = (more: Partial<Everything> = {}) => {
    const all = world({ ski, rounds: [round('r1', '2026-12-10', 1), round('r2', '2026-12-15', 1)], data: data({ profile: profile({ home: '某条街 1 号' }) }), ...more })
    return compact(all, weekReview(all, TODAY))
  }
  const text = JSON.stringify(make())
  for (const secret of ['小明', '某条街', 'Test Links', 'west']) assert.ok(!text.includes(secret), secret)
  assert.ok(text.length < 4000)
  assert.equal(factsKey(make()), factsKey(make()))
  assert.notEqual(factsKey(make()), factsKey(make({ entries: [gym('e1', TODAY)] })))
})
