'use client'

import { useEffect, useRef, useState } from 'react'
import { accountFetch } from '@/shared/lib/accountClient'

// The screens are plain modules in public/swing, so the pose worker, the model
// and the page load from one folder without going through the bundler.
type Mount = (root: HTMLElement, options: { request: typeof accountFetch }) => () => void

export function SwingApp() {
  const root = useRef<HTMLDivElement>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let gone = false
    let unmount: (() => void) | undefined
    const url = '/swing/app.mjs'
    import(/* webpackIgnore: true */ url)
      .then((m: { mount: Mount }) => {
        if (!gone && root.current) unmount = m.mount(root.current, { request: accountFetch })
      })
      .catch(() => setFailed(true))
    return () => {
      gone = true
      unmount?.()
    }
  }, [])

  return (
    <>
      <link rel="stylesheet" href="/swing/style.css" />
      {failed && <p style={{ padding: 20 }}>页面没有加载完，请刷新再试。</p>}
      <div ref={root} />
    </>
  )
}
