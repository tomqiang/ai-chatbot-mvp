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
import { Loading, Trouble } from '@/shared/ui/States'
import { getWorldById, DEFAULT_WORLD_UI, type WorldUI } from '@/features/story/lib/worlds'
import { writeChapter } from '@/features/story/lib/writeChapter'
import { StoryReader } from '@/features/story/components/StoryReader'
import { readHash } from '@/features/story/lib/reading'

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
  return `${fallback}（${response.status}）`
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
  const [reading, setReading] = useState<number | null>(null) // 网址带 #read 时翻开书，数字是第几章
  const [storyName, setStoryName] = useState('') // 自己起的名字
  const [lostLine, setLostLine] = useState(false) // 写到一半断了线，正在问写好了没有
  const knownDay = useRef<number>() // 服务器说写到第几章；没读到之前不带章数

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

  useEffect(() => {
    const look = () => setReading(readHash(window.location.hash))
    look()
    window.addEventListener('hashchange', look)
    return () => window.removeEventListener('hashchange', look)
  }, [])
  const openBook = (day = 0) => {
    window.location.hash = day ? `read-${day}` : 'read'
  }
  const turnTo = (day: number) => {
    // 翻页不留历史，返回键一次就合上书
    window.history.replaceState(null, '', `#read-${day}`)
    setReading(day)
  }
  const closeBook = () => {
    window.history.replaceState(null, '', window.location.pathname)
    setReading(null)
  }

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

  const rename = async (title: string): Promise<string | null> => {
    try {
      const response = await accountFetch(`/api/story/${storyId}/meta`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title }),
      })
      if (!response.ok) return await readErrorMessage(response, '名字没存上')
      setStoryName(title)
      return null
    } catch {
      return '没连上网，名字还没存。'
    }
  }

  const checkStoryExists = async () => {
    try {
      const response = await accountFetch(`/api/story/${storyId}/meta`)
      if (response.ok) {
        const meta = await response.json()
        setStoryExists(true)
        setStoryName(meta.title || '')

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
    const header = document.querySelector<HTMLElement>('[data-app] > header')?.offsetHeight ?? 0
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
        knownDay.current = data.day || 0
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
    setLostLine(false)

    try {
      const day = knownDay.current === undefined ? undefined : knownDay.current + 1
      const data = await writeChapter({
        send: () =>
          accountFetch(`/api/story/${storyId}/chat`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ message: userEvent, allowFinal, day }),
          }),
        onLost: () => setLostLine(true),
        onBehind: () => Promise.all([loadStory(), loadState()]),
      })
      knownDay.current = data.day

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
      setEntries((prev) => [...prev.filter((e) => e.day !== newEntry.day), newEntry])
      setArrived((n) => n + 1)
      return true
    } catch (error) {
      console.error('Error:', error)
      setError(error instanceof Error ? error.message : '生成故事时出错。')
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
      // 断线时服务器可能已经改好了，读一遍最新的，别让人对着旧的那版再重写一次
      if (error instanceof TypeError) {
        void loadStory()
        void loadState()
        setError('连接断了一下，已经重新读了最新一章。没变的话再重写一次。')
      } else setError(error instanceof Error ? error.message : '重写失败，请稍后再试。')
      throw error
    } finally {
      setIsRewriting(false)
    }
  }

  const currentDay = entries.length > 0 ? entries[entries.length - 1].day : 0
  const latestEntry = entries.length > 0 ? entries[entries.length - 1] : null

  if (storyExists === false) return <Loading>这个故事找不到了，正在回故事库…</Loading>
  if (loadError) {
    return (
      <div style={{ maxWidth: 800, margin: '0 auto', padding: '20px 16px' }}>
        <Trouble onRetry={loadAll}>{loadError}</Trouble>
      </div>
    )
  }
  if (storyExists === null) return <Loading>正在打开故事…</Loading>

  return (
    <div className="chronicle-app">
      {reading !== null && entries.length > 0 && (
        <StoryReader storyId={storyId} title={storyName || worldUI.storyTitle} chapters={entries} start={reading} go={turnTo} onWrite={closeBook} />
      )}
      <main className="chronicle-main">
        <div className="chronicle-content">
          <StoryHeader currentDay={currentDay} onSettingsClick={() => setIsSettingsOpen(true)} onRead={entries.length ? () => openBook() : undefined} worldUI={worldUI} name={storyName} />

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
            draftKey={`story-draft:${storyId}`}
            placeholder={worldUI.todaysEventPlaceholder}
          />
          
          {/* Error display */}
          {error && (
            <Trouble>{error}</Trouble>
          )}
          
          {/* Loading state */}
          {isLoading && (
            <div className="chronicle-loading">
              <div className="writing-state">
                <Loading>{lostLine ? '连接断了一下，正在看这一章写好了没有…' : '正在写这一章…'}</Loading>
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
                  onRead={() => openBook(entry.day)}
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
        title={storyName}
        onRename={rename}
      />
    </div>
  )
}
