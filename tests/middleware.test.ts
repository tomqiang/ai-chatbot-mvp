import test from 'node:test'
import assert from 'node:assert/strict'
import { NextRequest } from 'next/server'
import { encode } from 'next-auth/jwt'

Object.assign(process.env, {
  GOOGLE_CLIENT_ID: 'x', GOOGLE_CLIENT_SECRET: 'x', NEXTAUTH_SECRET: 'secret',
  NEXTAUTH_URL: 'https://site.test', WEBSITE_LAB_ALLOWED_EMAILS: 'person@example.com',
})

const ORIGIN = 'https://site.test'
async function run(path: string, headers: Record<string, string> = {}, method = 'GET') {
  const { middleware } = await import('../middleware')
  const res = await middleware(new NextRequest(ORIGIN + path, { method, headers }))
  return { status: res.status, passed: res.headers.get('x-middleware-next') === '1', location: res.headers.get('location') }
}
const signedIn = async () => ({
  cookie: '__Secure-next-auth.session-token=' + await encode({ secret: 'secret', token: { email: 'person@example.com', websiteLabVerified: true } }),
})

test('Google can send a signed-out visitor back to the sign-in callback', async () => {
  // Real browsers mark this navigation cross-site; blocking it locks everyone out.
  const res = await run('/api/auth/callback/google?code=1&state=2', { 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document' })
  assert.equal(res.passed, true)
})

test('other sites still cannot call the rest of the API, even with a session', async () => {
  const session = await signedIn()
  assert.equal((await run('/api/workout/entries', { ...session, 'sec-fetch-site': 'cross-site' })).status, 403)
  assert.equal((await run('/api/workout/entries', { ...session, origin: 'https://evil.test' }, 'POST')).status, 403)
  assert.equal((await run('/api/authors', { ...session, 'sec-fetch-site': 'cross-site' })).status, 403)
})

test('only the Google callback is let through cross-site, not the rest of /api/auth/', async () => {
  const session = await signedIn()
  // Cross-site sign-out / sign-in / session reads stay blocked.
  assert.equal((await run('/api/auth/signout', { ...session, 'sec-fetch-site': 'cross-site', origin: 'https://evil.test' }, 'POST')).status, 403)
  assert.equal((await run('/api/auth/signin/google', { ...session, origin: 'https://evil.test' }, 'POST')).status, 403)
  assert.equal((await run('/api/auth/session', { ...session, 'sec-fetch-site': 'cross-site' })).status, 403)
  // And the callback itself is a GET navigation, not a cross-site POST.
  assert.equal((await run('/api/auth/callback/google', { 'sec-fetch-site': 'cross-site', origin: 'https://evil.test' }, 'POST')).status, 403)
  assert.equal((await run('/api/auth/callback/other', { 'sec-fetch-site': 'cross-site' })).status, 403)
  // Same-origin auth calls still work.
  assert.equal((await run('/api/auth/session', { ...session, 'sec-fetch-site': 'same-origin' })).passed, true)
  assert.equal((await run('/api/auth/signout', { ...session, 'sec-fetch-site': 'same-origin', origin: ORIGIN }, 'POST')).passed, true)
})

test('the site itself, a link from another app and the nightly task get through', async () => {
  const session = await signedIn()
  assert.equal((await run('/api/workout/entries', { ...session, 'sec-fetch-site': 'same-origin', origin: ORIGIN }, 'POST')).passed, true)
  assert.equal((await run('/apps/workout', { ...session, 'sec-fetch-site': 'cross-site' })).passed, true)
  assert.equal((await run('/api/cron/adventure')).passed, true)
  assert.equal((await run('/api/cron/backup')).passed, true)
  assert.equal((await run('/api/workout/entries')).status, 401)
  assert.equal(new URL((await run('/apps/workout')).location!).pathname, '/login')
})

test('iPhone sports cookie is scoped to sports pages, resources and API calls', async () => {
  const { sportsCookie, sportsTicket } = await import('../features/watch/web')
  const value = await sportsTicket('a'.repeat(64))
  const auth = { cookie: sportsCookie + '=' + value }
  for (const path of ['/apps/golf', '/apps/climb', '/apps/workout/coach/plan', '/apps/ski', '/apps/swing',
    '/golf/app.mjs', '/swing/app.mjs', '/api/account/owner', '/api/sports/overview', '/api/workout/entries']) {
    assert.ok((await run(path, auth)).passed, path)
  }
  for (const path of ['/', '/watch/connect', '/apps/workouts', '/apps/cottage', '/api/admin',
    '/api/watch/authorize', '/api/stories', '/api/sports-other', '/api/workout/%2fadmin']) {
    assert.equal((await run(path, auth)).passed, false, path)
  }
  assert.equal((await run('/api/golf/log', auth, 'POST')).passed, true)
  assert.equal((await run('/api/golf/log', { ...auth, origin: 'https://other.test' }, 'POST')).status, 403)
  assert.equal((await run('/apps/golf', auth, 'POST')).passed, false)
  assert.equal((await run('/api/workout', { ...auth, 'next-action': 'other' }, 'POST')).passed, false)
  assert.equal((await run('/api/stories', { ...auth, 'x-bubu-sports': '1' })).status, 403)
  assert.equal((await run('/apps/golf', { cookie: auth.cookie + 'bad' })).passed, false)
  assert.equal((await run('/apps/golf', { cookie: '__Secure-next-auth.session-token=' + value })).passed, false)
})

test('embedded WatchReports can fetch each sport without a sign-in loop or granting deletion', async () => {
  const { sportsCookie, sportsTicket } = await import('../features/watch/web')
  const scoped = { cookie: sportsCookie + '=' + await sportsTicket('b'.repeat(64)) }
  const path = '/api/watch/details'
  for (const sport of ['golf', 'climb', 'strength', 'ski']) {
    assert.equal((await run(path + '?sport=' + sport, scoped)).passed, true)
  }
  assert.equal((await run(path, scoped, 'HEAD')).passed, true)
  assert.equal((await run(path)).status, 401)
  assert.equal((await run(path, scoped, 'DELETE')).status, 401)
  assert.equal((await run(path, scoped, 'POST')).status, 401)
  assert.equal((await run(path + '/other', scoped)).status, 401)
  assert.equal((await run(path, { ...scoped, 'sec-fetch-site': 'cross-site' })).status, 403)
  assert.equal((await run(path, await signedIn(), 'DELETE')).passed, true)
})
