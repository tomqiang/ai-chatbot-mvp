'use client'

import { useEffect, useRef } from 'react'
import { accountKey } from '@/shared/lib/accountClient'
import { validState } from '../lib/rules'
import type { Saved } from '../lib/shell/app'
import { mountToyshop } from '../lib/shell/mount'
import { goOnline } from '../lib/shell/online'
import styles from './Toyshop.module.css'

const SOLO = 'toyshop:v1'
const DUO = 'toyshop:duo:v1' // 两台设备那一局单独存，不动一台设备的存档
const SOUND = 'toyshop:sound'

function read(key: string): (Saved & { code?: string }) | null {
  try {
    const d = JSON.parse(localStorage.getItem(accountKey(key)) ?? 'null')
    return d && validState(d.state) && (d.who === 0 || d.who === 1) ? { ...d, seen: Array.isArray(d.seen) ? d.seen : [] } : null
  } catch {
    return null
  }
}

// 整个游戏画在一张画布上，这里只管放画布和存进度。
export function Toyshop() {
  const host = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!host.current) return
    let code: string | null = null
    const write = (key: string, value: unknown) => {
      try {
        if (value === null) localStorage.removeItem(accountKey(key))
        else localStorage.setItem(accountKey(key), typeof value === 'string' ? value : JSON.stringify(value))
      } catch {
        // 存不下也能接着玩
      }
    }
    let solo = read(SOLO) // 标题每一帧都要看，别每次都去读
    const game = mountToyshop(host.current, {
      load: () => solo,
      save(d) {
        if (code) return write(DUO, d && { ...d, code })
        solo = d
        write(SOLO, d)
      },
      sound() {
        try {
          return localStorage.getItem(accountKey(SOUND)) !== 'off'
        } catch {
          return true
        }
      },
      setSound: (on) => write(SOUND, on ? 'on' : 'off'),
    })
    const hangUp = goOnline(game, {
      load(room) {
        const d = read(DUO)
        return d?.code === room ? d : null
      },
      use: (room) => (code = room),
    })
    // 从首页「继续上次」进来，直接回到那局，不用在标题上再点一次
    if (location.hash === '#go') {
      history.replaceState(history.state, '', location.pathname)
      if (solo && !solo.state.out) game.app.solo(solo)
    }
    // 本地开发时给自动试玩用
    if (process.env.NODE_ENV === 'development') (window as unknown as { toyshop: unknown }).toyshop = game
    return () => {
      hangUp()
      game.dispose()
    }
  }, [])

  return <div ref={host} className={styles.stage} />
}
