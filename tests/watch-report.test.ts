import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import type { Detail } from '../features/watch/details'
import { previousOf, reportOf } from '../features/watch/report'

// 数字和 apple/Tests/ReportTests.swift 一样，保证网站和手机说的是同一句话。
const base = (sport: Detail['sport'], extra: Partial<Detail> = {}): Detail =>
  ({ id: randomUUID(), revision: 1, sport, started: 0, ended: 9000, active: 9000, localDate: '2026-12-31', timezone: 'America/Los_Angeles', runs: [], attempts: [], swings: [], sets: [], card: [], round: false, ...extra }) as Detail
const ski = (drops: number[], speed?: number, extra: Partial<Detail> = {}) =>
  base('ski', { runs: drops.map((descent, i) => ({ id: randomUUID(), start: i * 600, end: i * 600 + 100, level: 'blue', origin: 'estimated', confirmed: true, descent, ...(speed === undefined ? {} : { maxSpeed: speed + i, slope: 20 + i }) })), ...extra })

test('滑雪详情和上次比，和手机说的一样', () => {
  const r = reportOf(ski([200, 262, 240], 10, { effort: 7, recovery: { resting: 58, usualResting: 52 } }), ski([100], 8))
  assert.equal(r.value + r.unit, '3趟')
  assert.equal(r.line, '落差 702 米（2,303 英尺），比上次多 2 趟')
  assert.equal(r.bestTitle, '最快的一趟：第 3 趟')
  assert.deepEqual(r.best[0], { label: '最快 公里/时', value: '43', note: '上次 29' })
  assert.deepEqual(r.tired.map((x) => x.value), ['7 吃力', '58，平时 52'])
  assert.equal(r.chart?.items.length, 3)
  const plain = reportOf(ski([200, 262]))
  assert.equal(plain.bestTitle, '落差最大的一趟：第 2 趟')
  const empty = reportOf(ski([]))
  assert.deepEqual([empty.best, empty.chart, empty.zones, empty.tired], [[], null, [], []])
})
test('抱石按线归在一起，漏了高度也行', () => {
  const at = (i: number, name: string, grade: string, outcome: string, height?: number) => ({ id: randomUUID(), start: i * 200, end: i * 200 + 20, origin: 'estimated', outcome, height, route: { id: '', name, grade } })
  const r = reportOf(base('climb', { attempts: [at(0, '蓝点', 'V5', '掉落', 2), at(1, '蓝点', 'V5', '掉落', 2.5), at(2, '红', 'V4', '完攀')] as Detail['attempts'] }))
  assert.equal(r.line, '完攀 1 次')
  assert.equal(r.bestTitle, '试得最多的线：蓝点 V5')
  assert.deepEqual(r.items.map((x) => x.value), ['2 次，最高 2.5 米', '1 次，完攀'])
  assert.deepEqual(r.tired[0], { label: '平均休息', value: '3:00' })
})
test('练球只比同一支杆，球少时不给平均手速，乱了才说', () => {
  const balls = (turns: number[], extra = {}) => turns.map((turn, i) => ({ id: randomUUID(), time: i, club: '7号铁', status: '已击球', back: 0.9, down: 0.3, turn, hand: 7, ...extra }))
  const now = base('golf', { swings: [...balls([140, 144, 148, 150]), { id: randomUUID(), time: 9, club: '7号铁', status: '试挥' }] as Detail['swings'], trend: { tempo: 1.2 } })
  const r = reportOf(now, base('golf', { swings: balls([160]) as Detail['swings'] }))
  assert.equal(r.line, '试挥 1 次，没算，比上次多 3 球')
  assert.deepEqual(r.best[0], { label: '上杆', value: '146°', note: '上次 160°' })
  assert.ok(!r.best.some((x) => x.label.startsWith('手速')))
  assert.deepEqual(r.messy, [])
  assert.equal(reportOf({ ...now, trend: { tempo: 1.9, pace: 0.67, pulse: 12 } }).messy.length, 3)
})
test('上一场只找同类的、更早的', () => {
  const a = ski([1], undefined, { started: 100 }), b = ski([1], undefined, { started: 200 }), c = base('climb', { started: 250 }), d = ski([1], undefined, { started: 300 })
  assert.equal(previousOf(d, [a, c, b, d])?.id, b.id)
  assert.equal(previousOf(a, [a, b, c, d]), undefined)
  const round = base('golf', { round: true, started: 500 })
  assert.equal(previousOf(round, [base('golf', { started: 400 }), round]), undefined)
})

test('单杆手速可见，标记试挥和缺测，不显示忽略或手动补球', () => {
  const swing = { id: randomUUID(), time: 1, club: '7号铁', status: '试挥', hand: 7, rotation: 25 }
  const swings = [swing, { ...swing, hand: undefined, status: '已击球' },
    { ...swing, hand: 12, status: '忽略' }, { ...swing, rotation: undefined, hand: undefined, status: '已击球' }]
  const report = reportOf(base('golf', { swings: swings as Detail['swings'] }))
  assert.equal(report.value, '2')
  assert.equal(report.practice, 1)
  assert.deepEqual(report.hands, { latest: '25.2 公里/时', count: 1, rows: [
    { label: '2 · 7号铁 · 已击球', value: '未测到', practice: false }, { label: '1 · 7号铁 · 试挥', value: '25.2 公里/时', speed: 7, practice: true },
  ] })
  assert.equal(reportOf(base('ski')).hands, undefined)
})

test('逐杆图用原始速度，超界读数不替代最近有效值，下场不统计练习球', () => {
  const swings = [1, 15, 15.1, 0, NaN].map((hand, time) => ({
    id: randomUUID(), time, club: '7号铁', status: '已击球', hand, rotation: 25,
  })) as Detail['swings']
  const report = reportOf(base('golf', { round: true, swings }))
  assert.equal(report.practice, undefined)
  assert.equal(report.hands?.latest, '54.0 公里/时')
  assert.equal(report.hands?.count, 2)
  assert.deepEqual(report.hands?.rows.map((row) => row.speed), [undefined, undefined, undefined, 15, 1])
})
