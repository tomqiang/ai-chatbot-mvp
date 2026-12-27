// 记下滑雪的那天，同时在健身记录里存一条：练了「滑雪」，不记组数，带上时长和区域。
// 健身记录的统计和日历会把这天算作运动日；删掉滑雪记录时也一起删掉。
import { ownerKey } from '@/features/workout/lib/auth'
import { addEntries, deleteEntry, updateEntry } from '@/features/workout/lib/storage'
import type { EntryBody } from '@/features/workout/lib/schema'
import { AREAS, type AreaId } from './pass'
import { updateLog, type SkiDay, type SkiLog } from './storage'

export function skiWorkoutBody(area: AreaId | null, minutes: number | null, note: string): EntryBody {
  const areaName = area ? AREAS.find((a) => a.id === area)?.name ?? '' : ''
  const text = [areaName, note.trim()].filter(Boolean).join(' · ')
  return {
    sport: 'gym',
    gym: { exercise: '滑雪', sets: [], weightUnit: 'lb', session: true },
    minutes: minutes ?? null,
    note: (text ? `The Summit · ${text}` : 'The Summit').slice(0, 300),
  }
}

const same = (a: SkiDay, b: SkiDay | undefined) => !!b && a.note === b.note && a.area === b.area && a.minutes === b.minutes && a.syncId === b.syncId

/** 健身记录里那条现在怎样。写的时候总用同一个送达编号，重试多少次都只有一条。 */
export async function writeSkiWorkout(user: string, day: SkiDay): Promise<Pick<SkiDay, 'workoutId' | 'gone'>> {
  const body = skiWorkoutBody(day.area ?? null, day.minutes ?? null, day.note)
  if (day.workoutId) return (await updateEntry(user, day.workoutId, day.date, body)) ? { workoutId: day.workoutId } : { gone: true }
  if (!day.syncId) throw new Error('这天没有送达编号')
  const hours = day.minutes ? `，${Math.round((day.minutes / 60) * 10) / 10} 小时` : ''
  const [entry] = await addEntries(user, day.date, `滑雪${hours}（从滑雪 App 记的）`, 'manual', [body], undefined, { id: day.syncId, owner: ownerKey(user), at: new Date().toISOString() })
  // 上一次其实写成了、随后在健身记录里被删掉：不补回来
  if (!entry) return { gone: true }
  // 上一次写成了但这边没记住，这次内容可能又改过，按最新的写
  await updateEntry(user, entry.id, day.date, body)
  return { workoutId: entry.id }
}

/**
 * 把欠健身记录的都补上：没写进去的写一次，没删掉的删一次。写不成的留着下次再试，
 * 滑雪日记自己不受影响。返回最新的日记和一句提示。
 */
export async function settle(user: string, log: SkiLog): Promise<SkiLog & { workoutError?: string }> {
  const owed = log.days.filter((d) => d.owed)
  const drops = log.drops ?? []
  if (!owed.length && !drops.length) return log
  const wrote = new Map<string, { day: SkiDay; result: Pick<SkiDay, 'workoutId' | 'gone'> }>()
  const dropped = new Set<string>()
  let failed = 0
  for (const day of owed)
    await writeSkiWorkout(user, day)
      .then((result) => wrote.set(day.date, { day, result }))
      .catch((error) => {
        failed++
        console.error('Ski → workout sync failed:', error)
      })
  for (const id of drops)
    await deleteEntry(user, id)
      .then(() => dropped.add(id))
      .catch((error) => {
        failed++
        console.error('Ski → workout delete failed:', error)
      })
  const next = await updateLog(user, (now) => {
    const left = (now.drops ?? []).filter((id) => !dropped.has(id))
    // 写的时候这天在别处被删了：刚写进去的那条也要删
    for (const [date, { result }] of wrote) if (result.workoutId && !now.days.some((d) => d.date === date)) left.push(result.workoutId)
    return {
      ...now,
      drops: left.length ? left : undefined,
      days: now.days.map((d) => {
        const w = wrote.get(d.date)
        if (!w) return d
        const { owed: _owed, ...rest } = d
        // 写的时候内容又改了，那一次的改动还欠着
        return { ...rest, ...w.result, ...(same(d, w.day) ? {} : { owed: true }) }
      }),
    }
  })
  return failed ? { ...next, workoutError: '健身记录那边还没同步好，滑雪日记已经存了。' } : next
}

/** 健身记录里那条删掉以后，用户要重新记一条：换一个送达编号再写。 */
export const relink = (log: SkiLog, date: string, syncId: string): SkiLog => ({
  ...log,
  days: log.days.map((d) => {
    if (d.date !== date || !d.gone) return d
    const { gone: _gone, workoutId: _old, ...rest } = d
    return { ...rest, syncId, owed: true }
  }),
})
