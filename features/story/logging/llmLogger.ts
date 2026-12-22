import { storyScope } from '../lib/scope'
import { createClient } from 'redis'
import { redisSocketOptions } from '@/shared/lib/redisErrors'

// Redis client for logging (reuse connection pattern)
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
    throw new Error('REDIS_URL not configured')
  }

  isConnecting = true
  try {
    redisClient = createClient({ 
      url: redisUrl,
      // Fail within a few seconds when the database is unreachable
      socket: redisSocketOptions,
    })
    
    redisClient.on('error', (err: Error) => {
      console.error('Redis Logger Client Error:', err)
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

// Constants
const RETENTION_MS = 24 * 60 * 60 * 1000 // 24 hours

// Redact sensitive information
function redactSensitive(text: string): string {
  if (!text) return text
  
  // Mask API keys (sk-...)
  let redacted = text.replace(/sk-[a-zA-Z0-9]{20,}/g, 'sk-***')
  
  // Mask long token-like sequences (32+ alphanumeric chars)
  redacted = redacted.replace(/\b[a-zA-Z0-9]{32,}\b/g, '***')
  
  return redacted
}

// Truncate string to max length
function truncate(text: string, maxLength: number): string {
  if (!text || text.length <= maxLength) return text
  return text.substring(0, maxLength) + '...[truncated]'
}

export interface LLMLogMeta {
  day?: number
  revision?: number
  requestId?: string
  [key: string]: unknown
}

export interface LLMLogInput {
  op: string // "chapter" | "metadata" | "rewrite"
  route: string // API route path
  model: string // OpenAI model name
  input: string | unknown // Input to LLM
  meta?: LLMLogMeta
}

export interface LLMLogResult {
  id: string
  ts: number
  op: string
  route: string
  model: string
  status: 'success' | 'error'
  latencyMs: number
  input: string
  output?: string
  error?: string
  day?: number
  revision?: number
  requestId?: string
  tokensIn?: number
  tokensOut?: number
}

// Generate unique log ID
function generateLogId(): string {
  return `${Date.now()}-${Math.random().toString(36).substring(2, 11)}`
}

// Log LLM call to Redis
async function logToRedis(result: LLMLogResult): Promise<void> {
  // Check if logging is enabled
  if (process.env.LOG_LLM !== 'true') {
    console.log('[LLM Logger] Logging disabled (LOG_LLM !== true)')
    return
  }

  console.log('[LLM Logger] Attempting to log:', { op: result.op, route: result.route, status: result.status })

  try {
    const keys = await storyScope()
    const client = await getRedisClient()
    const logId = result.id
    const hashKey = keys.log(logId)
    const nowMs = Date.now()

    // Prepare hash fields
    const hashData: Record<string, string> = {
      ts: result.ts.toString(),
      route: result.route,
      op: result.op,
      model: result.model,
      status: result.status,
      latencyMs: result.latencyMs.toString(),
      input: truncate(redactSensitive(String(result.input)), 8000),
    }

    if (result.output) {
      hashData.output = truncate(redactSensitive(String(result.output)), 8000)
    }
    if (result.error) {
      hashData.error = truncate(redactSensitive(String(result.error)), 8000)
    }
    if (result.day !== undefined) {
      hashData.day = result.day.toString()
    }
    if (result.revision !== undefined) {
      hashData.revision = result.revision.toString()
    }
    if (result.requestId) {
      hashData.requestId = result.requestId
    }
    if (result.tokensIn !== undefined) {
      hashData.tokensIn = result.tokensIn.toString()
    }
    if (result.tokensOut !== undefined) {
      hashData.tokensOut = result.tokensOut.toString()
    }

    // Use pipeline for atomic operations
    const pipeline = client.multi()
    
    // Add to index (ZSET) - use timestamp as score
    pipeline.zAdd(keys.logIndex, {
      score: nowMs,
      value: logId,
    })

    // Store log data (HASH)
    pipeline.hSet(hashKey, hashData)

    // Set expiration (24 hours)
    pipeline.expire(hashKey, 86400)

    // Prune old entries from index
    const cutoffMs = nowMs - RETENTION_MS
    pipeline.zRemRangeByScore(keys.logIndex, '-inf', cutoffMs)

    const execResult = await pipeline.exec()
    console.log('[LLM Logger] Successfully logged:', { 
      id: logId, 
      op: result.op, 
      score: nowMs,
      execResult: execResult ? 'ok' : 'failed'
    })
  } catch (error) {
    // Don't throw - logging failures shouldn't break the app
    console.error('[LLM Logger] Failed to log LLM call:', error)
    if (error instanceof Error) {
      console.error('[LLM Logger] Error details:', error.message, error.stack)
    }
  }
}

// Passed to the wrapped function so it can report token usage.
// The wrapped function usually returns parsed data, not the raw OpenAI
// response, so usage has to be handed over explicitly.
export interface LLMCallContext {
  recordUsage: (usage?: { prompt_tokens?: number; completion_tokens?: number } | null) => void
}

// Wrapper function to log LLM calls
export async function callLLMWithLog<T>(
  { op, route, model, input, meta = {} }: LLMLogInput,
  fnCallOpenAI: (log: LLMCallContext) => Promise<T>
): Promise<T> {
  const startTime = Date.now()
  const logId = generateLogId()
  const requestId = meta.requestId || `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`

  let output: T | undefined
  let error: Error | undefined
  let tokensIn: number | undefined
  let tokensOut: number | undefined

  const context: LLMCallContext = {
    recordUsage: (usage) => {
      if (!usage) return
      tokensIn = usage.prompt_tokens
      tokensOut = usage.completion_tokens
    },
  }

  try {
    output = await fnCallOpenAI(context)

    const latencyMs = Date.now() - startTime

    // Log success
    await logToRedis({
      id: logId,
      ts: startTime,
      op,
      route,
      model,
      status: 'success',
      latencyMs,
      input: typeof input === 'string' ? input : JSON.stringify(input),
      output: typeof output === 'string' ? output : JSON.stringify(output),
      day: meta.day,
      revision: meta.revision,
      requestId,
      tokensIn,
      tokensOut,
    })

    return output
  } catch (err) {
    error = err instanceof Error ? err : new Error(String(err))
    const latencyMs = Date.now() - startTime

    // Log error
    await logToRedis({
      id: logId,
      ts: startTime,
      op,
      route,
      model,
      status: 'error',
      latencyMs,
      input: typeof input === 'string' ? input : JSON.stringify(input),
      error: error.message,
      day: meta.day,
      revision: meta.revision,
      requestId,
      tokensIn,
      tokensOut,
    })

    throw error
  }
}

// Get logs from Redis
export async function getLogs(options: {
  cursor?: number
  limit?: number
  status?: 'all' | 'error'
  op?: string
}): Promise<{ items: LLMLogResult[]; nextCursor?: number }> {
  const { cursor, status = 'all', op } = options
  // Guard against NaN/0/huge values coming from the query string
  const limit = Number.isFinite(options.limit) ? Math.min(Math.max(Math.floor(options.limit as number), 1), 100) : 20

  try {
    const keys = await storyScope()
    const client = await getRedisClient()
    const nowMs = Date.now()
    const cutoffMs = nowMs - RETENTION_MS

    console.log('[LLM Logger] Fetching logs:', { cursor, limit, status, op, cutoffMs, nowMs })

    const minScore = cutoffMs
    const allItems = (await client.zRangeWithScores(keys.logIndex, 0, -1)) as Array<{ value: string; score: number }>
    // 先按分数排序，再逐批取详情并过滤，凑满一页为止：
    // 先截断后过滤会让筛选结果莫名变少。
    const candidates = allItems
      .filter(item => item.score >= minScore && (cursor === undefined ? item.score <= nowMs : item.score < cursor))
      .sort((a, b) => b.score - a.score || b.value.localeCompare(a.value))

    const items: LLMLogResult[] = []
    let lastScore: number | undefined
    let exhausted = true
    for (let i = 0; i < candidates.length; i += 50) {
      const chunk = candidates.slice(i, i + 50)
      const pipeline = client.multi()
      chunk.forEach((item) => pipeline.hGetAll(keys.log(item.value)))
      const results = await pipeline.exec()
      for (let j = 0; j < chunk.length; j++) {
        const result = results[j]
        if (!result || typeof result !== 'object' || Array.isArray(result)) continue
        const logData: Record<string, string> = {}
        for (const [key, value] of Object.entries(result)) {
          logData[key] = typeof value === 'string' ? value : String(value)
        }
        if (Object.keys(logData).length === 0) continue
        const log: LLMLogResult = {
          id: chunk[j].value,
          ts: parseInt(logData.ts || '0'),
          op: logData.op || '',
          route: logData.route || '',
          model: logData.model || '',
          status: (logData.status as 'success' | 'error') || 'success',
          latencyMs: parseInt(logData.latencyMs || '0'),
          input: logData.input || '',
          output: logData.output,
          error: logData.error,
          day: logData.day ? parseInt(logData.day) : undefined,
          revision: logData.revision ? parseInt(logData.revision) : undefined,
          requestId: logData.requestId,
          tokensIn: logData.tokensIn ? parseInt(logData.tokensIn) : undefined,
          tokensOut: logData.tokensOut ? parseInt(logData.tokensOut) : undefined,
        }
        if (status === 'error' && log.status !== 'error') continue
        if (op && log.op !== op) continue
        if (items.length === limit) { exhausted = false; break }
        items.push(log)
        lastScore = chunk[j].score
      }
      if (!exhausted) break
    }
    // 同一毫秒多条时 cursor 按分数排他会跳过同分剩余条目；用 score-0.5 让下一页包含同分，
    // 客户端按 id 去重（LogsList append 时过滤已有 id）。
    return { items, nextCursor: exhausted ? undefined : lastScore !== undefined ? lastScore + 0.5 : undefined }
  } catch (error) {
    // 出错就抛给路由返回 500，不要装成空列表。
    console.error('Failed to get logs:', error)
    throw error
  }
}

// Get single log by ID
export async function getLogById(id: string): Promise<LLMLogResult | null> {
  try {
    const keys = await storyScope()
    const client = await getRedisClient()
    const rawData = await client.hGetAll(keys.log(id))

    if (!rawData || Object.keys(rawData).length === 0) {
      return null
    }

    // Convert Buffer values to strings if needed
    const logData: Record<string, string> = {}
    for (const [key, value] of Object.entries(rawData)) {
      logData[key] = typeof value === 'string' ? value : String(value)
    }

    return {
      id,
      ts: parseInt(logData.ts || '0'),
      op: logData.op || '',
      route: logData.route || '',
      model: logData.model || '',
      status: (logData.status as 'success' | 'error') || 'success',
      latencyMs: parseInt(logData.latencyMs || '0'),
      input: logData.input || '',
      output: logData.output,
      error: logData.error,
      day: logData.day ? parseInt(logData.day) : undefined,
      revision: logData.revision ? parseInt(logData.revision) : undefined,
      requestId: logData.requestId,
      tokensIn: logData.tokensIn ? parseInt(logData.tokensIn) : undefined,
      tokensOut: logData.tokensOut ? parseInt(logData.tokensOut) : undefined,
    }
  } catch (error) {
    console.error('Failed to get log by ID:', error)
    return null
  }
}
