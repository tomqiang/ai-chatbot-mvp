import Link from 'next/link'
import type { CSSProperties } from 'react'
import styles from './launcher.module.css'

interface AppItem {
  id: string
  name: string
  desc: string
  href: string
  icon: string
  gradient: string
  accent: string
}

const APPS: AppItem[] = [
  {
    id: 'website-lab',
    name: 'Website Lab · 网站实验室',
    desc: '探索你的第一个网站：修改文字、颜色和布局，即时预览你的创意。',
    href: '/apps/website-lab',
    icon: '✳️',
    gradient: 'linear-gradient(135deg, #165e66 0%, #69a78e 100%)',
    accent: 'rgba(63, 138, 122, 0.9)',
  },
  {
    id: 'story',
    name: '故事书',
    desc: '创作你的奇幻故事，在多个世界中展开冒险。每天一句话，AI 帮你续写精彩章节。',
    href: '/apps/story',
    icon: '📖',
    gradient: 'linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%)',
    accent: 'rgba(109, 92, 246, 0.9)',
  },
  {
    id: 'decider',
    name: '一二布布决策转盘',
    desc: '当一二和布布意见不一致时，用可爱的转盘决定：听谁的，或者再聊10分钟。',
    href: '/apps/decider',
    icon: '🎡',
    gradient: 'linear-gradient(135deg, #f472b6 0%, #c084fc 50%, #60a5fa 100%)',
    accent: 'rgba(192, 106, 216, 0.9)',
  },
  {
    id: 'playground',
    name: '一二宝宝的游乐场',
    desc: '欢迎来到游乐场！在这里可以尽情玩耍，探索各种有趣的功能。',
    href: '/apps/playground',
    icon: '🎠',
    gradient: 'linear-gradient(135deg, #fbbf24 0%, #f59e0b 100%)',
    accent: 'rgba(224, 154, 18, 0.9)',
  },
]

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

export default function LauncherPage() {
  return (
    <div className={styles.page}>
      <div className={styles.glow} aria-hidden="true" />
      <div className={styles.grid} aria-hidden="true" />

      <div className={styles.wrap}>
        <header>
          <span className={styles.eyebrow}>
            <i className={styles.dot} />
            BUBUQISHI · APPS
          </span>
          <h1 className={styles.title}>应用中心</h1>
          <p className={styles.subtitle}>选择一个应用开始</p>
        </header>

        <main>
          {APPS.length > 0 ? (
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
                    {app.icon}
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
          ) : (
            <p className={styles.empty}>暂无可用应用</p>
          )}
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
