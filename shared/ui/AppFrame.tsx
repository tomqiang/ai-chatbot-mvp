import Link from 'next/link'
import type { ReactNode } from 'react'
import { getApp, type AppId } from '@/shared/apps'
import { AppGlyph } from './AppGlyph'
import styles from './AppFrame.module.css'

// Wraps an app page in the dark glass look of the home page, with a top bar
// that leads back to the app center.
export function AppFrame({ appId, right, children }: { appId: AppId; right?: ReactNode; children: ReactNode }) {
  const app = getApp(appId)
  return (
    <div className={styles.frame}>
      <div className={styles.glow} aria-hidden="true" />
      <header className={styles.bar}>
        <div className={styles.left}>
          <Link href="/" className={styles.home}>
            ← 应用中心
          </Link>
          <div className={styles.title}>
            <span className={styles.icon} style={{ background: app.gradient }}>
              <AppGlyph id={app.id} size={18} />
            </span>
            <span>{app.name}</span>
          </div>
        </div>
        {right && <div className={styles.right}>{right}</div>}
      </header>
      <div className={styles.body}>{children}</div>
    </div>
  )
}
