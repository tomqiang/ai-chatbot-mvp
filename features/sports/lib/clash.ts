import { toMinutes } from './dates'

// 时间撞不撞。单独放，页面能用，不用带上整个活动列表的代码。
interface Slot {
  date: string
  start: string | null
  minutes: number | null
}
/** 同一天、时间撞上的。没写开始时间的不算撞，没写多久的按一小时。 */
export function overlaps(a: Slot, b: Slot): boolean {
  if (a.date !== b.date || !a.start || !b.start) return false
  const at = (p: Slot) => [toMinutes(p.start!), toMinutes(p.start!) + (p.minutes ?? 60)]
  const [a0, a1] = at(a)
  const [b0, b1] = at(b)
  return a0 < b1 && b0 < a1
}
export const overlapsWith = <T extends Slot & { status: string }>(slot: Slot, plans: T[]) => plans.filter((p) => (p.status === 'planned' || p.status === 'in_progress') && overlaps(slot, p))
