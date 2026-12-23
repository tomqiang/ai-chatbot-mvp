import test from 'node:test'
import assert from 'node:assert/strict'
import { addTry, backToBack, dropTry, fading, moveTries, plan, summary, tryProblem, weakness } from '../features/climb/lib/plan'
import { Change, Line, type Try, type Why } from '../features/climb/lib/schema'
import { trackerBody } from '../features/climb/lib/tracker'
import type { Entry } from '../features/workout/lib/schema'

const holds = Array.from({ length: 8 }, (_, i) => ({ id: `hold-${i + 1}`, x: 0.5, y: 1 - i / 8 }))
let n = 0
// go(5, 'foot')：从头爬掉在第 5 步；go(null, null, 4, 6)：4 到 6 过了
const go = (fell: number | null, why: Why | null = null, from = 1, to = 8, day = '2026-12-22'): Try => ({
  id: `try-${++n}`,
  day,
  at: new Date(Date.UTC(2026, 11, 22) + n * 60000).toISOString(),
  from: from === 1 ? null : `hold-${from}`,
  to: to === 8 ? null : `hold-${to}`,
  fell: fell ? `hold-${fell}` : null,
  why,
})
const line = (tries: Try[] = [], more: Partial<Line> = {}) =>
  Line.parse({ id: '00000000-0000-4000-8000-000000000001', name: '粉色大仰角', gym: null, color: '粉', grade: null, angle: 'overhang', w: 900, h: 1200, holds, createdAt: '', updatedAt: '', tries, ...more })

test('counts where and why, and only starts from the bottom raise the high point', () => {
  const s = summary(line([go(3, 'hand'), go(5, 'foot'), go(5, 'foot'), go(5, 'swing'), go(8, 'pump', 6)]))
  assert.deepEqual(s.falls, [0, 0, 1, 0, 3, 0, 0, 1])
  assert.equal(s.best, 5)
  assert.deepEqual([s.crux?.step, s.crux?.count, s.crux?.why], [5, 3, 'foot'])
  assert.equal(s.whys[0].why, 'foot')
  assert.equal(s.sent, null)
})

test('three falls at one step split it out, then link, then the whole line', () => {
  const now = (list: Try[]) => {
    const p = plan(line(list)).now
    return p && [p.from, p.to]
  }
  const falls = [go(5, 'foot'), go(5, 'foot')]
  assert.deepEqual(now(falls), [1, 8])
  falls.push(go(5, 'foot'))
  assert.deepEqual(now(falls), [4, 6])
  const once = [...falls, go(null, null, 4, 6)]
  assert.deepEqual(now(once), [4, 6])
  const twice = [...once, go(null, null, 4, 6)]
  assert.deepEqual(now(twice), [3, 8])
  // 连的时候掉在后面，不算回到原点
  assert.deepEqual(now([...twice, go(7, 'pump', 3)]), [3, 8])
  assert.deepEqual(now([...twice, go(null, null, 3)]), [1, 8])
  // 又掉在同一步，就回去拆开练
  assert.deepEqual(now([...twice, go(5, 'foot', 3)]), [4, 6])
  assert.equal(plan(line([...twice, go(null)])).now, null)
})

test('the plan stays inside the line at both ends', () => {
  for (const step of [1, 2, 7, 8]) {
    for (const x of plan(line([go(step, 'hand'), go(step, 'hand'), go(step, 'hand')])).steps) assert.ok(x.from >= 1 && x.to <= 8 && x.from < x.to, `${step}: ${x.text}`)
  }
  const short = plan(line([], { holds: holds.slice(0, 3), tries: [1, 2, 3].map(() => ({ ...go(2, 'hand'), to: null })) }))
  assert.deepEqual(short.steps.map((x) => [x.from, x.to]), [[1, 3]])
})

test('passing a section from the middle is not a send', () => {
  assert.equal(summary(line([go(null, null, 4)])).sent, null)
  assert.equal(summary(line([go(null, null, 1, 6)])).sent, null)
  assert.equal(summary(line([go(null)])).sent, '2026-12-22')
})

test('the same try twice counts once, and undo removes it', () => {
  const t = go(5, 'foot')
  const once = addTry(line(), t)
  assert.equal(addTry(once, t).tries.length, 1)
  assert.equal(dropTry(once, t.id).tries.length, 0)
})

test('deleting a hold moves its falls to the next one still there', () => {
  const t = go(5, 'foot', 4, 6)
  assert.deepEqual(moveTries(holds, holds.filter((h) => h.id !== 'hold-5'), [t])[0].fell, 'hold-6')
  const last = go(8, 'foot')
  assert.equal(moveTries(holds, holds.slice(0, 7), [last])[0].fell, 'hold-7')
  assert.equal(moveTries(holds, [{ id: 'brand-new', x: 0, y: 0 }], [t])[0].fell, 'brand-new')
})

test('adding a hold above the top does not turn old tries into sends', () => {
  const send = go(null)
  const taller = [...holds, { id: 'hold-9', x: 0.5, y: 0.05 }]
  const moved = moveTries(holds, taller, [send])
  assert.equal(moved[0].to, 'hold-8') // pinned to the top it was climbed to
  assert.equal(summary(line(moved, { holds: taller })).sent, null)
  // Deleting the top shortens the line; the send still counts.
  const shorter = holds.slice(0, 7)
  assert.equal(summary(line(moveTries(holds, shorter, [send]), { holds: shorter })).sent, '2026-12-22')
})

test('a try has to fit the line and not be dated in the future', () => {
  const l = line()
  assert.equal(tryProblem(l, go(5, 'foot'), '2026-12-22'), null)
  assert.match(tryProblem(l, go(5, 'foot', 6, 8), '2026-12-22') ?? '', /范围内/) // fell before the start
  assert.match(tryProblem(l, go(null, null, 6, 4), '2026-12-22') ?? '', /起步/)
  assert.match(tryProblem(l, { ...go(5, 'foot'), fell: 'hold-99' }, '2026-12-22') ?? '', /岩点改过了/)
  assert.match(tryProblem(l, go(5, 'foot', 1, 8, '2027-01-01'), '2026-12-22') ?? '', /未来/)
  assert.equal(tryProblem(l, go(5, 'foot', 1, 8, '2026-12-24'), '2026-12-22'), null) // timezone slack
  const id = '00000000-0000-4000-8000-000000000001'
  assert.equal(Change.safeParse({ action: 'try', id, item: { ...go(null), why: 'foot' } }).success, false)
  assert.equal(Change.safeParse({ action: 'try', id, item: { ...go(5, 'foot'), why: null } }).success, false)
  assert.equal(Change.safeParse({ action: 'try', id, item: go(5, 'foot') }).success, true)
})

test('one tracker problem per line per day; what was added there by hand stays', () => {
  const l = line([go(5, 'foot'), go(6, 'hand'), go(null, null, 4, 6), go(2, 'fear', 1, 8, '2026-12-21')])
  const body = trackerBody(l, '2026-12-22')
  assert.ok(body?.sport === 'climb')
  assert.deepEqual(body.climb.problems, [{ project: '粉色大仰角', grade: null, color: '粉', angle: 'overhang', attempts: 3, sent: false }])
  assert.match(body.note!, /^磕线：最高到第 6 步/)
  assert.equal(trackerBody(l, '2026-12-01'), null)
  const other = { grade: 'V4', color: null, attempts: 1, sent: true, angle: null } as const
  const old: Entry = { id: 'e', date: '2026-12-22', createdAt: '', raw: '', source: 'manual', sport: 'climb', note: '手有点酸', minutes: 90, climb: { gym: null, problems: [other, body.climb.problems[0]] } }
  const next = trackerBody({ ...l, name: '新名字' }, '2026-12-22', old, '粉色大仰角')
  assert.ok(next?.sport === 'climb')
  assert.deepEqual(next.climb.problems[0], other)
  assert.equal(next.climb.problems[1].project, '新名字')
  assert.deepEqual([next.note, next.minutes], ['手有点酸', 90])
  // The linked entry no longer names this line: add beside the other line, never over it.
  const renamed: Entry = { ...old, climb: { gym: null, problems: [{ ...other, project: '别的线' }] } }
  const added = trackerBody(l, '2026-12-22', renamed, '粉色大仰角')
  assert.ok(added?.sport === 'climb')
  assert.deepEqual(added.climb.problems.map((p) => p.project), ['别的线', '粉色大仰角'])
})

test('says to stop when the high point keeps dropping, and warns on back-to-back days', () => {
  assert.equal(fading(line([go(7, 'hand'), go(6, 'hand'), go(5, 'hand'), go(4, 'hand'), go(5, 'hand')]), '2026-12-22'), true)
  assert.equal(fading(line([go(5, 'hand'), go(5, 'hand'), go(5, 'hand'), go(4, 'hand'), go(5, 'hand')]), '2026-12-22'), false)
  const before = line(Array.from({ length: 5 }, () => go(5, 'foot', 1, 8, '2026-12-21')))
  assert.equal(backToBack([before], '2026-12-22'), true)
  assert.equal(backToBack([before], '2026-12-23'), false)
})

test('weakness waits for ten falls and prefers steep lines', () => {
  const steep = line(Array.from({ length: 10 }, () => go(5, 'foot')))
  const slab = line(Array.from({ length: 12 }, () => go(5, 'fear')), { angle: 'slab' })
  assert.equal(weakness([line([go(5, 'foot')])]).enough, false)
  const w = weakness([steep, slab])
  assert.deepEqual([w.steep, w.enough, w.whys[0].why], [true, true, 'foot'])
})
