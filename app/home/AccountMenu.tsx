'use client'

import { useEffect, useRef, useState } from 'react'
import { AuthButton } from '@/features/website-lab/auth/AuthButtons'
import styles from './home.module.css'

export function AccountMenu({ email }: { email: string }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const onPointer = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setOpen(false)
      button.current?.focus()
    }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div className={styles.account} ref={box}>
      <button
        ref={button}
        type="button"
        className={styles.avatar}
        aria-label="账号"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {email.charAt(0).toUpperCase()}
      </button>
      {open && (
        <div className={styles.menu}>
          <p>{email}</p>
          <AuthButton logout />
        </div>
      )}
    </div>
  )
}
