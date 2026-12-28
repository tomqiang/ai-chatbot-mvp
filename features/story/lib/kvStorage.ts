import { createClient } from 'redis'
import { randomUUID } from 'crypto'
import { describeRedisError, redisSocketOptions, toRedisFailure } from '@/shared/lib/redisErrors'

import { storyScope } from './scope'
import type { RecentStory } from './recentKey'
import { safeJsonField } from '@/shared/lib/safeJson'

// Story metadata structure
export interface StoryMeta {
  storyId: string
  worldId: string
  worldVersion?: string
  createdAt: string
  updatedAt: string
  title?: string
  lastDay: number
  lastSummary?: string
}

// Story state structure (per story)
export interface StoryState {
  day: number
  summary: string
  worldId?: string
  worldVersion?: string
}

export interface StoryEntry {
  day: number
  userEvent: string
  storyText: string
  createdAt: string
  revision?: number
  updatedAt?: string
  title?: string
  anchors?: {
    a: string // specific place/object
    b: string // unresolved clue/foreshadowing
    c: string // character state/constraint
  }
  suggestions?: string[]
  event_keywords?: string[] // Keywords extracted from userEvent for title anchoring
  // 这一章之后的权威摘要。重写下一章时直接用，不再重算全部章节的摘要。
  summaryAfter?: string
}

// 首页「继续上次的故事」读的那一份，见 recentKey.ts
function recentValue(storyId: string, worldId: string | undefined, day: number, chapter: string, at: string) {
  const recent: RecentStory = { storyId, worldId: worldId || 'middle_earth', day, chapter, at }
  return JSON.stringify(recent)
}

// Redis client singleton for serverless (reused across invocations in the same container)
let redisClient: ReturnType<typeof createClient> | null = null
let connecting: Promise<ReturnType<typeof createClient>> | null = null

async function connectRedis(): Promise<ReturnType<typeof createClient>> {
  // Vercel Redis Marketplace sets REDIS_URL automatically
  const redisUrl = process.env.REDIS_URL

  if (!redisUrl) {
    throw new Error(
      'REDIS_URL 没有设置。请在 Vercel 项目的 Settings → Environment Variables 里确认 REDIS_URL 存在。'
    )
  }

  const client = createClient({
    url: redisUrl,
    // Fail within a few seconds when the database is unreachable
    socket: redisSocketOptions,
  })

  client.on('error', (err: Error) => {
    console.error('Redis Client Error:', describeRedisError(err))
  })

  try {
    await client.connect()
  } catch (error) {
    client.disconnect().catch(() => {})
    throw error
  }
  return client
}

export async function getRedisClient() {
  // In serverless, we reuse the connection if it exists and is connected
  if (redisClient && redisClient.isOpen) {
    return redisClient
  }

  // Share one connection attempt between concurrent callers
  if (!connecting) {
    connecting = connectRedis()
      .then(client => {
        redisClient = client
        return client
      })
      .catch(error => {
        redisClient = null
        throw toRedisFailure('无法连接 Redis', error)
      })
      .finally(() => {
        connecting = null
      })
  }
  return connecting
}

// Simple lock implementation using Redis SET with NX and EX.
// Returns false only when someone else holds the lock; a Redis failure is
// thrown so the caller can show the real reason.
async function acquireLock(lockKey: string, ttlSeconds: number): Promise<string | null> {
  const client = await getRedisClient()
  const token = randomUUID()
  try {
    const result = await client.set(lockKey, token, { NX: true, EX: ttlSeconds })
    return result === 'OK' ? token : null
  } catch (error) {
    console.error(`Error acquiring lock ${lockKey}:`, describeRedisError(error))
    throw toRedisFailure('Redis 出错', error)
  }
}

async function releaseLock(lockKey: string, token?: string | null): Promise<void> {
  try {
    const client = await getRedisClient()
    // 只释放自己持有的锁，过期后不删别人的。
    if (token) await client.eval("if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end", { keys: [lockKey], arguments: [token] })
    else await client.del(lockKey)
  } catch (error) {
    console.error(`Error releasing lock ${lockKey}:`, describeRedisError(error))
  }
}

// Thrown when another request is already writing a chapter for the same story.
export class StoryBusyError extends Error {
  constructor(storyId: string) {
    super(`Story ${storyId} is already being updated. Please wait for it to finish.`)
    this.name = 'StoryBusyError'
  }
}

// Run fn while holding a per-story lock, so two requests (for example a
// double tap on "generate") can't both read day N, both call the model, and
// then both write day N+1. The lock carries a random token and is only
// released by its owner, so an expired lock never deletes someone else's.
export async function withStoryLock<T>(
  storyId: string,
  fn: () => Promise<T>,
  ttlSeconds = 75 // no route runs longer than 60 seconds, so a lock older than that was left by a killed request
): Promise<T> {
  const client = await getRedisClient()
  const lockKey = (await storyScope()).writeLock(storyId)
  const token = `${Date.now()}-${Math.random().toString(36).slice(2)}`
  const acquired = await client
    .set(lockKey, token, { NX: true, EX: ttlSeconds })
    .catch((error: unknown) => {
      throw toRedisFailure('Redis 出错', error)
    })
  if (acquired !== 'OK') {
    throw new StoryBusyError(storyId)
  }
  try {
    return await fn()
  } finally {
    try {
      await client.eval(
        "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end",
        { keys: [lockKey], arguments: [token] }
      )
    } catch (error) {
      console.error(`Error releasing lock ${lockKey}:`, error)
    }
  }
}

// Old unowned keys are left intact, outside every personal library.
export async function getActiveStoryId(): Promise<string | null> {
  try {
    const keys = await storyScope()
    const client = await getRedisClient()
    return await client.get(keys.active)
  } catch (error) {
    console.error('Error getting active story ID:', error)
    return null
  }
}

// Set active story ID
export async function setActiveStoryId(storyId: string): Promise<void> {
  try {
    const keys = await storyScope()
    const client = await getRedisClient()
    // Validate story exists
    const meta = await client.hGetAll(keys.meta(storyId))
    if (!meta || Object.keys(meta).length === 0) {
      throw new Error(`Story ${storyId} does not exist`)
    }
    await client.set(keys.active, storyId)
  } catch (error) {
    console.error('Error setting active story ID:', error)
    throw error
  }
}

export const MAX_TITLE = 30

// 给故事起个名字，空的就是用回世界的名字。
export async function renameStory(storyId: string, title: string): Promise<void> {
  const keys = await storyScope()
  const client = await getRedisClient()
  if (title) await client.hSet(keys.meta(storyId), 'title', title)
  else await client.hDel(keys.meta(storyId), 'title')
}

// List all stories (from stories index)
export async function listStories(): Promise<StoryMeta[]> {
  try {
    const keys = await storyScope()
    const client = await getRedisClient()
    const storyIds = await client.zRange(keys.index, 0, -1, { REV: true }) // Latest first

    const stories: StoryMeta[] = []
    for (const storyId of storyIds) {
      const metaData = await client.hGetAll(keys.meta(storyId))
      if (metaData && Object.keys(metaData).length > 0) {
        stories.push({
          storyId: metaData.storyId || storyId,
          worldId: metaData.worldId || 'middle_earth',
          worldVersion: metaData.worldVersion,
          createdAt: metaData.createdAt || new Date().toISOString(),
          updatedAt: metaData.updatedAt || new Date().toISOString(),
          title: metaData.title,
          lastDay: parseInt(metaData.lastDay || '0', 10),
          lastSummary: metaData.lastSummary,
        })
      }
    }

    return stories
  } catch (error) {
    // An empty list would look as if every story were gone.
    console.error('Error listing stories:', error)
    throw error
  }
}

// Get story metadata
export async function getStoryMeta(storyId: string): Promise<StoryMeta | null> {
  try {
    const keys = await storyScope()
    const client = await getRedisClient()
    const metaData = await client.hGetAll(keys.meta(storyId))
    
    if (!metaData || Object.keys(metaData).length === 0) {
      return null
    }

    return {
      storyId: metaData.storyId || storyId,
      worldId: metaData.worldId || 'middle_earth',
      worldVersion: metaData.worldVersion,
      createdAt: metaData.createdAt || new Date().toISOString(),
      updatedAt: metaData.updatedAt || new Date().toISOString(),
      title: metaData.title,
      lastDay: parseInt(metaData.lastDay || '0', 10),
      lastSummary: metaData.lastSummary,
    }
  } catch (error) {
    console.error('Error getting story meta:', error)
    throw error
  }
}

// Create new story
export async function createStory(
  storyId: string,
  worldId: string,
  initialSummary: string
): Promise<void> {
  const keys = await storyScope()
  const lockKey = keys.createLock
  const acquired = await acquireLock(lockKey, 30)
  
  if (!acquired) {
    throw new Error('正在创建另一个新故事，请等几秒再试。')
  }

  try {
    const client = await getRedisClient()
    const now = new Date().toISOString()

    // Create story metadata
    const meta: StoryMeta = {
      storyId,
      worldId,
      createdAt: now,
      updatedAt: now,
      lastDay: 0,
      lastSummary: initialSummary,
    }

    await client
      .multi()
      .hSet(keys.meta(storyId), {
        storyId: meta.storyId,
        worldId: meta.worldId,
        createdAt: meta.createdAt,
        updatedAt: meta.updatedAt,
        lastDay: '0',
        lastSummary: initialSummary,
      })
      .hSet(keys.state(storyId), { day: '0', summary: initialSummary, worldId: worldId })
      .zAdd(keys.index, { score: Date.now(), value: storyId })
      .set(keys.active, storyId)
      .set(keys.recent, recentValue(storyId, worldId, 0, '', now))
      .exec()
  } catch (error) {
    throw toRedisFailure('保存新故事时 Redis 出错', error)
  } finally {
    await releaseLock(lockKey, acquired)
  }
}

// Load story state for a specific storyId
export async function loadStoryState(storyId: string): Promise<StoryState> {
  try {
    const keys = await storyScope()
    const client = await getRedisClient()
    const stateData = await client.hGetAll(keys.state(storyId))
    
    if (stateData && Object.keys(stateData).length > 0) {
      return {
        day: parseInt(stateData.day || '0', 10),
        summary: stateData.summary || '',
        worldId: stateData.worldId,
        worldVersion: stateData.worldVersion,
      }
    }

    // If story doesn't exist, throw error
    throw new Error(`Story ${storyId} not found`)
  } catch (error) {
    console.error(`Error loading story state for ${storyId}:`, error)
    throw error
  }
}

// Save story state for a specific storyId
export async function saveStoryState(storyId: string, state: StoryState, chapter = ''): Promise<void> {
  try {
    const keys = await storyScope()
    const client = await getRedisClient()
    const now = new Date().toISOString()

    await client
      .multi()
      .hSet(keys.state(storyId), {
        day: String(state.day),
        summary: state.summary,
        worldId: state.worldId || '',
        worldVersion: state.worldVersion || '',
      })
      .hSet(keys.meta(storyId), { updatedAt: now, lastDay: String(state.day), lastSummary: state.summary })
      .set(keys.recent, recentValue(storyId, state.worldId, state.day, chapter, now))
      .exec()
  } catch (error) {
    console.error(`Error saving story state for ${storyId}:`, error)
    throw error
  }
}

// Load all story entries for a specific storyId
export async function loadStoryEntries(storyId: string): Promise<StoryEntry[]> {
  try {
    const keys = await storyScope()
    const client = await getRedisClient()
    const dayStrings = await client.zRange(keys.days(storyId), 0, -1)
    
    const entries: StoryEntry[] = []
    // 一次管道读完所有章节，不逐章往返。
    const readAll = client.multi()
    for (const dayStr of dayStrings) readAll.hGetAll(keys.entry(storyId, parseInt(dayStr, 10)))
    const rows = dayStrings.length ? ((await readAll.exec()) as unknown as Record<string, string>[]) : []
    for (const entryData of rows) {

      if (entryData && Object.keys(entryData).length > 0) {
        entries.push({
          day: parseInt(entryData.day || '0', 10),
          userEvent: entryData.userEvent || '',
          storyText: entryData.storyText || '',
          createdAt: entryData.createdAt || new Date().toISOString(),
          revision: parseInt(entryData.revision || '1', 10),
          updatedAt: entryData.updatedAt,
          title: entryData.title,
          anchors: safeJsonField(entryData.anchors),
          suggestions: safeJsonField(entryData.suggestions),
          event_keywords: safeJsonField(entryData.event_keywords),
          summaryAfter: entryData.summaryAfter || undefined,
        })
      }
    }

    return entries.sort((a, b) => a.day - b.day)
  } catch (error) {
    console.error(`Error loading story entries for ${storyId}:`, error)
    throw error
  }
}

function entryFields(entry: StoryEntry): Record<string, string> {
  return {
    day: String(entry.day),
    userEvent: entry.userEvent,
    storyText: entry.storyText,
    createdAt: entry.createdAt,
    revision: String(entry.revision || 1),
    updatedAt: entry.updatedAt || entry.createdAt,
    title: entry.title || '',
    anchors: JSON.stringify(entry.anchors || {}),
    suggestions: JSON.stringify(entry.suggestions || []),
    event_keywords: JSON.stringify(entry.event_keywords || []),
    summaryAfter: entry.summaryAfter || '',
  }
}

// 章节、状态、元数据一次写入：中途失败不会出现有章节没状态（或反过来）。
export async function saveChapter(storyId: string, entry: StoryEntry, state: StoryState): Promise<void> {
  const keys = await storyScope()
  const client = await getRedisClient()
  const now = new Date().toISOString()
  await client
    .multi()
    .hSet(keys.entry(storyId, entry.day), entryFields(entry))
    .zAdd(keys.days(storyId), { score: entry.day, value: String(entry.day) })
    .hSet(keys.state(storyId), {
      day: String(state.day),
      summary: state.summary,
      worldId: state.worldId || '',
      worldVersion: state.worldVersion || '',
    })
    .hSet(keys.meta(storyId), { updatedAt: now, lastDay: String(state.day), lastSummary: state.summary })
    .set(keys.recent, recentValue(storyId, state.worldId, state.day, entry.title || '', now))
    .exec()
}

// Save story entry for a specific storyId
export async function saveStoryEntry(storyId: string, entry: StoryEntry): Promise<void> {
  try {
    const keys = await storyScope()
    const client = await getRedisClient()
    
    await client
      .multi()
      .hSet(keys.entry(storyId, entry.day), entryFields(entry))
      .zAdd(keys.days(storyId), { score: entry.day, value: String(entry.day) })
      .exec()
  } catch (error) {
    console.error(`Error saving story entry for ${storyId}:`, error)
    throw error
  }
}

// Update existing story entry for a specific storyId
export async function updateStoryEntry(
  storyId: string,
  day: number,
  updatedEntry: Partial<StoryEntry>
): Promise<void> {
  try {
    const keys = await storyScope()
    const client = await getRedisClient()
    const existingData = await client.hGetAll(keys.entry(storyId, day))
    
    if (!existingData || Object.keys(existingData).length === 0) {
      throw new Error(`Entry for day ${day} not found in story ${storyId}`)
    }

    const now = new Date().toISOString()
    const updated: Record<string, string> = {
      ...existingData,
      updatedAt: now,
    }

    if (updatedEntry.userEvent !== undefined) updated.userEvent = updatedEntry.userEvent
    if (updatedEntry.storyText !== undefined) updated.storyText = updatedEntry.storyText
    if (updatedEntry.title !== undefined) updated.title = updatedEntry.title || ''
    if (updatedEntry.anchors !== undefined) updated.anchors = JSON.stringify(updatedEntry.anchors || {})
    if (updatedEntry.suggestions !== undefined) updated.suggestions = JSON.stringify(updatedEntry.suggestions || [])
    if (updatedEntry.event_keywords !== undefined) updated.event_keywords = JSON.stringify(updatedEntry.event_keywords || [])
    if (updatedEntry.revision !== undefined) updated.revision = String(updatedEntry.revision)
    if (updatedEntry.summaryAfter !== undefined) updated.summaryAfter = updatedEntry.summaryAfter

    await client.hSet(keys.entry(storyId, day), updated)
  } catch (error) {
    console.error(`Error updating story entry for ${storyId}:`, error)
    throw error
  }
}

// Get entry by day for a specific storyId
export async function getStoryEntryByDay(storyId: string, day: number): Promise<StoryEntry | null> {
  try {
    const keys = await storyScope()
    const client = await getRedisClient()
    const entryData = await client.hGetAll(keys.entry(storyId, day))
    
    if (!entryData || Object.keys(entryData).length === 0) {
      return null
    }

    return {
      day: parseInt(entryData.day || '0', 10),
      userEvent: entryData.userEvent || '',
      storyText: entryData.storyText || '',
      createdAt: entryData.createdAt || new Date().toISOString(),
      revision: parseInt(entryData.revision || '1', 10),
      updatedAt: entryData.updatedAt,
      title: entryData.title,
      anchors: safeJsonField(entryData.anchors),
      suggestions: safeJsonField(entryData.suggestions),
      event_keywords: safeJsonField(entryData.event_keywords),
      summaryAfter: entryData.summaryAfter || undefined,
    }
  } catch (error) {
    console.error(`Error getting story entry for ${storyId}:`, error)
    throw error
  }
}
