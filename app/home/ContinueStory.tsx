import Link from 'next/link'
import { getApp } from '@/shared/apps'
import { AppGlyph } from '@/shared/ui/AppGlyph'
import { getRecentStory } from '@/features/story/lib/recentStory'
import styles from './home.module.css'

// Loads on its own, so a slow database never holds back the icons.
export async function ContinueStory() {
  const recent = await getRecentStory()
  if (!recent) return null
  return (
    <Link href={`/apps/story/${encodeURIComponent(recent.storyId)}`} className={styles.story}>
      <span className={styles.storyIcon} style={{ background: getApp('story').gradient }}>
        <AppGlyph id="story" size={20} />
      </span>
      <span className={styles.storyInfo}>
        <span className={styles.storyLabel}>继续上次的故事</span>
        <span className={styles.storyTitle}>
          {recent.lastDay > 0 && `第 ${recent.lastDay} 章 · `}
          {recent.title || '未命名故事'}
        </span>
      </span>
      <span className={styles.storyGo}>接着写</span>
    </Link>
  )
}
