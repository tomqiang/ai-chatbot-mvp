'use client'

import { useCallback, useEffect, useState } from 'react'
import type { GolfDesk } from '../lib/golfDesk'
import { sportsApi } from './CoachContext'

/** 高尔夫那一份材料。改完东西以后调 reload 读新的。 */
export function useDesk(round: string | null = null) {
  const [desk, setDesk] = useState<GolfDesk | null>(null)
  const [error, setError] = useState('')
  const reload = useCallback(async () => {
    setError('')
    try {
      setDesk(await sportsApi<GolfDesk>(`/api/sports/golf${round ? `?round=${encodeURIComponent(round)}` : ''}`))
    } catch (e) {
      setError((e as Error).message)
    }
  }, [round])
  useEffect(() => void reload(), [reload])
  return { desk, error, reload }
}
