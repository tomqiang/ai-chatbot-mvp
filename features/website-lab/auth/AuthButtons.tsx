'use client'

import { signIn, signOut } from 'next-auth/react'
import { useEffect, useState } from 'react'
import styles from './auth.module.css'

// Close already-open app tabs on NextAuth's sign-out event. Revalidate
// history restores too, since a frozen tab can miss storage events.
export function SignOutSync() {
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== 'nextauth.message' || !event.newValue) return
      try {
        const message = JSON.parse(event.newValue)
        if (message.event === 'session' && message.data?.trigger === 'signout') {
          window.location.replace('/login')
        }
      } catch {
        // Ignore unrelated or malformed browser data.
      }
    }
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted && navigator.onLine) window.location.reload()
    }
    window.addEventListener('storage', onStorage)
    window.addEventListener('pageshow', restore)
    return () => {
      window.removeEventListener('storage', onStorage)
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
      if (logout) await signOut({ callbackUrl: '/login' })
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
