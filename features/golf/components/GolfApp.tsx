'use client'

import { useEffect, useRef, useState } from 'react'
import { accountFetch, pageOwner } from '@/shared/lib/accountClient'
import { createPortal } from 'react-dom'
import { WatchReports } from '@/features/watch/components/WatchReports'

// 页面是 public/golf 里的普通模块，和挥杆分析一样：地图、记分和离线排队都在那边，
// 不经过打包，也能直接拿来测试。
type Mount = (root: HTMLElement, options: { request: typeof accountFetch; owner: string; watchHost: HTMLElement }) => () => void

export function GolfApp() {
  const root = useRef<HTMLDivElement>(null)
  const [watchHost, setWatchHost] = useState<HTMLElement | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let gone = false
    let unmount: (() => void) | undefined
    const url = '/golf/app.mjs'
    import(/* webpackIgnore: true */ url)
      .then((m: { mount: Mount }) => {
        if (gone || !root.current) return
        const host = document.createElement('div')
        host.className = 'gd-watch-host'
        unmount = m.mount(root.current, { request: accountFetch, owner: pageOwner(), watchHost: host })
        setWatchHost(host)
      })
      .catch(() => setFailed(true))
    return () => {
      gone = true
      unmount?.()
    }
  }, [])

  return (
    <>
      <link rel="stylesheet" href="/golf/style.css" />
      {failed && <p style={{ padding: 20 }}>页面没有加载完，请刷新再试。</p>}
      <div ref={root} />
      {watchHost && createPortal(<WatchReports sport="golf" />, watchHost)}
    </>
  )
}
