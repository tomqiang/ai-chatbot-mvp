import test from 'node:test'
import assert from 'node:assert/strict'
import { isAllowedToken, safeCallbackPath, storyLoginRequired } from '../features/website-lab/auth/access'

const KEYS = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'NEXTAUTH_SECRET', 'NEXTAUTH_URL', 'WEBSITE_LAB_ALLOWED_EMAILS'] as const

function withEnv(values: Record<string, string | undefined>, fn: () => void) {
  const saved = Object.fromEntries(Object.keys(values).map(k => [k, process.env[k]]))
  for (const [k, v] of Object.entries(values)) {
    if (v === undefined) delete process.env[k]
    else process.env[k] = v
  }
  try { fn() } finally {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k]
      else process.env[k] = v
    }
  }
}

const configured = Object.fromEntries(KEYS.map(k => [k, k === 'WEBSITE_LAB_ALLOWED_EMAILS' ? 'person@example.com' : 'x']))
const unconfigured = Object.fromEntries(KEYS.map(k => [k, undefined]))

test('only a verified, invited token opens the story app', () => {
  withEnv(configured, () => {
    assert.equal(isAllowedToken({ email: 'person@example.com', websiteLabVerified: true }), true)
    assert.equal(isAllowedToken({ email: 'person@example.com' }), false)
    assert.equal(isAllowedToken({ email: 'guest@example.com', websiteLabVerified: true }), false)
    assert.equal(isAllowedToken(null), false)
  })
  withEnv(unconfigured, () => {
    assert.equal(isAllowedToken({ email: 'person@example.com', websiteLabVerified: true }), false)
  })
})

test('login is required unless local dev has no Google setup', () => {
  withEnv({ ...unconfigured, NODE_ENV: 'production' }, () => assert.equal(storyLoginRequired(), true))
  withEnv({ ...unconfigured, NODE_ENV: 'development' }, () => assert.equal(storyLoginRequired(), false))
  withEnv({ ...configured, NODE_ENV: 'development' }, () => assert.equal(storyLoginRequired(), true))
})

test('return path after sign-in stays on this site', () => {
  assert.equal(safeCallbackPath('/apps/story/s_1?x=1'), '/apps/story/s_1?x=1')
  for (const bad of ['https://evil.example', '//evil.example', '/\\evil.example', undefined, 42]) {
    assert.equal(safeCallbackPath(bad), '/apps/website-lab')
  }
})
