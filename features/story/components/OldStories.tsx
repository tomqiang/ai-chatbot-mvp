'use client'

import { ask } from '@/shared/ui/ask'
import { useEffect, useState } from 'react'
import { accountFetch } from '@/shared/lib/accountClient'
import { getWorldById } from '@/features/story/lib/worlds'

interface OldStory {
  storyId: string
  worldId: string
  title?: string
  lastDay: number
}

// Shown only while there are stories from before accounts were split.
export function OldStories({ onTaken }: { onTaken: () => void }) {
  const [stories, setStories] = useState<OldStory[]>([])
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    accountFetch('/api/stories/old')
      .then((response) => (response.ok ? response.json() : { stories: [] }))
      .then((data) => setStories(data.stories ?? []))
      .catch(() => {})
  }, [])

  const take = async () => {
    if (!(await ask(`把这 ${stories.length} 个旧故事放进你现在登录的账号？放进去后，别的账号就看不到了。`, { yes: '放进来' }))) return
    setBusy(true)
    setMessage('')
    try {
      const response = await accountFetch('/api/stories/old', { method: 'POST' })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || '没放成功，旧故事都还在，请重试。')
      setStories([])
      setMessage(`已放进你的账号：${data.added} 个故事。`)
      onTaken()
    } catch (error) {
      setMessage(error instanceof Error && /[\u4e00-\u9fff]/.test(error.message) ? error.message : '连接中断了，旧故事都还在，请重试。')
    } finally {
      setBusy(false)
    }
  }

  if (stories.length === 0) return message ? <p className="old-stories-note" role="status">{message}</p> : null
  return (
    <div className="old-stories">
      <h3>找到 {stories.length} 个分账号之前写的故事</h3>
      <ul>
        {stories.map((story) => (
          <li key={story.storyId}>
            {story.title || getWorldById(story.worldId)?.displayName || '未命名故事'} · 第 {story.lastDay} 章
          </li>
        ))}
      </ul>
      <button type="button" className="generate-button" onClick={take} disabled={busy}>
        {busy ? '正在放进来…' : '放进我的账号'}
      </button>
      {message && <p role="alert">{message}</p>}
    </div>
  )
}
