'use client'

import { useEffect, useRef } from 'react'
import { accountKey } from './accountClient'
import { keep, kept } from './localKeep'

const WAIT = 400

// 边写边把草稿留在这台设备上，按账号分开。
//   useDraft('diary-draft', dirty ? draft : undefined, (d) => setDraft(d))
// value 是 undefined 就是没有草稿（存好了，或者没改过），留着的那份会删掉。
// restore 只在打开页面时叫一次，而且只在真有草稿时叫。
// lighter：整份存不下时（多半是照片太大），退一步存它返回的那份。
export function useDraft<T>(name: string, value: T | undefined, restore: (draft: T) => void, lighter?: (draft: T) => T) {
  const last = useRef<T | undefined>(value)
  const timer = useRef<ReturnType<typeof setTimeout>>()
  const latest = useRef({ value, restore, lighter })
  latest.current = { value, restore, lighter }

  useEffect(() => {
    const key = accountKey(name)
    const write = () => {
      if (!timer.current) return
      clearTimeout(timer.current)
      timer.current = undefined
      const { value, lighter } = latest.current
      if (!keep(key, value) && value !== undefined && lighter) keep(key, lighter(value))
    }
    const found = kept<T>(key)
    if (found !== undefined) latest.current.restore(found)
    // 手机切走时页面可能随时被收掉，等不到下一次计时
    const away = () => {
      if (document.visibilityState === 'hidden') write()
    }
    document.addEventListener('visibilitychange', away)
    window.addEventListener('pagehide', write)
    return () => {
      write()
      document.removeEventListener('visibilitychange', away)
      window.removeEventListener('pagehide', write)
    }
  }, [name])

  useEffect(() => {
    if (value === last.current) return
    last.current = value
    clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      timer.current = undefined
      const { value, lighter } = latest.current
      const key = accountKey(name)
      if (!keep(key, value) && value !== undefined && lighter) keep(key, lighter(value))
    }, WAIT)
  }, [name, value])
}
