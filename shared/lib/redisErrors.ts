// 每个 Redis 客户端都用下面的连接选项，所以在这里带上计数，新 app 不用自己接。
import './dbMeter'

// Helpers for turning Redis failures into messages that are safe to show on
// the page. Connection errors from the `redis` client are often wrapped
// (ReconnectStrategyError -> socketError, Node's AggregateError -> errors[]),
// and the useful part, such as "getaddrinfo ENOTFOUND ..." or "WRONGPASS ...",
// sits inside. These helpers dig it out and strip anything secret.

// Socket options shared by every Redis client in the app, so a dead or deleted
// database fails within a few seconds instead of hanging the request.
export const REDIS_CONNECT_TIMEOUT_MS = 3000
export const REDIS_MAX_RETRIES = 2

export function redisReconnectStrategy(retries: number): number | Error {
  if (retries >= REDIS_MAX_RETRIES) {
    return new Error(`重试 ${REDIS_MAX_RETRIES} 次仍失败`)
  }
  return Math.min((retries + 1) * 100, 500)
}

export const redisSocketOptions = {
  connectTimeout: REDIS_CONNECT_TIMEOUT_MS,
  reconnectStrategy: redisReconnectStrategy,
}

// Remove connection strings and credentials from a message.
export function redactRedisSecrets(text: string): string {
  return text
    .replace(/\brediss?:\/\/\S+/gi, 'redis://***')
    .replace(/\/\/[^\s/@]*@/g, '//***@')
    .replace(/(password|passwd|pwd|token|secret)\s*[=:]\s*\S+/gi, '$1=***')
}

type ErrorLike = Error & {
  code?: unknown
  socketError?: unknown
  errors?: unknown
  cause?: unknown
}

function describeOne(error: Error): string {
  const e = error as ErrorLike
  const message = (e.message || '').trim()
  const code = typeof e.code === 'string' ? e.code : ''
  if (code && !message.includes(code)) {
    return message ? `${code} ${message}` : code
  }
  return message || e.name || ''
}

function innerError(error: Error): unknown {
  const e = error as ErrorLike
  if (e.socketError) return e.socketError
  if (Array.isArray(e.errors) && e.errors.length > 0) return e.errors[0]
  return e.cause
}

// A short, secret-free description of a Redis error, outermost first:
// "重试 2 次仍失败；原因：getaddrinfo ENOTFOUND redis-123.example.com"
export function describeRedisError(error: unknown): string {
  const parts: string[] = []
  const seen = new Set<unknown>()
  let current: unknown = error

  while (current !== undefined && current !== null && !seen.has(current) && parts.length < 4) {
    seen.add(current)
    if (current instanceof Error) {
      const text = describeOne(current)
      if (text && !parts.includes(text)) parts.push(text)
      current = innerError(current)
    } else {
      const text = String(current).trim()
      if (text && !parts.includes(text)) parts.push(text)
      break
    }
  }

  const joined = parts.length > 1 ? `${parts[0]}；原因：${parts.slice(1).join('；')}` : parts[0] || '未知错误'
  return redactRedisSecrets(joined).slice(0, 300)
}

// Thrown when Redis itself fails (can't connect, wrong password, database
// gone, command refused). Its message is safe to show to the user.
export class RedisFailureError extends Error {
  constructor(prefix: string, cause: unknown) {
    super(`${prefix}：${describeRedisError(cause)}`)
    this.name = 'RedisFailureError'
  }
}

// Wrap any error from a Redis call, keeping one that is already wrapped.
export function toRedisFailure(prefix: string, error: unknown): Error {
  if (error instanceof RedisFailureError) return error
  return new RedisFailureError(prefix, error)
}
