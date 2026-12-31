'use client'

import { useEffect, useState } from 'react'
import s from './workout.module.css'

export function NumField({
  value,
  onChange,
  placeholder,
  wide,
  allowNegative,
  label,
}: {
  value: number | null
  onChange: (v: number | null) => void
  placeholder?: string
  wide?: boolean
  allowNegative?: boolean
  label: string
}) {
  const [text, setText] = useState(value === null ? '' : String(value))
  useEffect(() => {
    const parsed = text.trim() === '' ? null : Number(text)
    if (parsed !== value) setText(value === null ? '' : String(value))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])
  return (
    <input
      className={`${s.num} ${wide ? s.numWide : ''} ${value === null ? s.miss : ''}`}
      inputMode={allowNegative ? 'text' : 'decimal'}
      aria-label={label}
      placeholder={placeholder ?? '?'}
      value={text}
      onChange={(e) => {
        const t = e.target.value.replace(',', '.')
        setText(t)
        if (t.trim() === '') return onChange(null)
        const n = Number(t)
        if (Number.isFinite(n)) onChange(n)
      }}
    />
  )
}
