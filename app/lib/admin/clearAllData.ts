import { storyScope } from '@/features/story/lib/scope'
import { createClient } from 'redis'
import { describeRedisError, redisSocketOptions, toRedisFailure } from '@/shared/lib/redisErrors'

// Redis client for admin operations
let redisClient: ReturnType<typeof createClient> | null = null
let isConnecting = false

async function getRedisClient() {
  if (redisClient && redisClient.isOpen) {
    return redisClient
  }

  if (isConnecting && redisClient) {
    while (!redisClient.isOpen && isConnecting) {
      await new Promise(resolve => setTimeout(resolve, 100))
    }
    if (redisClient.isOpen) {
      return redisClient
    }
  }

  const redisUrl = process.env.REDIS_URL
  if (!redisUrl) {
    throw new Error('REDIS_URL 没有设置。')
  }

  isConnecting = true
  try {
    redisClient = createClient({ 
      url: redisUrl,
      // Fail within a few seconds when the database is unreachable
      socket: redisSocketOptions,
    })
    
    redisClient.on('error', (err: Error) => {
      console.error('Redis Admin Client Error:', err)
    })

    await redisClient.connect()
    isConnecting = false
    return redisClient
  } catch (error) {
    isConnecting = false
    redisClient = null
    throw error
  }
}

const LOCK_TTL = 30 // seconds

// Acquire lock
// Returns false only when another clear holds the lock; a Redis failure is
// thrown so the caller can report the real reason.
async function acquireLock(lockKey: string): Promise<string | null> {
  try {
    const client = await getRedisClient()
    const token = Date.now().toString() + ':' + Math.random().toString(36).slice(2)
    // SET key value NX EX ttl - only set if not exists, with expiration
    const result = await client.set(lockKey, token, {
      EX: LOCK_TTL,
      NX: true,
    })
    return result === 'OK' ? token : null
  } catch (error) {
    console.error('Failed to acquire lock:', describeRedisError(error))
    throw toRedisFailure('无法连接 Redis', error)
  }
}

// Release lock
async function releaseLock(lockKey: string, token: string): Promise<void> {
  try {
    const client = await getRedisClient()
    // 只放自己的锁：超时后别人拿到的锁不能被这里删掉。
    await client.eval(
      "if redis.call('get',KEYS[1])==ARGV[1] then return redis.call('del',KEYS[1]) end return 0",
      { keys: [lockKey], arguments: [token] }
    )
  } catch (error) {
    console.error('Failed to release lock:', error)
  }
}

// Scan and delete keys matching pattern
async function scanAndDelete(pattern: string, batchSize = 200): Promise<number> {
  const client = await getRedisClient()
  let cursor = 0
  let deleted = 0

  do {
    // SCAN cursor MATCH pattern COUNT count
    const result = await client.scan(cursor, {
      MATCH: pattern,
      COUNT: batchSize,
    })
    
    cursor = result.cursor
    const keys = result.keys

    if (keys.length > 0) {
      // Use UNLINK if available (non-blocking), otherwise DEL
      try {
        await client.unlink(keys)
        deleted += keys.length
      } catch (error) {
        // Fallback to DEL if UNLINK not available
        await client.del(keys)
        deleted += keys.length
      }
    }
  } while (cursor !== 0)

  return deleted
}

// Only stories and generation logs belonging to the current account.
export async function clearAllData(): Promise<{ ok: boolean; deleted: number; tookMs: number; error?: string }> {
  const startTime = Date.now()
  const keys = await storyScope()

  // Acquire lock
  let lockToken: string | null
  try {
    lockToken = await acquireLock(keys.clearLock)
  } catch (error) {
    return {
      ok: false,
      deleted: 0,
      tookMs: Date.now() - startTime,
      error: '数据库暂时连不上，没有清空，请稍后再试。',
    }
  }
  if (!lockToken) {
    return {
      ok: false,
      deleted: 0,
      tookMs: Date.now() - startTime,
      error: '另一次清空正在进行，请稍后再试。',
    }
  }

  try {
    const totalDeleted = await scanAndDelete(keys.prefix + '*')
    const tookMs = Date.now() - startTime
    console.log(`[Clear All] Completed: deleted ${totalDeleted} keys in ${tookMs}ms`)

    return {
      ok: true,
      deleted: totalDeleted,
      tookMs,
    }
  } catch (error) {
    console.error('[Clear All] Error:', describeRedisError(error))
    return {
      ok: false,
      deleted: 0,
      tookMs: Date.now() - startTime,
      error: '清空时数据库出错，请稍后再试。',
    }
  } finally {
    // Always release lock
    await releaseLock(keys.clearLock, lockToken)
  }
}
