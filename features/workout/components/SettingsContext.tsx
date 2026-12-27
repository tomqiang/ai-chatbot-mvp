'use client'

import { Loading, Trouble } from '@/shared/ui/States'
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { DEFAULT_EXERCISES, DEFAULT_GYMS } from '../lib/constants'
import type { Settings } from '../lib/schema'
import { api } from './client'

const FALLBACK: Settings = { weightUnit: 'lb', distanceUnit: 'yd', exercises: DEFAULT_EXERCISES, gyms: DEFAULT_GYMS }

interface Value {
  owner: string
  settings: Settings
  loaded: boolean
  reload: () => Promise<void>
  update: (next: Settings) => Promise<void>
}

const Ctx = createContext<Value>({ owner: '', settings: FALLBACK, loaded: false, reload: async () => {}, update: async () => {} })

// SignOutSync writes the signed-in account here from every tab of this browser.
function accountMoved(owner: string): boolean {
  try {
    const now = localStorage.getItem('site-account')
    return now !== null && now !== owner
  } catch {
    return false
  }
}

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [owner, setOwner] = useState('')
  const [settings, setSettings] = useState<Settings>(FALLBACK)
  const [loaded, setLoaded] = useState(false)
  const [masked, setMasked] = useState(false)

  const reload = useCallback(async () => {
    try {
      const { owner: id, ...preferences } = await api.settings()
      setOwner(id)
      setSettings(preferences)
    } catch {
      setOwner('')
    } finally {
      setLoaded(true)
    }
  }, [])

  const update = useCallback(async (next: Settings) => {
    setSettings(await api.saveSettings(next))
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

  useEffect(() => {
    if (!owner) return
    let current = 0
    let sessionPending = false
    const check = () => {
      const attempt = ++current
      if (document.hidden) return
      if (!navigator.onLine) {
        setMasked(sessionPending || accountMoved(owner))
        return
      }
      // Coming back to the page checks the account quietly. Cover the page only
      // when this browser already knows that someone else signed in. Drafts stay
      // mounted either way, and every save carries the owner it was made for.
      if (accountMoved(owner)) setMasked(true)
      void api.checkAccount()
        .then(() => {
          if (attempt !== current) return
          sessionPending = false
          setMasked(false)
        })
        .catch(() => {
          if (attempt === current) setMasked(sessionPending || accountMoved(owner))
        })
    }
    const sessionChanged = (e: StorageEvent) => {
      if (e.key !== 'nextauth.message') return
      sessionPending = true
      setMasked(true)
      check()
    }
    const restore = (e: PageTransitionEvent) => {
      if (e.persisted) check()
    }
    window.addEventListener('pageshow', restore)
    window.addEventListener('storage', sessionChanged)
    window.addEventListener('focus', check)
    window.addEventListener('online', check)
    document.addEventListener('visibilitychange', check)
    return () => {
      current++
      window.removeEventListener('pageshow', restore)
      window.removeEventListener('storage', sessionChanged)
      window.removeEventListener('focus', check)
      window.removeEventListener('online', check)
      document.removeEventListener('visibilitychange', check)
    }
  }, [owner])

  // Do not mount pages (including cached template lists) until the owner is known.
  if (!loaded) return <Loading>正在读取训练记录…</Loading>
  if (!owner) return <div style={{ padding: 16 }}><Trouble onRetry={() => void reload()}>没有读到账号，训练记录都还在。</Trouble></div>
  return (
    <Ctx.Provider key={owner} value={{ owner, settings, loaded, reload, update }}>
      {masked && <p role="status">正在确认账号… <button onClick={() => window.location.reload()}>重新加载</button></p>}
      <div style={{ display: masked ? 'none' : 'contents' }}>{children}</div>
    </Ctx.Provider>
  )
}

export function useSettings(): Value {
  return useContext(Ctx)
}
