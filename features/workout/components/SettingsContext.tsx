'use client'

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

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [owner, setOwner] = useState('')
  const [settings, setSettings] = useState<Settings>(FALLBACK)
  const [loaded, setLoaded] = useState(false)

  const reload = useCallback(async () => {
    try {
      const { owner: id, ...preferences } = await api.settings()
      setOwner(id)
      setSettings(preferences)
    } catch {
      // keep the defaults; pages show their own errors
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

  return <Ctx.Provider value={{ owner, settings, loaded, reload, update }}>{children}</Ctx.Provider>
}

export function useSettings(): Value {
  return useContext(Ctx)
}
