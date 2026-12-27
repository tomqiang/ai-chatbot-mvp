'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { accountFetch, accountKey } from '@/shared/lib/accountClient'
import type { AreaId } from '../lib/pass'
import type { DayMore, LogChange, SkillRecord } from '../lib/storage'

export interface DayView extends DayMore {
  date: string
  note: string
  area?: AreaId | null
  minutes?: number | null
  workoutId?: string
  owed?: boolean
  gone?: boolean
  photos?: { id: string; src: string }[]
}
export interface LogView {
  days: DayView[]
  settings: { passPrice: number; origin: string; board: 'ski' | 'snowboard' }
  skills: Record<string, SkillRecord>
  drops?: string[]
  workoutError?: string
}
type Add = Extract<LogChange, { action: 'add' }>

// 山上常常没网：没发出去的先留在这台设备上，按日期一天一份，有网了自动发。同一天发几次都只有一条。
const box = () => accountKey('ski-waiting')
export function readWaiting(): Record<string, Add> {
  try {
    return JSON.parse(localStorage.getItem(box()) || '{}')
  } catch {
    return {}
  }
}
function keepWaiting(all: Record<string, Add>): boolean {
  try {
    if (Object.keys(all).length) localStorage.setItem(box(), JSON.stringify(all))
    else localStorage.removeItem(box())
    return true
  } catch {
    return false
  }
}
class Offline extends Error {}

export function useSkiLog() {
  const [log, setLog] = useState<LogView | null>(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [waiting, setWaiting] = useState<string[]>([]) // 还没发出去的日期
  const live = useRef(true)

  const post = useCallback(async (body: LogChange) => {
    const res = await accountFetch('/api/ski/log', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch((e) => {
      throw e instanceof TypeError ? new Offline('没连上网。') : e
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(data.error || `没存上（${res.status}）`)
    return data as LogView
  }, [])

  const change = useCallback(
    async (body: LogChange): Promise<boolean> => {
      setSaving(true)
      setError('')
      try {
        const next = await post(body)
        if (live.current) setLog(next)
        if (body.action === 'add' || body.action === 'remove') {
          const { [body.date]: _sent, ...rest } = readWaiting()
          keepWaiting(rest)
          setWaiting(Object.keys(rest))
        }
        return true
      } catch (e) {
        if (e instanceof Offline && body.action === 'add') {
          const all = { ...readWaiting(), [body.date]: body }
          if (keepWaiting(all)) {
            setWaiting(Object.keys(all))
            return true
          }
        }
        setError(e instanceof Offline ? '没连上网，这一下没存上，请再点一次。' : (e as Error).message)
        return false
      } finally {
        setSaving(false)
      }
    },
    [post]
  )

  const flush = useCallback(async () => {
    for (const body of Object.values(readWaiting())) if (!(await change(body)) || readWaiting()[body.date]) return
  }, [change])

  const load = useCallback(async () => {
    setError('')
    try {
      const res = await accountFetch('/api/ski/log', { cache: 'no-store' })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || `没读出来（${res.status}）`)
      if (!live.current) return
      setLog(data)
      // 上次没写进健身记录的，打开时自动补一次
      if (data.drops?.length || data.days.some((d: DayView) => d.owed)) void change({ action: 'sync' })
    } catch (e) {
      if (live.current) setError(e instanceof TypeError ? '没连上网。' : (e as Error).message)
    }
  }, [change])

  useEffect(() => {
    live.current = true
    setWaiting(Object.keys(readWaiting()))
    void load().then(flush)
    const back = () => void flush()
    window.addEventListener('online', back)
    return () => {
      live.current = false
      window.removeEventListener('online', back)
    }
  }, [load, flush])

  return { log, error, saving, waiting, change, reload: load }
}
