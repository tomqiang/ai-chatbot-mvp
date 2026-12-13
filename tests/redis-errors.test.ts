import test from 'node:test'
import assert from 'node:assert/strict'
import {
  describeRedisError,
  redactRedisSecrets,
  RedisFailureError,
  toRedisFailure,
  redisReconnectStrategy,
} from '../shared/lib/redisErrors'

test('a wrapped connection error shows the root cause', () => {
  // Shape of the redis client's ReconnectStrategyError
  const socketError = Object.assign(new Error('getaddrinfo ENOTFOUND redis-123.example.com'), { code: 'ENOTFOUND' })
  const wrapped = Object.assign(new Error('重试 2 次仍失败'), { originalError: new Error('重试 2 次仍失败'), socketError })
  assert.equal(describeRedisError(wrapped), '重试 2 次仍失败；原因：getaddrinfo ENOTFOUND redis-123.example.com')
})

test('an AggregateError with an empty message still names the code', () => {
  const inner = Object.assign(new Error('connect ECONNREFUSED 10.0.0.1:6379'), { code: 'ECONNREFUSED' })
  const agg = Object.assign(new AggregateError([inner], ''), { code: 'ECONNREFUSED' })
  assert.equal(describeRedisError(agg), 'ECONNREFUSED；原因：connect ECONNREFUSED 10.0.0.1:6379')
})

test('connection strings and passwords never reach the message', () => {
  const err = new Error('Invalid URL redis://default:s3cret@host.example.com:12345 password=hunter2')
  const text = describeRedisError(err)
  assert.doesNotMatch(text, /s3cret|hunter2/)
  assert.match(redactRedisSecrets('see rediss://u:p@h:1/0'), /redis:\/\/\*\*\*/)
})

test('wrapping keeps an already wrapped error and adds a prefix otherwise', () => {
  const first = toRedisFailure('无法连接 Redis', new Error('WRONGPASS invalid username-password pair'))
  assert.ok(first instanceof RedisFailureError)
  assert.equal(first.message, '无法连接 Redis：WRONGPASS invalid username-password pair')
  assert.equal(toRedisFailure('Redis 出错', first), first)
})

test('the reconnect strategy gives up after a couple of retries', () => {
  assert.equal(typeof redisReconnectStrategy(0), 'number')
  assert.equal(typeof redisReconnectStrategy(1), 'number')
  assert.ok(redisReconnectStrategy(2) instanceof Error)
})
