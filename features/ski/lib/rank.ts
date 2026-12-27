// 未来 7 天哪天最值得去：雪票能滑多久、有没有新雪、人多不多、会不会下雨，各给分，加起来排。
// 纯函数，页面上算。分数只用来排先后，页面只显示理由，不显示分数。
import { addDays, planDay, weekday, type DayPlan } from './pass'

export interface SnowDayLite {
  date: string
  snowCm: number
  maxC: number | null
}

export interface RankedDay {
  date: string
  plan: DayPlan
  score: number
  reasons: string[]
  freshCm: number | null // 前一天加当天的降雪（预报或实测）
}

export function rankWeek(today: string, snowDays: SnowDayLite[], measuredNew24Cm: number | null): RankedDay[] {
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
    score += Math.min(plan.hours, 8) * 5
    reasons.push(plan.peak ? `高峰日，15:00 后能滑 ${plan.hours} 小时` : `能滑 ${plan.from}–${plan.until}`)
    if (freshCm !== null && freshCm >= 2) {
      score += Math.min(freshCm, 15) * 3
      reasons.push(`新雪约 ${Math.round(freshCm)} cm`)
    }
    const w = weekday(date)
    if (w === 0 || w === 6 || plan.holiday) reasons.push(plan.holiday ? '假期人多' : '周末人多')
    else {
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
