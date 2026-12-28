'use client'

import { accountFetch, pageOwner } from '@/shared/lib/accountClient'
import { useState, useEffect, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { WORLDS, type World } from '@/features/story/lib/worlds'
import { startNewStory, continueStory } from '@/app/actions/storyActions'
import type { StoryMeta } from '@/app/lib/storyState'
import { OldStories } from '@/features/story/components/OldStories'
import { Loading, Trouble } from '@/shared/ui/States'
import { WorldDetails } from '@/features/story/components/WorldDetails'

// Get vibe tags for a world
function getWorldVibeTags(worldId: string): string[] {
  const tagMap: Record<string, string[]> = {
    middle_earth: ['史诗旅途', '高奇幻'],
    wizard_school: ['学院秘闻', '规则与禁区'],
    future_city: ['系统与权限', '异常信号'],
  }
  return tagMap[worldId] || []
}

// Get preview from initialSummary (first sentence)
function getWorldPreview(initialSummary: string): string {
  const firstSentence = initialSummary.split(/[。！？]/)[0] || initialSummary
  return firstSentence.trim()
}

function CreateStoryContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [selectedWorldId, setSelectedWorldId] = useState<string>('')
  const [isCreating, setIsCreating] = useState(false)
  const [detailsWorld, setDetailsWorld] = useState<World | null>(null)
  const [pastStories, setPastStories] = useState<StoryMeta[]>([])
  const [isLoadingStories, setIsLoadingStories] = useState(true)
  const [storiesError, setStoriesError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isContinuing, setIsContinuing] = useState<string | null>(null)

  useEffect(() => {
    // Check for error in query params
    const errorParam = searchParams.get('error')
    if (errorParam) {
      setError(errorParam)
    }
    loadPastStories()
  }, [searchParams])

  const loadPastStories = async () => {
    setIsLoadingStories(true)
    setStoriesError(null)
    try {
      const response = await accountFetch('/api/stories')
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error)
      setPastStories(data.stories || [])
    } catch (error) {
      console.error('Error loading past stories:', error)
      const known = error instanceof Error && /[\u4e00-\u9fff]/.test(error.message)
      setStoriesError(known ? (error as Error).message : '暂时连不上故事库，故事都还在，请稍后重试。')
    } finally {
      setIsLoadingStories(false)
    }
  }

  const handleStartNewStory = async () => {
    if (!selectedWorldId) {
      setError('先选一个世界。')
      return
    }

    setIsCreating(true)
    setError(null)

    try {
      const result = await startNewStory(selectedWorldId, pageOwner())
      if (result.error) {
        setError(result.error)
      } else if (result.storyId) {
        router.push(`/apps/story/${result.storyId}`)
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : '没有创建成功，请再试一次。')
    } finally {
      setIsCreating(false)
    }
  }

  const handleContinueStory = async (storyId: string) => {
    setIsContinuing(storyId)
    setError(null)

    try {
      const result = await continueStory(storyId, pageOwner())
      if (result.error) {
        setError(result.error)
      } else if (result.storyId) {
        router.push(`/apps/story/${result.storyId}`)
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : '没有打开成功，请再试一次。')
    } finally {
      setIsContinuing(null)
    }
  }

  const handleSelectFromDetails = (worldId: string) => {
    setSelectedWorldId(worldId)
  }

  const handleViewStory = (storyId: string) => {
    router.push(`/apps/story/${storyId}#read`)
  }

  const formatDate = (dateString: string) => {
    const date = new Date(dateString)
    return date.toLocaleDateString('zh-CN', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    })
  }

  // 最近写过的排最前面
  const time = (story: StoryMeta) => Date.parse(story.updatedAt) || Date.parse(story.createdAt) || 0
  const [latest, ...others] = [...pastStories].sort((a, b) => time(b) - time(a))
  const nameOf = (story: StoryMeta) => story.title || (WORLDS.find((w) => w.id === story.worldId) || WORLDS[0]).displayName
  const line = (story: StoryMeta) => `${(WORLDS.find((w) => w.id === story.worldId) || WORLDS[0]).displayName} · 第 ${story.lastDay} 章 · ${formatDate(story.createdAt)}`

  const shelf = (
    <section className="shelf">
      <h2>{latest ? '继续上次的故事' : '故事架'}</h2>
      <OldStories onTaken={loadPastStories} />
      {isLoadingStories ? (
        <Loading>正在读取故事架…</Loading>
      ) : storiesError ? (
        <Trouble onRetry={loadPastStories}>{storiesError}</Trouble>
      ) : !latest ? (
        <p className="shelf-note">还没有故事，先挑一个世界开始吧。</p>
      ) : (
        <div className="shelf-list">
          {[latest, ...others].map((story, i) => (
            <div key={story.storyId} className="shelf-card">
              <h3>{nameOf(story)}</h3>
              <p className="shelf-note">{line(story)}</p>
              {story.lastSummary && <p>{story.lastSummary.length > 100 ? `${story.lastSummary.slice(0, 100)}…` : story.lastSummary}</p>}
              <div className="shelf-actions">
                <button
                  type="button"
                  className={i === 0 ? 'generate-button' : 'action-button'}
                  onClick={() => handleContinueStory(story.storyId)}
                  disabled={isContinuing === story.storyId}
                >
                  {isContinuing === story.storyId ? '正在打开…' : '接着写'}
                </button>
                {story.lastDay > 0 && (
                  <button type="button" className="action-button" onClick={() => handleViewStory(story.storyId)}>
                    翻开读
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  )

  const create = (
    <section className="shelf">
      <h2>开始新故事</h2>
      <div className="shelf-list">
        {WORLDS.map((world) => {
          const vibeTags = getWorldVibeTags(world.id)
          return (
            <div key={world.id} className={`shelf-card world-pick ${selectedWorldId === world.id ? 'on' : ''}`}>
              <label>
                <input
                  type="radio"
                  name="world"
                  value={world.id}
                  checked={selectedWorldId === world.id}
                  onChange={(e) => setSelectedWorldId(e.target.value)}
                />
                <div>
                  <h3>{world.displayName}</h3>
                  {vibeTags.length > 0 && (
                    <div className="world-tags">
                      {vibeTags.map((tag) => (
                        <span key={tag}>{tag}</span>
                      ))}
                    </div>
                  )}
                  <p>{world.description}</p>
                  <p className="shelf-note">{getWorldPreview(world.initialSummary)}</p>
                </div>
              </label>
              <button type="button" className="action-button" onClick={() => setDetailsWorld(world)}>
                看设定
              </button>
            </div>
          )
        })}
      </div>
      <button type="button" className="generate-button" style={{ marginTop: 16 }} onClick={handleStartNewStory} disabled={!selectedWorldId || isCreating}>
        {isCreating ? '正在创建…' : selectedWorldId ? '用这个世界开始' : '先选一个世界'}
      </button>
    </section>
  )

  return (
    <div className="chronicle-app">
      <main className="chronicle-main">
        <div className="chronicle-content" style={{ gap: 36 }}>
          {error && <Trouble>{error}</Trouble>}
          {!isLoadingStories && !storiesError && !latest ? (
            <>
              {create}
              {shelf}
            </>
          ) : (
            <>
              {shelf}
              {create}
            </>
          )}
          {detailsWorld && (
            <WorldDetails
              world={detailsWorld}
              open={Boolean(detailsWorld)}
              onClose={() => setDetailsWorld(null)}
              onSelect={handleSelectFromDetails}
            />
          )}
        </div>
      </main>
    </div>
  )
}

export default function StoryLibraryPage() {
  return (
    <Suspense fallback={<Loading>正在读取故事架…</Loading>}>
      <CreateStoryContent />
    </Suspense>
  )
}
