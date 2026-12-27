import type { ReactNode } from 'react'
import styles from './States.module.css'

// 全站同一种「正在读取」和「没读出来」。
export function Loading({ children = '正在读取…' }: { children?: ReactNode }) {
  return (
    <p className={styles.loading} role="status">
      <i aria-hidden="true" />
      {children}
    </p>
  )
}

export function Trouble({ children, onRetry, retry = '再试一次' }: { children: ReactNode; onRetry?: () => void; retry?: string }) {
  return (
    <div className={styles.trouble} role="alert">
      <p>{children}</p>
      {onRetry && (
        <button type="button" onClick={onRetry}>
          {retry}
        </button>
      )}
    </div>
  )
}
