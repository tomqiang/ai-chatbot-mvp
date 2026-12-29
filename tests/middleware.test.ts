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
