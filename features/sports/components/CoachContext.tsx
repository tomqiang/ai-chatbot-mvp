'use client'

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { accountFetch } from '@/shared/lib/accountClient'
import type { Overview } from '../lib/load'
import type { Change } from '../lib/schema'

// 教练几个页面共用的一份数据：换标签不重新读，改完一项用服务器带回来的新一份。

interface Value {
  data: Overview | null
  error: string
  busy: boolean
  note: { text: string; bad: boolean } | null
  reload: () => Promise<void>
  send: (change: Change, done?: string) => Promise<boolean>
  say: (text: string, bad?: boolean) => void
}
const Ctx = createContext<Value | null>(null)

export function useCoach(): Value {
  const value = useContext(Ctx)
  if (!value) throw new Error('CoachProvider 不在外面')
  return value
}

const STALE = 2 * 60_000

export async function sportsApi<T>(path: string, change?: Change): Promise<T> {
  const res = await accountFetch(path, change ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(change) } : undefined).catch((e) => {
    throw e instanceof TypeError ? new Error(change ? '没连上网，这一下没存上，请再点一次。' : '没连上网。') : e
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw Object.assign(new Error(body.error || `没成功（${res.status}）`), { status: res.status })
  return body as T
}

export function CoachProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<Overview | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<Value['note']>(null)
  const seq = useRef(0)
  const at = useRef(0)
  const timer = useRef<ReturnType<typeof setTimeout>>()
  const lock = useRef(false)

  const say = useCallback((text: string, bad = false) => {
    setNote({ text, bad })
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setNote(null), bad ? 7000 : 3500)
  }, [])

  const reload = useCallback(async () => {
    const mine = ++seq.current
    try {
      const next = await sportsApi<Overview>('/api/sports/overview')
      if (mine !== seq.current) return
      at.current = Date.now()
      setData(next)
      setError('')
    } catch (e) {
      if (mine === seq.current) setError((e as Error).message)
    }
  }, [])

  const send = useCallback(
    async (change: Change, done = '') => {
      if (lock.current) return false
      lock.current = true
      setBusy(true)
      const mine = ++seq.current // 正在读的旧数据回来时不盖掉这次的
      try {
        const next = await sportsApi<Overview>('/api/sports', change)
        if (mine === seq.current) {
          at.current = Date.now()
          setData(next)
          setError('')
        }
        if (done) say(done)
        return true
      } catch (e) {
        say((e as Error).message, true)
        if ((e as { status?: number }).status === 409) void reload()
        return false
      } finally {
        lock.current = false
        setBusy(false)
      }
    },
    [reload, say]
  )

  useEffect(() => {
    void reload()
    // 从球场日记记完一场回来、隔了一会儿再打开，都要看到新的
    const back = () => {
      if (!document.hidden && Date.now() - at.current > STALE) void reload()
    }
    document.addEventListener('visibilitychange', back)
    window.addEventListener('pageshow', back)
    return () => {
      document.removeEventListener('visibilitychange', back)
      window.removeEventListener('pageshow', back)
      clearTimeout(timer.current)
    }
  }, [reload])

  return <Ctx.Provider value={{ data, error, busy, note, reload, send, say }}>{children}</Ctx.Provider>
}
