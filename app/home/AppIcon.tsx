import type { CSSProperties } from 'react'
import type { AppInfo } from '@/shared/apps'
import { AppGlyph } from '@/shared/ui/AppGlyph'
import { AppLink } from '@/shared/ui/AppLink'
import styles from './home.module.css'

export function AppIcon({ app }: { app: AppInfo }) {
  return (
    <AppLink
      href={app.href}
      whole={app.staticGame}
      className={styles.app}
      style={{ '--accent': app.accent } as CSSProperties}
      aria-label={`打开 ${app.name}${app.needsKeyboard ? '，需要键盘' : ''}`}
      title={app.needsKeyboard ? `${app.desc}（需要键盘）` : app.desc}
    >
      <span className={styles.icon} style={{ background: app.gradient }}>
        <AppGlyph id={app.id} />
        {app.needsKeyboard && (
          <svg className={styles.keyboard} width="22" height="15" viewBox="0 0 20 14" aria-hidden="true">
            <rect x="0.5" y="0.5" width="19" height="13" rx="3" fill="#07080c" stroke="rgba(255,255,255,0.6)" />
            <path d="M4 4.5h2M9 4.5h2M14 4.5h2M5 9.5h10" stroke="#fff" strokeWidth="2" />
          </svg>
        )}
      </span>
      <span className={styles.name}>{app.shortName}</span>
    </AppLink>
  )
}
