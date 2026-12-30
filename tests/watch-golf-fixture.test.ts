import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Session, ordinary } from '../features/watch/model'
import type { Detail } from '../features/watch/details'
import { reportOf } from '../features/watch/report'

// 这份样本由手机应用的真实上传代码写出，见 apple/Tests/GolfFixtureTests.swift。两边说的必须一样。
type Pair = { label: string; value: string }
type Case = { name: string; session: { swings: { status: string }[] }; previous?: object
  says: { value: string; unit: string; line: string; bestTitle: string; best: (Pair & { note: string })[]; items: Pair[]; latest: string; readings: number; hands: Pair[] } }
const cases: Case[] = JSON.parse(readFileSync('tests/fixtures/watch-golf.json', 'utf8'))
const detail = (raw: object): Detail => {
  const { owner: _owner, schemaVersion: _version, ...rest } = Session.parse(raw)
  return rest
}

test('样本够全：有试挥、缺读数、手工补球和上次', () => {
  assert.equal(cases.length, 7)
  assert.ok(cases.every((c) => !c.session.swings.some((x) => x.status === '忽略')), '忽略的不该上传')
  assert.equal(cases[0].session.swings.length, 4)
})
for (const c of cases) {
  test('手机和网站说的一样：' + c.name, () => {
    const now = detail(c.session)
    const r = reportOf(now, c.previous && detail(c.previous))
    assert.deepEqual([r.value, r.unit, r.line, r.bestTitle], [c.says.value, c.says.unit, c.says.line, c.says.bestTitle])
    assert.deepEqual(r.best.map((x) => ({ label: x.label, value: x.value, note: x.note ?? '' })), c.says.best)
    assert.deepEqual(r.items.map((x) => ({ label: x.label, value: x.value })), c.says.items)
    assert.equal(r.hands?.latest ?? '', c.says.latest)
    assert.equal(r.hands?.count, c.says.readings)
    assert.deepEqual(r.hands?.rows.map((x) => ({ label: x.label, value: x.value })), c.says.hands)
    // 健身记录里的球数也是同一个数。
    const [row] = ordinary(Session.parse(c.session))
    assert.ok(row.sport === 'golf' && row.golf.mode === 'session' && String(row.golf.balls) === c.says.value)
  })
}
