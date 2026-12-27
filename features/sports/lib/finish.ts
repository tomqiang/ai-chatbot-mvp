import { ownerKey } from '@/features/workout/lib/auth'
import { addEntries } from '@/features/workout/lib/storage'
import { isGolfEntry } from './clubs'
import { ballsDone, resultLine } from './practice'
import type { Change } from './schema'
import { change, getData, SportsError, type SportsData } from './storage'

/**
 * 练完一次高尔夫练习。先在健身记录里写一条，再把计划标成完成。
 * 送达编号就是计划的编号，所以断网重试、点两下、开两个页面，都只会有一条。
 * 今天已经自己记过这次练习的（record 有值），就接上那条，不再加。
 */
export async function finishPractice(user: string, op: Extract<Change, { action: 'finish' }>): Promise<SportsData> {
  const plan = (await getData(user)).plans.find((p) => p.id === op.id)
  if (!plan) throw new SportsError('这项计划已经不在了。')
  let record = op.record ?? plan.activity
  if (!record) {
    const clubs = [...new Set(op.practice.blocks.flatMap((b) => (b.done && b.club ? [b.club] : [])))]
    const balls = ballsDone(op.practice)
    const line = resultLine(op.practice)
    const note = [plan.title, line, op.practice.keep && `管用：${op.practice.keep}`].filter(Boolean).join('。').slice(0, 300)
    const [entry] = await addEntries(
      user,
      plan.date,
      `${plan.title}（从运动教练记的）`,
      'manual',
      [{ sport: 'golf', golf: { mode: 'session', balls: balls || null, place: op.place || null, clubs }, note, minutes: op.minutes }],
      undefined,
      { id: plan.id, owner: ownerKey(user), at: new Date().toISOString() }
    )
    if (!isGolfEntry(entry)) throw new SportsError('这次练习记过，但在健身记录里删掉了。要的话在健身记录里重新记一笔。')
    record = `wk:${entry.id}`
  }
  return change(user, { ...op, record })
}
