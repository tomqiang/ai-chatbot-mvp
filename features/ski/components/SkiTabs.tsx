'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import styles from './Ski.module.css'

const TABS = [
  ['/apps/ski', '山上'],
  ['/apps/ski/skills', '技能'],
  ['/apps/ski/season', '雪季'],
]
export function SkiTabs() {
  const path = usePathname()
  return (
    <nav className={styles.tabs} aria-label="滑雪">
      {TABS.map(([href, name]) => (
        <Link key={href} href={href} className={path === href ? styles.tabOn : ''} aria-current={path === href ? 'page' : undefined}>
          {name}
        </Link>
      ))}
    </nav>
  )
}
