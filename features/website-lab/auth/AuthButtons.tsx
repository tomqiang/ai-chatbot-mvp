'use client'

import { signIn, signOut } from 'next-auth/react'
import { useState } from 'react'

export function AuthButton({ logout = false, label, callbackUrl = '/apps/website-lab', compact = false }: { logout?: boolean; label?: string; callbackUrl?: string; compact?: boolean }) {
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
  return <>
    <button onClick={handleClick} disabled={busy} style={compact
      ? { padding: '7px 14px', borderRadius: 999, border: '1px solid rgba(255,255,255,0.16)', background: 'rgba(255,255,255,0.06)', color: 'rgba(255,255,255,0.8)', cursor: busy ? 'wait' : 'pointer', font: 'inherit', fontSize: 13 }
      : { padding: '12px 22px', borderRadius: 12, border: '1px solid #365e50', background: '#fff', color: '#244737', cursor: busy ? 'wait' : 'pointer', font: 'inherit' }}>
      {busy ? (compact ? '请稍候…' : 'Please wait…') : logout ? (compact ? '退出登录' : 'Sign out') : label ?? 'Sign in with Google'}
    </button>
    {failed && <p role="alert" style={compact ? { position: 'absolute', margin: 0, fontSize: 12 } : undefined}>Couldn’t connect. Please try again.</p>}
  </>
}
