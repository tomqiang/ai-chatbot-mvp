'use client'

import Link from 'next/link'
import { type WorldUI, DEFAULT_WORLD_UI } from '@/features/story/lib/worlds'

interface StoryHeaderProps {
  currentDay?: number
  onSettingsClick?: () => void
  onRead?: () => void
  worldUI?: WorldUI
  name?: string
}

// 返回应用中心在外框的顶栏里，这里只放这个故事自己的东西。
export default function StoryHeader({ currentDay, onSettingsClick, onRead, worldUI, name }: StoryHeaderProps) {
  const ui = worldUI || DEFAULT_WORLD_UI
  return (
    <header className="story-head">
      <div>
        <h1>{name || ui.storyTitle}</h1>
        <p>
          {ui.questLabel}：{ui.questText}
        </p>
      </div>
      <div className="story-head-side">
        <span className="character-chip">一二</span>
        <span className="character-chip">布布</span>
        {currentDay !== undefined && currentDay > 0 && <span className="day-badge">第 {currentDay} 章</span>}
        {onRead && (
          <button type="button" onClick={onRead}>
            翻开读
          </button>
        )}
        <Link href="/apps/story">故事库</Link>
        {onSettingsClick && (
          <button type="button" onClick={onSettingsClick}>
            设置
          </button>
        )}
      </div>
    </header>
  )
}
