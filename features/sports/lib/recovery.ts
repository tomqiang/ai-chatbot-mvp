import { recent, streak, type Activity } from './activity'
import { duration, relativeDay } from './dates'
import type { Checkin } from './schema'

// 身体状态：只复述记下来的和自己填的，不打分，也不推测恢复了百分之几。

export interface Body {
  checkin: Checkin | null
  tired: boolean // 自己说累（腿或整体）
  legsTired: boolean
  armsTired: boolean
  pain: boolean
  legsUsed: string | null // 昨天或今天用腿用得多，写明是什么
  streak: number
  notes: string[]
}

const BIG_SKI = 150 // 滑满两个半小时算用腿多
const BIG_ROUND = 200

export function readBody(checkin: Checkin | null, activities: Activity[], today: string): Body {
  const near = recent(activities, today, 2)
  const used = near.find((a) => (a.sport === 'ski' && ((a.minutes ?? 0) >= BIG_SKI || (a.felt ?? 0) >= 4)) || (a.sport === 'gym' && a.legs) || (a.sport === 'golf_round' && (a.minutes ?? 0) >= BIG_ROUND))
  const legsUsed = used ? `${relativeDay(used.date, today)}${used.sport === 'gym' ? '练了腿' : `${used.sport === 'ski' ? '滑雪' : '打球'}${used.minutes ? ` ${duration(used.minutes)}` : ''}`}` : null
  const days = streak(activities, today)
  const legsTired = (checkin?.legs ?? 0) >= 4
  const armsTired = (checkin?.arms ?? 0) >= 4
  const low = checkin?.overall != null && checkin.overall <= 2
  const notes: string[] = []
  if (checkin?.legs) notes.push(`你填的腿部疲劳是 ${checkin.legs}/5。`)
  if (checkin?.arms && armsTired) notes.push(`上肢疲劳是 ${checkin.arms}/5。`)
  if (low) notes.push(`你填的整体状态是 ${checkin!.overall}/5。`)
  if (checkin?.sleep && checkin.sleep <= 2) notes.push(`睡眠你填了 ${checkin.sleep}/5。`)
  if (legsUsed) notes.push(`${legsUsed}${used?.felt ? `，滑完记的腿累是 ${used.felt}/5` : ''}。`)
  if (days >= 4) notes.push(`已经连着动了 ${days} 天。`)
  return { checkin, tired: legsTired || low, legsTired, armsTired, pain: checkin?.pain ?? false, legsUsed, streak: days, notes }
}
