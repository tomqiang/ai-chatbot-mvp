import test from 'node:test'
import assert from 'node:assert/strict'
import { isAllowedToken, needsSiteSession, safeCallbackPath, siteLoginRequired } from '../features/website-lab/auth/access'
import { APPS } from '../shared/apps'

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

test('the launcher, every listed app and future routes require the same session', () => {
  const pages = ['/', '/changelog', '/create', '/story/1', '/apps/new', '/apps/workout/history', '/games/ashlight/index.html',
    '/audio/japanese/example.mp3', '/workout-offline.html', '/api/workout/settings', '/api/new', '/api/cron/other', '/api/authors']
  for (const path of [...APPS.map((app) => app.href), ...pages]) assert.equal(needsSiteSession(path), true, path)
})

test('sign-in, app install resources and the independently authenticated nightly task remain reachable', () => {
  for (const path of ['/login', '/access-denied', '/api/auth/callback/google', '/api/auth/session', '/api/auth/signout',
    '/api/cron/adventure', '/api/cron/backup', '/manifest.webmanifest', '/workout-sw.js', '/icon-192.png', '/japanese-icon-apple.png']) {
    assert.equal(needsSiteSession(path), false, path)
  }
})

test('only a verified, invited token opens the site', () => {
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
  withEnv({ ...unconfigured, NODE_ENV: 'production' }, () => assert.equal(siteLoginRequired(), true))
  withEnv({ ...unconfigured, NODE_ENV: 'development' }, () => assert.equal(siteLoginRequired(), false))
  withEnv({ ...configured, NODE_ENV: 'development' }, () => assert.equal(siteLoginRequired(), true))
})

test('return path after sign-in stays on this site', () => {
  assert.equal(safeCallbackPath('/apps/story/s_1?x=1'), '/apps/story/s_1?x=1')
  for (const bad of ['https://evil.example', '//evil.example', '/\\evil.example', '/login?callbackUrl=/', '/access-denied', '/api/auth/signin', '/apps/../login', undefined, 42]) {
    assert.equal(safeCallbackPath(bad), '/')
  }
})
