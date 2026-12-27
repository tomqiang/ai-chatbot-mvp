// 记下滑雪的那天，同时在健身记录里存一条：练了「滑雪」，不记组数，带上时长和区域。
// 健身记录的统计和日历会把这天算作运动日；删掉滑雪记录时也一起删掉。
import { addEntries, deleteEntry, getEntry, updateEntry } from '@/features/workout/lib/storage'
import type { EntryBody } from '@/features/workout/lib/schema'
import { AREAS, type AreaId } from './pass'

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

/** 新建或更新健身记录里的那条，返回它的 id。 */
export async function upsertSkiWorkout(
  user: string,
  date: string,
  existingId: string | undefined,
  area: AreaId | null,
  minutes: number | null,
  note: string,
): Promise<string> {
  const body = skiWorkoutBody(area, minutes, note)
  if (existingId && (await getEntry(user, existingId))) {
    const updated = await updateEntry(user, existingId, date, body)
    if (updated) return existingId
  }
  const hours = minutes ? `，${Math.round((minutes / 60) * 10) / 10} 小时` : ''
  const [entry] = await addEntries(user, date, `滑雪${hours}（从滑雪 App 记的）`, 'manual', [body])
  return entry.id
}

export async function removeSkiWorkout(user: string, id: string | undefined): Promise<void> {
  if (id) await deleteEntry(user, id)
}
