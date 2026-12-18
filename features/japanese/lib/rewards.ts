export type Rewards = { xp: number; day: string; answers: number; shadows: number; streak: number; best: number }
export const emptyRewards: Rewards = { xp: 0, day: '', answers: 0, shadows: 0, streak: 0, best: 0 }
export type Task = 'correct' | 'attempt' | 'shadow'
export function dayKey(date = new Date()) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].join('-')
}
export function today(r: Rewards, day = dayKey()) {
  return day === r.day ? r : { ...r, day, answers: 0, shadows: 0 }
}
export function reward(r: Rewards, task: Task, date = new Date()): Rewards {
  const day = dayKey(date)
  const yesterday = new Date(date)
  yesterday.setDate(date.getDate() - 1)
  const streak = day === r.day ? r.streak : r.day === dayKey(yesterday) ? r.streak + 1 : 1
  const prev = today(r, day)
  const shadow = task === 'shadow'
  const answers = prev.answers + Number(!shadow)
  const shadows = prev.shadows + Number(shadow)
  const bonus = (!shadow && answers === 10) || (shadow && shadows === 3) ? 10 : 0
  return { day, streak, best: Math.max(streak, r.best), answers, shadows, xp: r.xp + bonus + (shadow ? 5 : task === 'correct' ? 3 : 1) }
}
