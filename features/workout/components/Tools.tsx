'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { localDay } from '../lib/dates'
import { call } from './client'
import s from './tools.module.css'

export function Sheet({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog ref={ref} aria-label={title} className={s.sheet} onCancel={close}>
      <div className={s.bar}>
        <h2>{title}</h2>
        <button type="button" aria-label="关闭" onClick={close}>
          ×
        </button>
      </div>
      <div className={s.body}>{children}</div>
    </dialog>
  )
}

export function useView<T>(view: string, revision = 0) {
  const [data, setData] = useState<T>()
  const [error, setError] = useState('')
  const [attempt, retry] = useState(0)
  useEffect(() => {
    if (!view) return
    let stop = false
    setError('')
    call<T>('/api/workout/training?view=' + view + '&today=' + localDay())
      .then((value) => {
        if (!stop) setData(value)
      })
      .catch((e) => {
        if (!stop) setError(e.message)
      })
    return () => {
      stop = true
    }
  }, [view, attempt, revision])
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
