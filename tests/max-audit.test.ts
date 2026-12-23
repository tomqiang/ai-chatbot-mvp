import test from 'node:test'
import assert from 'node:assert/strict'
import { userFacingError, zodUserMessage } from '../shared/lib/userError'
import { safeJsonField } from '../shared/lib/safeJson'
import { parseOthersCache, totalBytes } from '../features/blender/lib/library'
import { parseAssets } from '../features/blender/lib/schema'
import { formatLastUsed } from '../features/overview/lib'

test('内部错误翻成人话，自己的中文提示保留', () => {
  assert.equal(userFacingError(new Error('保存冲突，请重试。')), '保存冲突，请重试。')
  assert.equal(userFacingError(new Error('AI 没有写出分析')), 'AI 没有写出分析')
  assert.match(userFacingError(new Error('getaddrinfo ENOTFOUND redis-123.example.com')), /数据库暂时连不上/)
  assert.match(userFacingError(new Error('无法连接 Redis：重试 2 次仍失败；原因：WRONGPASS')), /数据库暂时连不上/)
  assert.match(userFacingError(new Error('Vercel Blob: token expired')), /服务器暂时出了点问题/)
  assert.match(userFacingError(new Error('429 rate limit exceeded for model gpt-5')), /服务器暂时出了点问题/)
  assert.match(userFacingError(new Error('REDIS_URL 没有设置。')), /数据库暂时连不上/)
  assert.match(userFacingError(null), /服务器暂时出了点问题/)
})

test('Zod 英文默认消息不给用户看，中文提示保留', () => {
  assert.equal(zodUserMessage([{ message: 'String must contain at most 80 character(s)' }]), '数据格式不对，请检查后重试。')
  assert.equal(zodUserMessage([{ message: '至少点 3 个手点' }]), '至少点 3 个手点')
})

test('坏掉的 JSON 附带字段跳过，不拖垮整页', () => {
  assert.deepEqual(safeJsonField('[1,2]'), [1, 2])
  assert.equal(safeJsonField('{坏'), undefined)
  assert.equal(safeJsonField(undefined), undefined)
})

test('素材库坏一条跳过，配额求和不被 NaN 毒化', () => {
  const good = JSON.stringify({ id: 'abcd1234', name: '木头', type: 'texture', files: [], createdAt: '2026-12-22T00:00:00Z' })
  assert.equal(parseAssets([good, '{坏', '{"id":1}']).length, 1)
  assert.equal(totalBytes(['100', 'abc', '-5', '50']), 150)
  assert.equal(totalBytes([]), 0)
})

test('用量缓存坏了当没有', () => {
  assert.deepEqual(parseOthersCache('{"bytes":10,"recent":2,"at":123}'), { bytes: 10, recent: 2, at: 123 })
  assert.equal(parseOthersCache('{坏'), null)
  assert.equal(parseOthersCache('{"bytes":"10","recent":2,"at":123}'), null)
  assert.equal(parseOthersCache(null), null)
})

test('最后使用：夏令时切换日凌晨也算对昨天', () => {
  // 2026-03-08 洛杉矶跳时（2:00→3:00）。3 月 9 日 00:30 PDT = 07:30 UTC，
  // 前一天 23:30 PST = 3 月 9 日 07:30 UTC 前 24 小时是 3 月 7 日 23:30，
  // 用毫秒减一天会把「昨天」算错。
  const now = Date.parse('2026-03-09T07:30:00Z')
  const yesterdayEvening = Date.parse('2026-03-09T03:30:00Z') // 3 月 8 日 20:30 PDT
  assert.match(formatLastUsed(yesterdayEvening, now), /^昨天 /)
  const twoDaysAgo = Date.parse('2026-03-07T20:00:00Z') // 3 月 7 日 12:00 PST
  assert.equal(formatLastUsed(twoDaysAgo, now), '2 天前')
  // 跨月
  const jan1 = Date.parse('2027-01-01T20:00:00Z') // 1 月 1 日 12:00 PST
  const dec31 = Date.parse('2026-12-31T20:00:00Z')
  assert.match(formatLastUsed(dec31, jan1), /^昨天 /)
})
