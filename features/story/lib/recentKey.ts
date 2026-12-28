import type { StoryMeta } from './kvStorage'
import { getWorldById } from './worlds'

// 首页「继续上次的故事」只读这一个键，不用把每个故事都翻一遍。
// 写新章节、重写、开新故事时顺手更新；没有或坏了就从故事列表重建。
export interface RecentStory {
  storyId: string
  worldId: string
  day: number
  chapter: string // 最新一章的标题，可能没有
  at: string
  name?: string // 自己起的名字，读的时候才补上，不存在这个键里
}

export function parseRecentStory(raw: string | null): RecentStory | null {
  if (!raw) return null
  try {
    const v = JSON.parse(raw)
    if (!v || typeof v.storyId !== 'string' || !v.storyId || !Number.isInteger(v.day)) return null
    return {
      storyId: v.storyId,
      worldId: String(v.worldId || 'middle_earth'),
      day: v.day,
      chapter: String(v.chapter || ''),
      at: String(v.at || ''),
    }
  } catch {
    return null
  }
}

// 最近写过的那个。时间坏了的排最后。
export function newestStory(stories: StoryMeta[]): RecentStory | null {
  const time = (s: StoryMeta) => Date.parse(s.updatedAt) || 0
  const story = [...stories].sort((a, b) => time(b) - time(a))[0]
  return story ? { storyId: story.storyId, worldId: story.worldId, day: story.lastDay, chapter: '', at: story.updatedAt } : null
}

// 没起名字的用世界的名字认。
export function storyLine(story: RecentStory): string {
  const world = story.name || getWorldById(story.worldId)?.displayName || '故事'
  if (story.day <= 0) return `${world} · 还没开始写`
  return `${world} · 第 ${story.day} 章${story.chapter ? ' ' + story.chapter : ''}`
}
