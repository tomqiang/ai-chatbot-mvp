import Link from 'next/link'
import type { CSSProperties } from 'react'
import { APPS } from '@/shared/apps'
import { AppGlyph } from '@/shared/ui/AppGlyph'
import { getRecentStory } from '@/features/story/lib/recentStory'
import { AuthButton } from '@/features/website-lab/auth/AuthButtons'
import { isAuthConfigured } from '@/features/website-lab/auth/access'
import styles from './launcher.module.css'

// Reads the signed-in session to show the latest story, so render per request.
export const dynamic = 'force-dynamic'

function ArrowIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M4 12L12 4M12 4H5.5M12 4v6.5"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function formatDay(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString('zh-CN', {
    month: 'long',
    day: 'numeric',
    timeZone: 'America/Los_Angeles',
  })
}

export default async function LauncherPage() {
  const recent = await getRecentStory()
  const storyApp = APPS.find((app) => app.id === 'story')

  return (
    <div className={styles.page}>
      <div className={styles.glow} aria-hidden="true" />
      <div className={styles.grid} aria-hidden="true" />

      <div className={styles.wrap}>
        <header>
          <div className={styles.accountBar}>
            <span className={styles.eyebrow}>
              <i className={styles.dot} />
              BUBUQISHI · APPS
            </span>
            {isAuthConfigured() && <AuthButton logout />}
          </div>
          <h1 className={styles.title}>应用中心</h1>
          <p className={styles.subtitle}>选择一个应用开始</p>
        </header>

        <main>
          {recent && storyApp && (
            <Link
              href={`/apps/story/${encodeURIComponent(recent.storyId)}`}
              className={styles.recent}
              style={{ '--accent': storyApp.accent } as CSSProperties}
            >
              <div className={styles.recentIcon} style={{ background: storyApp.gradient }}>
                <AppGlyph id="story" size={24} />
              </div>
              <div className={styles.recentInfo}>
                <p className={styles.recentLabel}>
                  继续上次的故事
                  {formatDay(recent.updatedAt) && <span> · {formatDay(recent.updatedAt)}更新</span>}
                </p>
                <h2 className={styles.recentTitle}>
                  {recent.title || '未命名故事'}
                  {recent.lastDay > 0 && <span className={styles.recentDay}>第 {recent.lastDay} 章</span>}
                </h2>
                {recent.lastSummary && <p className={styles.recentSummary}>{recent.lastSummary}</p>}
              </div>
              <span className={styles.recentGo}>
                接着写
                <ArrowIcon />
              </span>
            </Link>
          )}

          <div className={styles.cards}>
            {APPS.map((app) => (
              <Link
                key={app.id}
                href={app.href}
                className={styles.card}
                style={{ '--accent': app.accent } as CSSProperties}
                aria-label={`打开 ${app.name}`}
              >
                <div className={styles.icon} style={{ background: app.gradient }}>
                  <AppGlyph id={app.id} />
                </div>
                <div className={styles.info}>
                  <h2 className={styles.name}>{app.name}</h2>
                  <p className={styles.desc}>{app.desc}</p>
                </div>
                <span className={styles.go}>
                  <ArrowIcon />
                </span>
              </Link>
            ))}
          </div>
        </main>

        <footer className={styles.footer}>
          <span>© bubuqishi.com</span>
          <Link href="/changelog" className={styles.footerLink}>
            更新日志
          </Link>
        </footer>
      </div>
    </div>
  )
}
