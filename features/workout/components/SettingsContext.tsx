'use client'

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { DEFAULT_EXERCISES, DEFAULT_GYMS } from '../lib/constants'
import type { Settings } from '../lib/schema'
import { api } from './client'

const FALLBACK: Settings = { weightUnit: 'lb', distanceUnit: 'yd', exercises: DEFAULT_EXERCISES, gyms: DEFAULT_GYMS }

interface Value {
  settings: Settings
  loaded: boolean
  reload: () => Promise<void>
  update: (next: Settings) => Promise<void>
}

const Ctx = createContext<Value>({ settings: FALLBACK, loaded: false, reload: async () => {}, update: async () => {} })

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(FALLBACK)
  const [loaded, setLoaded] = useState(false)

  const reload = useCallback(async () => {
    try {
      setSettings(await api.settings())
    } catch {
      // keep the defaults; pages show their own errors
    } finally {
      setLoaded(true)
    }
  }, [])

  const update = useCallback(async (next: Settings) => {
    setSettings(next)
    setSettings(await api.saveSettings(next))
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

  return <Ctx.Provider value={{ settings, loaded, reload, update }}>{children}</Ctx.Provider>
}

export function useSettings(): Value {
  return useContext(Ctx)
}
