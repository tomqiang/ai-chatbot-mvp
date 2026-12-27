import type { ReactNode } from 'react'
import styles from './Plain.module.css'

// 整页只有一句话的页面：走错了、出错了、没网。
export function Plain({ title, children, action }: { title: string; children: ReactNode; action: ReactNode }) {
  return (
    <main className={styles.page}>
      <h1>{title}</h1>
      <p>{children}</p>
      <div className={styles.actions}>{action}</div>
    </main>
  )
}
