import test from 'node:test'
import assert from 'node:assert/strict'
import { Round } from '../features/golf/lib/schema'
import type { Session } from '../features/swing/lib/storage'
import type { Entry } from '../features/workout/lib/schema'
import { DEFAULT_SETTINGS } from '../features/workout/lib/storage'
import { clubView, groupFacts } from '../features/sports/lib/clubs'
import { golfDesk } from '../features/sports/lib/golfDesk'
import { assemble } from '../features/sports/lib/load'
import { ballsDone, effects, FOCUS_IDS, LENGTHS, makePractice, resultLine, totalMinutes, type PracticeFacts } from '../features/sports/lib/practice'
import { Change, Plan, Practice } from '../features/sports/lib/schema'
import { applyChange, readData, SportsError, StaleError, type SportsData } from '../features/sports/lib/storage'
import { SkiLog } from '../features/ski/lib/storage'
import * as D from '../public/golf/draft.mjs'
import * as F from '../public/golf/format.mjs'
import * as R from '../public/golf/review.mjs'
import { reviewHtml, trainedHtml } from '../public/golf/review-view.mjs'
import { compareSwing } from '../public/swing/compare.mjs'
import { ballsHtml, compareHtml, linkFrom, linkHtml, linkState } from '../public/swing/link.mjs'

let n = 0
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`
const NOW = '2026-12-27T20:00:00.000Z'
const TODAY = '2026-12-27'
const PARS = [4, 4, 3, 5, 4, 4, 3, 4, 5, 4, 4, 3, 5, 4, 4, 3, 4, 5]
type Hole = { score?: number | null; putts?: number | null; penalty?: number; fairway?: boolean | null }
const card = (get: (hole: number, par: number) => Hole, from = 1, holes = 18) => Array.from({ length: holes }, (_, i) => ({ hole: from + i, par: PARS[from + i - 1], score: null, putts: null, fairway: null, penalty: 0, ...get(from + i, PARS[from + i - 1]) }))
const round = (date: string, get: (hole: number, par: number) => Hole, more: object = {}, from = 1, holes = 18) => {
  const c = card(get, from, holes)
  const full = c.every((h) => h.score)
  return Round.parse({ id: uuid(), course: 'jackson-park', name: 'Jackson Park', date, holes, score: full ? c.reduce((s, h) => s + h.score!, 0) : null, card: c, createdAt: date, updatedAt: date, ...more })
}
const shots = (date: string, club: string, list: [number | null, number | null][]): Entry =>
  ({ id: uuid(), date, createdAt: `${date}T20:00:00Z`, raw: '', source: 'manual', note: null, minutes: 40, sport: 'golf', golf: { mode: 'range', club, distanceUnit: 'yd', shots: list.map(([carry, offline]) => ({ carry, offline, total: null, ballSpeed: null, launch: null, spin: null })) } }) as Entry
const swing = (date: string, more: Partial<Session> = {}, tempo = 3, count = 5): Session => ({ id: uuid(), date, club: '7号铁', view: 'face', note: '', swings: Array.from({ length: count }, () => ({ at: 1, fixed: false, tempo, back: 0.9, down: 0.3, riseTop: 2, headTop: 1, riseImpact: 3, headTravel: 5, hipTop: 1, chestTop: 1, doubt: false })), ...more })
const FACTS: PracticeFacts = { chances: [], clubs: [], side: null, indoor: false }
const data = (more: Partial<SportsData> = {}): SportsData => ({ ...readData({}), ...more })
const read = (fields: Record<string, string | null>) => readData(Object.fromEntries(Object.entries(fields).filter((x): x is [string, string] => x[1] !== null)))
const rangePlan = (date: string, practice: Practice, more: object = {}) => Plan.parse({ id: uuid(), date, kind: 'golf_practice', title: '练推杆', practice, createdAt: NOW, updatedAt: NOW, ...more })

// ---- 记分卡：换来换去不丢成绩 ----
type Draft = { course: string; holes: number; useCard: boolean; card: { hole: number; par: number; score: number | null; penalty: number }[] }
const draft = (holes = 18) => ({ course: 'jackson-park', holes, useCard: true, card: F.blankCard(F.byId('jackson-park'), holes) }) as unknown as Draft
const scores = (d: Draft) => d.card.map((h: { score: number | null }) => h.score)

test('switching between 18 and 9 holes keeps every score that was written', () => {
  const d = draft()
  for (let i = 9; i < 18; i++) D.setScore(d, i, 5)
  D.setScore(d, 0, 4)
  D.setHoles(d, 9, [])
  assert.equal(D.startOf(d), 10) // 记得多的那半留在眼前
  assert.deepEqual(scores(d), Array(9).fill(5))
  assert.deepEqual(D.leftOut(d).map((h: { hole: number; score: number }) => [h.hole, h.score]), [[1, 4]])
  D.setStart(d, 1, [])
  assert.equal(d.card[0].score, 4)
  assert.equal(D.leftOut(d).length, 9)
  D.setStart(d, 1, []) // 再点一次同一个，什么都不变
  assert.equal(d.card[0].score, 4)
  D.setHoles(d, 18, [])
  assert.deepEqual(scores(d), [4, ...Array(8).fill(null), ...Array(9).fill(5)])
  assert.equal(D.leftOut(d).length, 0)
})

test('undo takes back one step at a time, even after the holes were switched', () => {
  const d = draft()
  D.bump(d, 0, 1) // 第一下就是标准杆
  assert.equal(d.card[0].score, d.card[0].par)
  D.bump(d, 0, 1)
  D.setPenalty(d, 0, 1)
  assert.equal(D.undo(d), 0)
  assert.equal(d.card[0].penalty, 0)
  D.undo(d)
  assert.equal(d.card[0].score, d.card[0].par)
  D.setScore(d, 17, 6)
  D.setHoles(d, 9, [])
  D.setStart(d, 1, [])
  assert.equal(D.undo(d), 0) // 第 18 洞不在卡上，跳过它撤前一步
  assert.equal(D.undo(d), -1)
})

test('ending a round says exactly what can be saved', () => {
  const nine = draft()
  for (let i = 9; i < 18; i++) D.setScore(nine, i, 5)
  assert.deepEqual([D.ending(nine).kind, D.ending(nine).start], ['nine', 10])
  D.setScore(nine, 0, 5)
  assert.equal(D.ending(nine).kind, 'part')
  assert.equal(D.ending(draft()).kind, 'none')
  const full = draft()
  full.card.forEach((_: unknown, i: number) => D.setScore(full, i, 4))
  assert.equal(D.ending(full).kind, 'full')
})

test('a draft with one photo or one word is worth keeping, an untouched form is not', () => {
  assert.equal(D.worth(draft()), false)
  assert.equal(D.worth({ ...draft(), shots: 1 }), true)
  assert.equal(D.worth({ ...draft(), note: '风大' }), true)
  const d = draft()
  D.setScore(d, 12, 5)
  D.setHoles(d, 9, [])
  D.setStart(d, 1, [])
  assert.equal(D.worth(d), true) // 成绩收在一边也算
})

// ---- 复盘 ----
test('a partly written card is reviewed without pretending it is a full score', () => {
  const r = round(TODAY, (hole, par) => (hole <= 7 ? { score: par + 1, putts: 2 } : {}))
  const s = R.stats(r)
  assert.deepEqual([s.holes, s.score, s.soFar?.over], [7, null, 7])
  assert.match(reviewHtml(r, [r]), /记了 7 个洞/)
  assert.equal(R.compare(r, [r]), null)
})

test('strokes over par are split without counting any of them twice', () => {
  const r = round(TODAY, (hole, par) => (hole <= 3 ? { score: par + 3, putts: 3, penalty: 1 } : { score: par, putts: 2 }))
  const s = R.split(r.card)
  assert.equal(s.penalty + s.putting + s.game + s.unknown, s.over)
  assert.deepEqual([s.over, s.penalty, s.putting, s.game], [9, 3, 3, 3])
  const list = R.opportunities([r]) as { save: number }[]
  assert.ok(list.length <= 3)
  assert.ok(list.reduce((sum, o) => sum + o.save, 0) <= s.over)
  assert.match(R.ifSaved(list[0], 81), /不是预测/)
})

test('front nine is never compared with back nine', () => {
  const front = round('2026-12-20', (_, par) => ({ score: par }), {}, 1, 9)
  const back = round(TODAY, (_, par) => ({ score: par + 1 }), {}, 10, 9)
  assert.equal(R.compare(back, [front, back])?.exact ?? false, false)
  const again = round('2026-12-10', (_, par) => ({ score: par + 2 }), {}, 10, 9)
  assert.equal(R.compare(back, [front, back, again])?.last.date, '2026-12-10')
})

// ---- 练习计划 ----
test('every focus and length gives a practice that fits the time and says how to measure', () => {
  for (const focus of FOCUS_IDS)
    for (const minutes of [...LENGTHS, 10, 24, 37, 52, 240])
      for (const indoor of [false, true]) {
        const p = makePractice(focus, minutes, { ...FACTS, indoor })
        assert.equal(totalMinutes(p), minutes, `${focus} ${minutes} ${indoor}`)
        assert.ok(Practice.safeParse(p).success)
        assert.equal(new Set(p.blocks.map((b) => b.id)).size, p.blocks.length)
        for (const b of p.blocks) assert.ok(b.minutes > 0 && b.target)
        for (const b of p.blocks.filter((x) => x.title !== '热身')) assert.ok(b.measure && b.finish)
        if (indoor) assert.ok(!p.blocks.some((b) => b.title === '果岭边切球'))
      }
})

test('a baseline is only written when there is a real number behind it', () => {
  assert.ok(makePractice('approach', 60, FACTS).blocks.every((b) => b.baseline === ''))
  const facts: PracticeFacts = { ...FACTS, chances: [{ id: 'three-putt', fact: '18 个洞里有 4 次三推。', rounds: 1 }], clubs: [{ club: '7号铁', unit: 'yd', shots: 12, carry: 150, spread: 9, sided: 2, bias: null, right: 1, left: 0, wide: 10, days: [TODAY] }] }
  const p = makePractice('three-putt', 60, facts)
  assert.match(p.blocks.find((b) => b.title === '长推定距离')!.baseline, /4 次三推/)
  assert.match(p.why, /最近一场/)
  const iron = p.blocks.find((b) => b.club === '7号铁')!
  assert.match(iron.baseline, /150 yd/)
  assert.doesNotMatch(iron.baseline, /偏右/) // 只有 2 球记了左右，不说
})

test('results only count what was hit', () => {
  const p = makePractice('putting', 45, FACTS)
  p.blocks[1] = { ...p.blocks[1], done: true, hit: 7, of: 10 }
  assert.equal(resultLine(p), `${p.blocks[1].title} 7/10`)
  assert.equal(ballsDone({ ...p, blocks: [{ ...p.blocks[1], balls: null }] }), 10)
})

test('before and after a practice are compared by the hole, and only with rounds on both sides', () => {
  const p = makePractice('three-putt', 45, FACTS)
  const plan = { id: uuid(), date: '2026-12-15', status: 'completed', practice: p }
  const bad = round('2026-12-10', (hole, par) => ({ score: par + 1, putts: hole <= 6 ? 3 : 2 }))
  const good = round('2026-12-20', (hole, par) => ({ score: par + 1, putts: hole <= 1 ? 3 : 2 }), {}, 1, 9)
  assert.deepEqual(effects([plan], [bad]), [])
  assert.deepEqual(effects([{ ...plan, status: 'planned' }], [bad, good]), [])
  const [e] = effects([plan], [bad, good])
  assert.deepEqual([e.before.value, e.after.value], [6, 2]) // 都按 18 洞算
  assert.match(e.text, /1 场 9 洞/)
  // 当天那场不知道是练之前还是之后
  assert.deepEqual(effects([plan], [bad, { ...good, date: '2026-12-15' }]), [])
})

// ---- 练完 ----
test('finishing a practice closes the plan and carries the swings filmed during it', () => {
  const plan = rangePlan(TODAY, makePractice('putting', 30, FACTS), { status: 'in_progress', unlinked: ['wk:e1'] })
  const s = uuid()
  const before = data({ plans: [plan], links: [{ swing: s, to: null, plan: plan.id, round: null, objective: '', at: NOW }] })
  const op = { action: 'finish', id: plan.id, minutes: 35, practice: { ...plan.practice!, keep: '慢一点' }, record: 'wk:e1', place: '' } as Extract<Change, { action: 'finish' }>
  const after = read(applyChange(before, op, NOW))
  assert.deepEqual([after.plans[0].status, after.plans[0].activity, after.plans[0].minutes, after.plans[0].unlinked.length], ['completed', 'wk:e1', 35, 0])
  assert.equal(after.links[0].to, 'wk:e1')
  assert.throws(() => applyChange(before, { ...op, record: null }, NOW), SportsError)
  const other = rangePlan(TODAY, makePractice('driver', 30, FACTS), { activity: 'wk:e1', status: 'completed' })
  assert.throws(() => applyChange({ ...before, plans: [plan, other] }, op, NOW), /已经算在/)
})

// ---- 小实验 ----
test('an experiment is saved step by step and an older copy cannot overwrite it', () => {
  const experiment = Change.parse({ action: 'experiment', experiment: { id: uuid(), date: TODAY, club: '7号铁', goal: '少一点偏右', a: { left: 1, straight: 5, right: 4 } } }) as Extract<Change, { action: 'experiment' }>
  const one = read(applyChange(data(), experiment, NOW))
  assert.equal(one.experiments[0].rev, 1)
  const two = read(applyChange(one, { action: 'experiment', experiment: { ...one.experiments[0], result: 'unclear' } }, NOW))
  assert.deepEqual([two.experiments[0].rev, two.experiments[0].result], [2, 'unclear'])
  assert.throws(() => applyChange(two, { action: 'experiment', experiment: one.experiments[0] }, NOW), StaleError)
  assert.deepEqual(read(applyChange(two, { action: 'drop-experiment', id: two.experiments[0].id }, NOW)).experiments, [])
  assert.equal(Change.safeParse({ action: 'experiment', experiment: { ...one.experiments[0], goal: ' ' } }).success, false)
})
test('a group with no balls has no percentages, and a spread needs five', () => {
  assert.deepEqual(groupFacts({ left: 0, straight: 0, right: 0, carry: [] }), { balls: 0, straight: null, carry: null, spread: null, carries: 0 })
  assert.equal(groupFacts({ left: 1, straight: 3, right: 0, carry: [150, 152] }).spread, null)
  assert.equal(groupFacts({ left: 0, straight: 0, right: 0, carry: [140, 145, 150, 155, 160] }).carry, 150)
})

// ---- 每支杆 ----
const right = (carry: number, many: number, all = 10): [number, number][] => Array.from({ length: all }, (_, i) => [carry, i < many ? 20 : 0])
test('a club is compared with its last time, and two things changing together is never called a cause', () => {
  const list = [shots('2026-12-10', '7号铁', right(140, 6)), shots('2026-12-20', '7号铁', right(150, 1)), shots('2026-12-20', '1号木', right(210, 1))]
  const swings = [swing('2026-12-20', {}, 3.6), swing('2026-12-10', {}, 3)]
  const v = clubView(list, swings, '7号铁', 'yd')
  assert.deepEqual(v.days.map((d) => [d.date, d.carry, d.right]), [['2026-12-20', 150, 1], ['2026-12-10', 140, 6]])
  assert.match(v.seen[0], /140 变成 150/)
  assert.match(v.maybe[0], /不代表是它引起的/)
  // 角度不一样的挥杆不比
  assert.deepEqual(clubView(list, [swings[0], { ...swings[1], view: 'side' }], '7号铁', 'yd').maybe, [])
})
test('too few balls are not compared', () => {
  const v = clubView([shots('2026-12-10', '7号铁', right(140, 0)), shots('2026-12-20', '7号铁', right(150, 0, 2))], [], '7号铁', 'yd')
  assert.match(v.seen[0], /只有 2 球/)
  assert.deepEqual([v.maybe, v.tries], [[], []])
})

// ---- 挥杆 ----
test('swings are compared only with the same club and camera side, leaving out the doubtful ones', () => {
  const now = swing(TODAY, {}, 3.4)
  now.swings[0] = { ...now.swings[0], riseTop: 90, doubt: true }
  const last = swing('2026-12-20', {}, 3)
  const all = [now, last, swing('2026-12-25', { club: '一号木' }, 9), swing('2026-12-26', { view: 'side' }, 9)]
  const c = compareSwing(now, all)
  assert.equal(c.last?.id, last.id)
  assert.deepEqual([c.rows.find((r) => r.key === 'riseTop')!.now, c.rows.find((r) => r.key === 'riseTop')!.of], [2, 4])
  assert.match(compareHtml(now, all), /比上次大 0.4/)
  assert.match(compareHtml(swing(TODAY, { view: 'unknown' }), all), /看不出来/)
  assert.match(compareHtml(last, all), /第一组/)
})

test('a swing is offered a practice only when that day has exactly one, and names are escaped', () => {
  const s = swing(TODAY)
  const p = (key: string, date = TODAY) => ({ key, date, title: '高尔夫练习', detail: '60 球<b>', minutes: 40, plan: null, linked: [] })
  const desk = { links: [], plans: [], rounds: [{ id: 'r', key: 'golf:r', date: TODAY, name: '<i>x', score: 90 }], clubs: [], practices: [p('wk:1'), p('wk:2', '2026-12-26'), p('wk:3', '2026-12-01')] }
  assert.equal(linkState(s, desk).suggest?.key, 'wk:1')
  assert.deepEqual(linkState(s, desk).practices.map((x: { key: string }) => x.key), ['wk:1', 'wk:2'])
  assert.equal(linkState(s, { ...desk, practices: [p('wk:1'), p('wk:4')] }).suggest, null)
  const html = linkHtml(s, desk, true)
  assert.ok(!/<b>|<i>/.test(html))
  assert.match(linkHtml(s, { ...desk, links: [{ swing: s.id, to: 'wk:1', plan: null, round: 'golf:r', objective: '节奏' }] }), /练习：.*在练：节奏.*之后打的/)
  assert.deepEqual(linkFrom(s, { to: 'plan:abc', objective: ' 节奏 ' }), { swing: s.id, to: null, plan: 'abc', round: null, objective: '节奏' })
  assert.ok(Change.safeParse({ action: 'link', link: linkFrom(s, { to: 'wk:1' }) }).success)
  assert.equal(ballsHtml(s, desk), '')
})

// ---- 一份给页面的材料 ----
test('the golf page starts from the round that was asked for, and from recent rounds when it has no card', () => {
  const bad = round('2026-12-26', (_, par) => ({ score: par + 1, putts: 3 }), { name: 'West Seattle', course: 'west-seattle' })
  const plain = Round.parse({ ...round('2026-12-25', () => ({})), card: [], score: 96 })
  const all = assemble({ today: TODAY, now: '09:00', data: data(), entries: [shots('2026-12-26', '7号铁', right(150, 6))], rounds: [bad, plain], ski: SkiLog.parse({}), swing: { sessions: [swing('2026-12-26')] }, settings: DEFAULT_SETTINGS, missing: [] })
  const desk = golfDesk(all, bad.id)
  assert.equal(desk.from?.id, bad.id)
  assert.equal(desk.chances[0].id, 'three-putt')
  assert.equal(golfDesk(all, plain.id).from, null)
  assert.equal(golfDesk(all, 'nope').chances[0].id, 'three-putt')
  assert.equal(desk.practices.length, 1)
  assert.equal(desk.clubs[0].days[0].swing?.of, 5)
  assert.equal(trainedHtml(desk), '')
  const p = makePractice('putting', 30, FACTS)
  p.blocks[1] = { ...p.blocks[1], done: true, hit: 6, of: 10 }
  assert.match(trainedHtml({ today: TODAY, plans: [rangePlan('2026-12-20', { ...p, keep: '<x>' }, { status: 'completed' })] }), /6\/10。管用的：&lt;x/)
})
