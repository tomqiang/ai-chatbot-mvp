'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { AuthButton } from '@/features/website-lab/auth/AuthButtons'
import styles from './home.module.css'

export function AccountMenu({ email, initial, onCustomize }: { email: string; initial: string; onCustomize?: () => void }) {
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
        {initial}
      </button>
      {open && (
        <div className={styles.menu}>
          <p>{email}</p>
          {onCustomize && (
            <button
              type="button"
              onClick={() => {
                setOpen(false)
                onCustomize()
              }}
            >
              布置首页
            </button>
          )}
          <Link href="/apps/overview#data">我的数据</Link>
          <Link href="/changelog">更新日志</Link>
          <AuthButton logout />
        </div>
      )}
    </div>
  )
}
