'use client'

import { useEffect, useState } from 'react'
import { heroOf } from '../lib/hero'
import type { Overview } from '../lib/load'
import { HomeCard } from './HomeCard'
import { sportsApi } from './CoachContext'

/** 健身记录首页上面那一块，和应用中心的是同一块。慢慢读，读不出来就不显示。 */
export function TodayStrip() {
  const [o, setO] = useState<Overview | null>(null)
  useEffect(() => {
    let gone = false
    const load = () =>
      void sportsApi<Overview>('/api/sports/overview')
        .then((x) => !gone && setO(x))
        .catch(() => {})
    load()
    // 刚记完一笔，今天的建议也跟着变
    window.addEventListener('workout-changed', load)
    window.addEventListener('workout-synced', load)
    return () => {
      gone = true
      window.removeEventListener('workout-changed', load)
      window.removeEventListener('workout-synced', load)
    }
  }, [])
  if (!o || (o.empty && o.next.length === 0)) return null
  const { kind, title, sub, note } = heroOf(o)
  return <HomeCard kind={kind} title={title} sub={sub} note={note} today={o.today.date} week={o.week} progress={o.progress} />
}
