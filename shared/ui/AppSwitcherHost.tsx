'use client'

import dynamic from 'next/dynamic'
import { useEffect, useState } from 'react'
import { OPEN_APPS } from './openApps'

// 第一次打开才下载，平时不占首页和各个 app 的加载时间。
const AppSwitcher = dynamic(() => import('./AppSwitcher').then((m) => m.AppSwitcher), { ssr: false })

export function AppSwitcherHost() {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const show = () => {
      if (document.documentElement.dataset.account) setOpen(true)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'k' || !(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey) return
      // 别的弹窗开着时不抢
      if (document.querySelector('dialog[open]')) return
      event.preventDefault()
      show()
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener(OPEN_APPS, show)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener(OPEN_APPS, show)
    }
  }, [])

  return open ? <AppSwitcher onClose={() => setOpen(false)} /> : null
}
