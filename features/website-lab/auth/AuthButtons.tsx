'use client'

import { signIn, signOut } from 'next-auth/react'
import { useEffect, useState } from 'react'
import { forgetPages } from '@/shared/ui/SiteWorker'
import styles from './auth.module.css'

// Close already-open app tabs on NextAuth's sign-out event. Revalidate
// history restores too, since a frozen tab can miss storage events.
export function SignOutSync() {
  useEffect(() => {
    const owner = document.documentElement.dataset.account
    try {
      const previous = localStorage.getItem('site-account')
      if (owner && previous && previous !== owner) forgetPages()
      if (owner) localStorage.setItem('site-account', owner)
      else localStorage.removeItem('site-account')
    } catch { /* Browser storage can be disabled. */ }
    if (!owner) return
    const leave = () => {
      document.documentElement.style.visibility = 'hidden'
      window.location.replace('/login')
    }
    const onStorage = (event: StorageEvent) => {
      if (event.key === 'site-account' && event.newValue !== owner) return leave()
      if (event.key !== 'nextauth.message' || !event.newValue) return
      try {
        const message = JSON.parse(event.newValue)
        if (message.event === 'session' && message.data?.trigger === 'signout') {
          leave()
        }
      } catch {
        // Ignore unrelated or malformed browser data.
      }
    }
    const check = async () => {
      if (document.hidden || !navigator.onLine) return
      try {
        const response = await fetch('/api/account/owner', { cache: 'no-store' })
        if (response.status === 401 || (response.ok && (await response.json()).owner !== owner)) leave()
      } catch { /* A lost network connection is not a sign-out. */ }
    }
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) void check()
    }
    window.addEventListener('storage', onStorage)
    document.addEventListener('visibilitychange', check)
    window.addEventListener('online', check)
    window.addEventListener('pageshow', restore)
    return () => {
      window.removeEventListener('storage', onStorage)
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('online', check)
      window.removeEventListener('pageshow', restore)
    }
  }, [])
  return null
}

export function AuthButton({ logout = false, label, callbackUrl = '/' }: {
  logout?: boolean
  label?: string
  callbackUrl?: string
}) {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  async function handleClick() {
    setBusy(true)
    setFailed(false)
    try {
      if (logout) {
        await signOut({ redirect: false })
        try { localStorage.removeItem('site-account') } catch {}
        forgetPages()
        window.location.replace('/login')
      }
      else await signIn('google', { callbackUrl })
    } catch {
      setFailed(true)
      setBusy(false)
    }
  }
  return (
    <>
      <button className={logout ? styles.logout : styles.signIn} onClick={handleClick} disabled={busy} type="button">
        {busy ? '请稍候…' : logout ? '退出登录' : label ?? '使用 Google 账号登录'}
      </button>
      {failed && <p role="alert">无法连接登录服务，请重试。</p>}
    </>
  )
}
