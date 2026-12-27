import test from 'node:test'
import assert from 'node:assert/strict'
import { rankWeek } from '../features/ski/lib/rank'
import { departureTip, holidayName, peakName, planDay } from '../features/ski/lib/pass'

const noSnow: { date: string; snowCm: number; maxC: number | null }[] = []
const first = (r: ReturnType<typeof rankWeek>) => [...r].sort((a, b) => b.score - a.score)[0]

test('今天全部关门后不再推荐今天', () => {
  // 12/26 周六，West 开到 21:00；22:58 已经关门
  const r = rankWeek('2026-12-26', '22:58', noSnow, 14)
  const today = r.find((d) => d.date === '2026-12-26')!
  assert.equal(today.score, -1)
  assert.match(today.reasons[0], /已经关门/)
  assert.notEqual(first(r).date, '2026-12-26')
})

test('开过去只剩不到 1 小时也不推荐今天', () => {
  const today = rankWeek('2026-12-26', '20:10', noSnow, 0).find((d) => d.date === '2026-12-26')!
  assert.equal(today.score, -1)
  assert.match(today.reasons[0], /不到 1 小时/)
})

test('晚上还来得及时，按到了以后剩下的时间算', () => {
  const r = rankWeek('2026-12-26', '17:00', noSnow, 0)
  const today = r.find((d) => d.date === '2026-12-26')!
  assert.ok(today.score >= 0)
  assert.match(today.reasons[0], /还能滑约 3 小时/)
  // 一早看，今天按整个 15:00-21:00 算，分数更高
  const morning = rankWeek('2026-12-26', '08:00', noSnow, 0).find((d) => d.date === '2026-12-26')!
  assert.ok(morning.score > today.score)
})

test('假期里的平日比假期周末人少，比普通平日人多', () => {
  const holidayWeekday = rankWeek('2026-12-27', '08:00', noSnow, 0).find((d) => d.date === '2026-12-28')! // 周一
  const holidayWeekend = rankWeek('2026-12-27', '08:00', noSnow, 0).find((d) => d.date === '2027-01-02')! // 周六
  const plainWeekday = rankWeek('2027-01-04', '08:00', noSnow, 0).find((d) => d.date === '2027-01-06')! // 周三，有夜场
  assert.match(holidayWeekday.reasons.join(), /假期里的平日/)
  assert.match(holidayWeekend.reasons.join(), /周末/)
  assert.ok(holidayWeekday.score > holidayWeekend.score)
  assert.ok(plainWeekday.score > holidayWeekday.score)
})

test('假期和高峰日都写出名字', () => {
  assert.equal(holidayName('2026-12-28'), '圣诞新年假期')
  assert.equal(holidayName('2027-01-18'), '马丁·路德·金纪念日')
  assert.equal(holidayName('2027-02-15'), '总统日')
  assert.equal(holidayName('2027-01-12'), null)
  assert.equal(peakName('2026-12-28'), '圣诞新年高峰日')
  assert.equal(peakName('2027-01-09'), '1、2 月的周末是高峰日')
  assert.equal(peakName('2027-01-12'), null)
  assert.doesNotMatch(departureTip(planDay('2026-12-28')), /^假期/)
})
