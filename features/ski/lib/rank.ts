// 未来 7 天哪天最值得去：雪票能滑多久、有没有新雪、人多不多、会不会下雨，各给分，加起来排。
// 纯函数，页面上算。分数只用来排先后，页面只显示理由，不显示分数。
import { addDays, holidayName, peakName, planDay, weekday, type DayPlan } from './pass'

export interface SnowDayLite {
  date: string
  snowCm: number
  maxC: number | null
  minC?: number | null
}

export interface RankedDay {
  date: string
  plan: DayPlan
  score: number
  reasons: string[]
  freshCm: number | null // 前一天加当天的降雪（预报或实测）
}

// 从西雅图开过去大约 1 小时。今天剩下的时间要减掉路上这 1 小时。
const DRIVE_MIN = 60

function toMin(t: string): number {
  const [h, m] = t.split(':').map(Number)
  return h * 60 + m
}

/**
 * now 是西雅图现在的时间 'HH:MM'，只用来算今天：
 * 已经关门、或者开过去时只剩不到 1 小时，今天就不推荐；还早的话按到了以后还能滑多久算。
 */
export function rankWeek(today: string, now: string, snowDays: SnowDayLite[], measuredNew24Cm: number | null): RankedDay[] {
  const byDate = new Map(snowDays.map((d) => [d.date, d]))
  const out: RankedDay[] = []
  for (let i = 0; i < 7; i++) {
    const date = addDays(today, i)
    const plan = planDay(date)
    const reasons: string[] = []
    let score = 0
    const skiable = plan.status === 'full' || plan.status === 'after3'
    // 新雪：当天的预报，加上前一天的（今天用测站实测的 24 小时新雪代替前一天）。
    const same = byDate.get(date)
    const before = i === 0 ? measuredNew24Cm : (byDate.get(addDays(date, -1))?.snowCm ?? null)
    const freshCm = same || before !== null ? Math.round(((same?.snowCm ?? 0) + (before ?? 0)) * 10) / 10 : null
    if (!skiable) {
      out.push({ date, plan, score: -1, reasons: [plan.status === 'nopass' ? '雪票这天用不上' : '哪个区都不开'], freshCm })
      continue
    }
    let hours = plan.hours
    if (i === 0) {
      const arrive = Math.max(toMin(plan.from), toMin(now) + DRIVE_MIN)
      const left = (toMin(plan.until) - arrive) / 60
      if (toMin(now) >= toMin(plan.until)) {
        out.push({ date, plan, score: -1, reasons: [`今天 ${plan.until} 已经关门了`], freshCm })
        continue
      }
      if (left < 1) {
        out.push({ date, plan, score: -1, reasons: [`现在出发到了也只剩不到 1 小时（${plan.until} 关门）`], freshCm })
        continue
      }
      if (arrive > toMin(plan.from)) {
        hours = Math.round(left * 10) / 10
        reasons.push(`现在出发，到了还能滑约 ${hours} 小时`)
      }
    }
    score += Math.min(hours, 8) * 5
    if (!reasons.length) reasons.push(plan.peak ? `${peakName(date)}，15:00 后能滑 ${plan.hours} 小时` : `能滑 ${plan.from}–${plan.until}`)
    if (freshCm !== null && freshCm >= 2) {
      score += Math.min(freshCm, 15) * 3
      reasons.push(`新雪约 ${Math.round(freshCm)} cm`)
    }
    const w = weekday(date)
    // 人多不多：雪场没有公布每天的人数，只说圣诞新年这段最忙、平日和夜场人少，所以这里的分差是估的。
    // 圣诞节和元旦当天按周末算。
    const weekend = w === 0 || w === 6 || date.endsWith('-12-25') || date.endsWith('-01-01')
    const holiday = holidayName(date)
    if (holiday && !weekend && holiday === '圣诞新年假期') {
      score += 8
      reasons.push('圣诞新年假期里的平日，比周末人少一些')
    } else if (holiday) {
      const label = date.endsWith('-01-01') ? '元旦' : date.endsWith('-12-25') ? '圣诞节' : `${holiday}的周末`
      reasons.push(weekend ? `${label}，人最多` : `${holiday}人多`)
    } else if (weekend) {
      reasons.push('周末人多')
    } else {
      score += 15
      reasons.push('平日人少')
    }
    if (plan.night) reasons.push('有夜场')
    if (same && same.maxC !== null && same.maxC >= 3) {
      score -= 10
      reasons.push(`山口最高 ${same.maxC}°C，可能下雨或雪湿重`)
    }
    out.push({ date, plan, score, reasons, freshCm })
  }
  return out
}
