'use client'

import { useEffect, useRef } from 'react'
import { accountFetch, accountKey } from '@/shared/lib/accountClient'
import { mountMaze } from '../lib/shell/mount'
import { goOnline } from '../lib/shell/online'
import type { Score, Scores } from '../lib/shell/progress'
import styles from './MazeDuo.module.css'

const PATH = '/api/maze/scores'

// 整个游戏画在一张画布上，这里只管放画布和存成绩。
export function MazeDuo() {
  const host = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!host.current) return
    const key = accountKey('maze-duo-v1')
    const push = (name: string, score: Score) =>
      accountFetch(PATH, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key: name, ...score }) }).catch(() => {})
    const game = mountMaze(host.current, {
      load() {
        try {
          return JSON.parse(localStorage.getItem(key) ?? 'null')
        } catch {
          return null
        }
      },
      save(data) {
        try {
          localStorage.setItem(key, JSON.stringify(data))
        } catch {
          // 存不下也能接着玩
        }
      },
      push: (name, score) => void push(name, score),
    })
    const hangUp = goOnline(game)
    // 本地开发时给自动试玩用
    if (process.env.NODE_ENV === 'development') (window as unknown as { maze: unknown }).maze = game
    let alive = true
    accountFetch(PATH)
      .then(async (r) => (r.ok ? ((await r.json()) as { scores: Scores }).scores : null))
      .then((cloud) => {
        if (!alive || !cloud) return
        const mine = { ...game.progress.scores }
        game.progress.merge(cloud)
        game.progress.keep()
        // 断网时打的成绩补存一次
        for (const [name, s] of Object.entries(mine)) {
          const c = cloud[name]
          if (!c || s.stars > c.stars || s.steps < c.steps) void push(name, s)
        }
      })
      .catch(() => {})
    return () => {
      alive = false
      hangUp()
      game.dispose()
    }
  }, [])

  return <div ref={host} className={styles.stage} />
}
