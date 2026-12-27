'use client'

import { ask } from '@/shared/ui/ask'
import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { addDays } from '../lib/dates'
import { isStrength } from '../lib/kind'
import { pickToday, type TodayPick } from '../lib/pick'
import type { Entry } from '../lib/schema'
import { api, cached } from './client'
import { draftKey, repeatKey } from './Routines'
import { useSettings } from './SettingsContext'
import s from './workout.module.css'

const NONE: Entry[] = []

/** 把推荐的动作交给训练页。已经有训练在进行时先问，返回要不要打开训练页。运动教练也用它。 */
export async function beginPick(pick: TodayPick, owner: string): Promise<boolean> {
  if (localStorage.getItem(draftKey(owner))) return ask('你还有训练在进行。先回去完成它？', { yes: '回去训练' })
  const moves = pick.moves.map((m) => ({
    name: m.name,
    chooseWeight: m.chooseWeight,
    targets: Array.from({ length: Math.max(1, m.sets) }, () => ({ weight: m.weight, reps: m.reps })),
  }))
  sessionStorage.setItem(repeatKey(owner), JSON.stringify({ moves, unit: pick.unit, rest: 90 }))
  return true
}

// 今天练什么 on the log page: the areas trained least this week and the
// exercises done most for them, with weights from the log. One tap starts the
// workout with them. No AI. Hidden once a gym workout is under way or done today.
export function useTodayPick({ today, todayEntries, active }: { today: string; todayEntries: Entry[] | null; active: boolean }) {
  const { owner, settings } = useSettings()
  const router = useRouter()
  const from = addDays(today, -56)
  const to = addDays(today, -1)
  const [earlier, setEarlier] = useState<Entry[] | null>(() => cached.list(from, to)?.entries ?? null)
  const [error, setError] = useState('')

  const enabled = !active && todayEntries !== null && !todayEntries.some(isStrength)
  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    api
      .list(from, to)
      .then((res) => {
        if (!cancelled) setEarlier(res.entries)
      })
      .catch(() => {
        if (!cancelled) setEarlier(null)
      })
    return () => {
      cancelled = true
    }
  }, [from, to, enabled])

  const todays = todayEntries ?? NONE
  const pick = useMemo(
    () => (earlier === null || todayEntries === null ? null : pickToday([...earlier, ...todays], settings, today)),
    [earlier, todayEntries, todays, settings, today]
  )

  async function start() {
    if (!pick) return
    try {
      if (await beginPick(pick, owner)) router.push('/apps/workout/live')
    } catch {
      setError('请允许本机存储后再试。')
    }
  }

  return { pick: enabled && pick?.moves.length && owner ? pick : null, start, error }
}

export function PickDetails({ pick }: { pick: ReturnType<typeof pickToday> }) {
  const [open, setOpen] = useState(false)
  return (
    <div className={s.pickHead}>
      <button type="button" className={s.pickToggle} aria-expanded={open} onClick={() => setOpen(!open)}>
        <strong>今日推荐 · {pick.areas.map((a) => a.name).join('、')}</strong>
        <span>{open ? '收起 ↑' : `${pick.moves.length} 个动作 ↓`}</span>
      </button>
      {open && (
        <ul className={s.pickList}>
          {pick.moves.map((m) => (
            <li key={m.name}>
              <span className={s.pickName}>{m.name}</span>
              <span className={s.pickPlan}>
                {m.chooseWeight ? '自选重量' : m.weight ? `${m.weight} ${pick.unit}` : '自重'} × {m.reps ?? '?'} 次 × {m.sets} 组
              </span>
              {!m.chooseWeight && <span className={s.pickNote}>{m.note}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
