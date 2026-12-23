'use client'

import { accountFetch } from '@/shared/lib/accountClient'
import { useState, useRef, useEffect } from 'react'
import { useParams, useRouter } from 'next/navigation'
import StoryHeader from '@/features/story/components/StoryHeader'
import StoryComposer from '@/features/story/components/StoryComposer'
import StoryEntry from '@/features/story/components/StoryEntry'
import StorySnapshot from '@/features/story/components/StorySnapshot'
import StoryEmptyState from '@/features/story/components/StoryEmptyState'
import RewriteModal from '@/features/story/components/RewriteModal'
import SettingsDrawer from '@/features/story/components/SettingsDrawer'
import { getWorldById, DEFAULT_WORLD_UI, type WorldUI } from '@/features/story/lib/worlds'

interface StoryEntryData {
  day: number
  userEvent: string
  storyText: string
  createdAt: string
  revision?: number
  updatedAt?: string
  title?: string
  anchors?: {
    a: string
    b: string
    c: string
  }
  suggestions?: string[]
}

interface StoryState {
  day: number
  summary: string
  updatedAt?: string
}

// Read the error message from a failed response. A platform timeout or
// gateway error returns an HTML page, and calling response.json() on it threw
// "Unexpected token <", which hid the real problem from the user.
async function readErrorMessage(response: Response, fallback: string): Promise<string> {
  try {
    const data = await response.json()
    if (data && typeof data.error === 'string' && data.error) return data.error
  } catch {
    // not JSON
  }
  return `${fallback} (HTTP ${response.status})`
}

export default function StoryPage() {
  const params = useParams()
  const router = useRouter()
  const storyId = params.storyId as string

  const [entries, setEntries] = useState<StoryEntryData[]>([])
  const [snapshotState, setSnapshotState] = useState<StoryState>({
    day: 0,
    summary: '',
  })
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [composerValue, setComposerValue] = useState('')
  const [loadError, setLoadError] = useState<string | null>(null)
  const [isRewriteModalOpen, setIsRewriteModalOpen] = useState(false)
  const [isRewriting, setIsRewriting] = useState(false)
  const [isSettingsOpen, setIsSettingsOpen] = useState(false)
  const [storyExists, setStoryExists] = useState<boolean | null>(null)
  const [worldUI, setWorldUI] = useState<WorldUI>(DEFAULT_WORLD_UI)
  const latestRef = useRef<HTMLDivElement>(null)

  // Debug utility: detect standalone mode (dev only)
  useEffect(() => {
    if (process.env.NODE_ENV === 'development') {
      const isStandalone = window.matchMedia('(display-mode: standalone)').matches
      const isIOSStandalone = (navigator as any).standalone === true
      const isStandaloneMode = isStandalone || isIOSStandalone
      
      console.log('[PWA Debug] Standalone mode:', {
        isStandalone,
        isIOSStandalone,
        isStandaloneMode,
        userAgent: navigator.userAgent,
      })
    }
  }, [])

  const loadAll = () => {
    setLoadError(null)
    checkStoryExists()
    loadStory()
    loadState()
  }

  // Check if story exists and load data. loadAll 只依赖 storyId（内部函数每次渲染重建，
  // 但都只读 storyId 和 setState），故只在 storyId 变时跑。
  useEffect(() => {
    if (storyId) loadAll()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storyId])

  const checkStoryExists = async () => {
    try {
      const response = await accountFetch(`/api/story/${storyId}/meta`)
      if (response.ok) {
        const meta = await response.json()
        setStoryExists(true)
        
        // Set world UI config based on worldId
        if (meta.worldId) {
          const world = getWorldById(meta.worldId)
          if (world) {
            setWorldUI(world.ui)
          }
        }
      } else if (response.status !== 404) {
        // The database is slow or down: the story itself is still there.
        setLoadError(await readErrorMessage(response, '暂时读不到这个故事，请稍后重试。'))
      } else {
        setStoryExists(false)
        // Redirect to story library with error after a brief delay
        setTimeout(() => {
          router.push('/apps/story?error=' + encodeURIComponent('这个故事找不到了。'))
        }, 2000)
      }
    } catch (error) {
      console.error('Error checking story:', error)
      setLoadError('连接中断了，内容还在，请重试。')
    }
  }

  const handleDataCleared = () => {
    // Reset all state
    setEntries([])
    setSnapshotState({
      day: 0,
      summary: '',
    })
    setComposerValue('')
    setError(null)
    
    // Reload page to ensure clean state
    window.location.reload()
  }

  // Opening a story stays at the top, where the next chapter is written. A new
  // or rewritten chapter scrolls to its first line once it is on the page.
  const [arrived, setArrived] = useState(0)
  const showLatest = () => {
    if (!latestRef.current) return
    // the header stays on top of the page and its height depends on the screen
    const header = document.querySelector<HTMLElement>('.story-header')?.offsetHeight ?? 0
    window.scrollTo({ top: latestRef.current.getBoundingClientRect().top + window.scrollY - header - 16, behavior: 'smooth' })
  }

  useEffect(() => {
    if (arrived > 0) showLatest()
  }, [arrived])

  const loadStory = async () => {
    try {
      const response = await accountFetch(`/api/story/${storyId}/entries`)
      if (response.ok) {
        const data = await response.json()
        setEntries(data.entries || [])
      } else if (response.status !== 404) {
        setLoadError(await readErrorMessage(response, '暂时读不到这个故事，请稍后重试。'))
      }
    } catch (error) {
      console.error('Error loading story:', error)
      setLoadError('连接中断了，内容还在，请重试。')
    }
  }

  const loadState = async () => {
    try {
      const response = await accountFetch(`/api/story/${storyId}/state`)
      if (response.ok) {
        const data = await response.json()
        setSnapshotState({
          day: data.day || 0,
          summary: data.summary || '',
          updatedAt: data.updatedAt,
        })
      }
    } catch (error) {
      console.error('Error loading state:', error)
    }
  }

  // Answers whether the chapter was written, so the composer keeps the sentence when it was not.
  const handleGenerate = async (userEvent: string, allowFinal: boolean): Promise<boolean> => {
    if (!userEvent.trim() || isLoading) return false

    setIsLoading(true)
    setError(null)

    try {
      const response = await accountFetch(`/api/story/${storyId}/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          message: userEvent,
          allowFinal,
        }),
      })

      if (!response.ok) {
        throw new Error(await readErrorMessage(response, 'Failed to generate story'))
      }

      const data = await response.json()
      
      // Update snapshot state from POST response
      if (data.summary !== undefined) {
        setSnapshotState({
          day: data.day,
          summary: data.summary,
          updatedAt: data.updatedAt || new Date().toISOString(),
        })
      }
      
      // Add new entry to the list
      const newEntry: StoryEntryData = {
        day: data.day,
        userEvent,
        storyText: data.storyText,
        title: data.title,
        suggestions: data.suggestions,
        revision: 1,
        createdAt: new Date().toISOString(),
      }
      setEntries((prev) => [...prev, newEntry])
      setArrived((n) => n + 1)
      return true
    } catch (error) {
      console.error('Error:', error)
      setError((error instanceof Error ? error.message : '生成故事时出错。') + ' 你写的那句话还在上面，可以直接再试。')
      return false
    } finally {
      setIsLoading(false)
    }
  }

  const handleSuggestionSelect = (suggestion: string) => {
    setComposerValue(suggestion)
  }

  const handleRewriteClick = () => {
    setIsRewriteModalOpen(true)
  }

  const handleRewrite = async (newEvent: string) => {
    setIsRewriting(true)
    setError(null)

    try {
      const response = await accountFetch(`/api/story/${storyId}/rewrite-latest`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          newEvent,
        }),
      })

      if (!response.ok) {
        throw new Error(await readErrorMessage(response, 'Failed to rewrite story'))
      }

      const data = await response.json()
      
      // Update snapshot state
      if (data.summary !== undefined) {
        setSnapshotState({
          day: data.day,
          summary: data.summary,
          updatedAt: data.updatedAt || new Date().toISOString(),
        })
      }
      
      // Update the latest entry in the list
      setEntries((prev) => {
        const updated = [...prev]
        const lastIndex = updated.length - 1
        if (lastIndex >= 0) {
          updated[lastIndex] = {
            ...updated[lastIndex],
            userEvent: newEvent,
            storyText: data.storyText,
            title: data.title,
            suggestions: data.suggestions,
            revision: data.revision,
            updatedAt: data.updatedAt,
          }
        }
        return updated
      })
      setArrived((n) => n + 1)
    } catch (error) {
      console.error('Error:', error)
      setError(error instanceof Error ? error.message : '重写失败，请稍后再试。')
      throw error
    } finally {
      setIsRewriting(false)
    }
  }

  const currentDay = entries.length > 0 ? entries[entries.length - 1].day : 0
  const latestEntry = entries.length > 0 ? entries[entries.length - 1] : null

  // Show loading or error state
  if (storyExists === false) {
    return (
      <div className="chronicle-app">
        <main className="chronicle-main">
          <div className="chronicle-content">
            <div className="chronicle-error">
              <p>故事未找到，正在跳转到故事库...</p>
            </div>
          </div>
        </main>
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="chronicle-app">
        <main className="chronicle-main">
          <div className="chronicle-content">
            <div className="chronicle-error" role="alert">
              <p>{loadError}</p>
              <button type="button" className="action-button" style={{ marginTop: '12px' }} onClick={loadAll}>
                重新读取
              </button>
            </div>
          </div>
        </main>
      </div>
    )
  }

  if (storyExists === null) {
    return (
      <div className="chronicle-app">
        <main className="chronicle-main">
          <div className="chronicle-content">
            <div style={{ textAlign: 'center', padding: '40px', color: '#888' }}>
              加载故事中...
            </div>
          </div>
        </main>
      </div>
    )
  }

  return (
    <div className="chronicle-app">
      <StoryHeader 
        currentDay={currentDay} 
        onSettingsClick={() => setIsSettingsOpen(true)}
        onBackToLibrary={() => router.push('/apps/story')}
        worldUI={worldUI}
      />
      
      <main className="chronicle-main">
        <div className="chronicle-content">
          {/* Story Snapshot */}
          <StorySnapshot
            day={snapshotState.day}
            summary={snapshotState.summary}
            updatedAt={snapshotState.updatedAt}
            questLabel={worldUI.questLabel}
            questText={worldUI.questText}
          />
          
          {/* Composer at top */}
          <StoryComposer 
            onGenerate={handleGenerate} 
            disabled={isLoading}
            initialValue={composerValue}
            onValueChange={setComposerValue}
            placeholder={worldUI.todaysEventPlaceholder}
          />
          
          {/* Error display */}
          {error && (
            <div className="chronicle-error">
              <p>❌ {error}</p>
            </div>
          )}
          
          {/* Loading state */}
          {isLoading && (
            <div className="chronicle-loading">
              <div className="writing-state">
                <span className="writing-icon">✍️</span>
                <span>写作中...</span>
              </div>
            </div>
          )}
          
          {/* Empty state */}
          {entries.length === 0 && !isLoading && <StoryEmptyState />}
          
          {entries.length > 1 && !isLoading && (
            <button type="button" className="action-button jump-latest" onClick={showLatest}>
              看最新一章 ↓
            </button>
          )}

          {/* Chronicle entries */}
          <div className="chronicle-feed">
            {entries.map((entry, index) => (
              <div key={index} ref={index === entries.length - 1 ? latestRef : undefined}>
                <StoryEntry
                  entry={entry}
                  onSuggestionSelect={handleSuggestionSelect}
                  onRewrite={handleRewriteClick}
                  isLatest={index === entries.length - 1}
                />
              </div>
            ))}
          </div>
        </div>
      </main>

      {/* Rewrite Modal */}
      {latestEntry && (
        <RewriteModal
          isOpen={isRewriteModalOpen}
          currentEvent={latestEntry.userEvent}
          onClose={() => setIsRewriteModalOpen(false)}
          onRewrite={handleRewrite}
          isRewriting={isRewriting}
        />
      )}

      {/* Settings Drawer */}
      <SettingsDrawer
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        onDataCleared={handleDataCleared}
      />
    </div>
  )
}
