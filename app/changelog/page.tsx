import Link from 'next/link'
import type { Metadata } from 'next'
import styles from '../launcher.module.css'
import { CHANGELOG, type ChangeKind } from './entries'

export const metadata: Metadata = {
  title: '更新日志',
}

const KIND_CLASS: Record<ChangeKind, string> = {
  新功能: styles.kindNew,
  改进: '',
  修复: styles.kindFix,
  设计: styles.kindDesign,
}

// 一次只给最近的，全部记录有三百多 kB，手机上打开会慢
const RECENT = 20

export default function ChangelogPage({ searchParams }: { searchParams: { all?: string } }) {
  const all = searchParams.all !== undefined
  const shown = all ? CHANGELOG : CHANGELOG.slice(0, RECENT)
  return (
    <div className={styles.page}>
      <div className={styles.glow} aria-hidden="true" />
      <div className={styles.grid} aria-hidden="true" />

      <div className={styles.wrap}>
        <header>
          <Link href="/" className={styles.back}>
            ← 应用中心
          </Link>
          <h1 className={styles.title}>更新日志</h1>
          <p className={styles.subtitle}>每次更新都记在这里</p>
        </header>

        <main className={styles.timeline}>
          {shown.map((entry) => (
            <article key={`${entry.date}-${entry.title}`} className={styles.entry}>
              <time className={styles.date} dateTime={entry.date}>
                {entry.date}
              </time>
              <div>
                <div className={styles.entryHead}>
                  <h2 className={styles.entryTitle}>{entry.title}</h2>
                  <span className={`${styles.kind} ${KIND_CLASS[entry.kind]}`}>{entry.kind}</span>
                </div>
                <ul className={styles.items}>
                  {entry.items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            </article>
          ))}
          {!all && CHANGELOG.length > RECENT && (
            <Link href="/changelog?all" className={styles.back} prefetch={false} scroll={false}>
              看更早的 {CHANGELOG.length - RECENT} 条 ↓
            </Link>
          )}
        </main>
      </div>
    </div>
  )
}
