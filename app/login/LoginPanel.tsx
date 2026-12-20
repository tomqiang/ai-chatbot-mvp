import type { ReactNode } from 'react'
import styles from '@/features/website-lab/auth/auth.module.css'
import launcher from '../launcher.module.css'

export function LoginPanel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className={`${launcher.page} ${styles.screen}`}>
      <div className={launcher.glow} aria-hidden="true" />
      <div className={launcher.grid} aria-hidden="true" />
      <section className={styles.panel}>
        <span className={launcher.eyebrow}>
          <i className={launcher.dot} />
          BUBUQISHI · APPS
        </span>
        <h1>{title}</h1>
        {children}
      </section>
    </main>
  )
}
