'use client'

import { ask } from '@/shared/ui/ask'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { localDay } from '../lib/dates'
import { call, get, peek } from './client'
import s from './tools.module.css'

export function Sheet({
  title,
  close,
  children,
  plain = false,
  unsaved = false,
}: {
  title: string
  close: () => void
  children: ReactNode
  plain?: boolean
  unsaved?: boolean // there are changes that closing would lose: ask first
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const drag = useRef<{ y: number; dy: number } | null>(null)
  const leaving = useRef(false)
  const pressed = useRef(false) // the press began on the dimmed area, not inside
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])

  // slide away, then close
  const dismiss = async () => {
    const el = ref.current
    if (!el || leaving.current) return
    if (unsaved) {
      // 往下拖着关的，先弹回去再问
      el.style.transition = 'transform 0.18s ease-out'
      el.style.transform = ''
      if (!(await ask('改动还没保存，关掉就没了。要关掉吗？', { yes: '不保存', no: '接着改' })) || leaving.current || !el.isConnected) return
    }
    leaving.current = true
    const phone = window.matchMedia('(max-width: 600px)').matches
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (still) return close()
    el.style.transition = 'transform 0.2s ease-in, opacity 0.2s ease-in'
    if (phone) el.style.transform = 'translateY(100%)'
    else el.style.opacity = '0'
    window.setTimeout(close, 190)
  }

  // A tap on the dimmed area around the sheet closes it, and so does pulling
  // the top bar down, as on iOS.
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className={plain ? s.sheetPlain : s.sheet}
      onCancel={(e) => {
        e.preventDefault()
        dismiss()
      }}
      onClose={() => {
        // some browsers close a dialog on a second Esc without asking
        const el = ref.current
        if (el?.isConnected && !el.open && !leaving.current) el.showModal()
      }}
      onPointerDown={(e) => {
        pressed.current = e.target === ref.current
      }}
      onClick={(e) => {
        // selecting text and letting go outside is not a tap outside
        if (e.target === ref.current && pressed.current) dismiss()
      }}
    >
      <div
        className={s.bar}
        onTouchStart={(e) => {
          drag.current = { y: e.touches[0].clientY, dy: 0 }
          if (ref.current) ref.current.style.transition = 'none'
        }}
        onTouchMove={(e) => {
          const d = drag.current
          if (!d || !ref.current) return
          d.dy = Math.max(0, e.touches[0].clientY - d.y)
          ref.current.style.transform = `translateY(${d.dy}px)`
        }}
        onTouchEnd={() => {
          const d = drag.current
          drag.current = null
          if (!d || !ref.current) return
          if (d.dy > 90) return dismiss()
          ref.current.style.transition = 'transform 0.18s ease-out'
          ref.current.style.transform = ''
        }}
      >
        <span className={s.grab} aria-hidden />
        <h2>{title}</h2>
        <button type="button" aria-label="关闭" onClick={dismiss}>
          ×
        </button>
      </div>
      <div className={s.body}>{children}</div>
    </dialog>
  )
}

export function useView<T>(view: string, revision = 0) {
  const url = view ? '/api/workout/training?view=' + view + '&today=' + localDay() : ''
  const [data, setData] = useState<T | undefined>(() => (url ? peek<T>(url) : undefined))
  const [error, setError] = useState('')
  const [attempt, retry] = useState(0)
  useEffect(() => {
    if (!url) return
    let stop = false
    setError('')
    const hit = peek<T>(url)
    if (hit !== undefined) setData(hit)
    get<T>(url)
      .then((value) => {
        if (!stop) setData(value)
      })
      .catch((e) => {
        if (!stop) setError(e.message)
      })
    return () => {
      stop = true
    }
  }, [url, attempt, revision])
  const status = error ? (
    <button className={s.link} onClick={() => retry((v) => v + 1)}>
      {error} · 重试
    </button>
  ) : !data ? (
    <p className={s.dim}>读取中…</p>
  ) : null
  return { data, setData, status }
}

export function edit<T>(kind: string, value?: T, remove?: string) {
  return call<T[]>('/api/workout/training', { method: 'POST', body: JSON.stringify({ kind, value, remove }) })
}
