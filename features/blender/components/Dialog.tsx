'use client'

import { useEffect, useRef, type ReactNode } from 'react'
import styles from './Blender.module.css'

// The browser's own dialog: keeps the keyboard inside and closes with Escape.
export function Dialog({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const pressed = useRef(false)
  useEffect(() => {
    const dialog = ref.current
    if (dialog && !dialog.open) dialog.showModal()
    const before = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = before
      dialog?.close()
    }
  }, [])
  return (
    <dialog
      ref={ref}
      className={styles.dialog}
      aria-label={label}
      onCancel={(event) => {
        if (event.target !== event.currentTarget) return // a file picker inside was cancelled
        event.preventDefault()
        onClose()
      }}
      // Only a press that starts and ends on the dark area closes it, so
      // selecting text past the edge doesn't.
      onPointerDown={(event) => (pressed.current = event.target === event.currentTarget)}
      onClick={(event) => {
        if (pressed.current && event.target === event.currentTarget) onClose()
      }}
    >
      <div className={styles.sheet}>{children}</div>
    </dialog>
  )
}
