export function isAllowedEmail(email: unknown, allowlist = process.env.WEBSITE_LAB_ALLOWED_EMAILS): boolean {
  if (typeof email !== 'string' || !email.trim()) return false
  return (allowlist ?? '').split(',').map(value => value.trim().toLowerCase()).filter(Boolean).includes(email.trim().toLowerCase())
}

export function isAllowedGoogleProfile(provider: unknown, profile: unknown): boolean {
  if (provider !== 'google' || !profile || typeof profile !== 'object') return false
  const identity = profile as { email?: unknown; email_verified?: unknown }
  return identity.email_verified === true && isAllowedEmail(identity.email)
}

export function isAuthConfigured(): boolean {
  return ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'NEXTAUTH_SECRET', 'NEXTAUTH_URL', 'WEBSITE_LAB_ALLOWED_EMAILS']
    .every(key => Boolean(process.env[key]?.trim()))
}

// One check for "this browser is signed in with an invited Google account",
// shared by the session callback, site middleware,
// and server actions. Reads only the JWT fields that next-auth puts there.
export function isAllowedToken(token: unknown): boolean {
  if (!isAuthConfigured() || !token || typeof token !== 'object') return false
  const t = token as { websiteLabVerified?: unknown; email?: unknown }
  return t.websiteLabVerified === true && isAllowedEmail(t.email)
}

// Local development without Google keys keeps local previews usable;
// everywhere else a missing setup means locked.
export function siteLoginRequired(): boolean {
  return isAuthConfigured() || process.env.NODE_ENV !== 'development'
}

// The OAuth endpoints handle their own protocol. The scheduled job requires
// its own CRON_SECRET and must remain callable without a browser session.
const exceptions = new Set([
  '/login', '/access-denied', '/api/auth', '/api/cron/adventure', '/api/cron/backup',
  '/favicon.ico', '/manifest.webmanifest', '/workout.webmanifest', '/japanese.webmanifest',
  '/workout-sw.js', '/sw.js', '/offline.html',
])

export function needsSiteSession(pathname: string): boolean {
  if (exceptions.has(pathname) || pathname.startsWith('/api/auth/')) return false
  return !/^\/(?:(?:workout|japanese)-)?icon-(?:192|512|apple)\.png$/.test(pathname)
}

// Direct sign-ins land in the launcher. Preserve an app deep link without
// sending the user back through login or into an API after authentication.
export function safeCallbackPath(value: unknown): string {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return '/'
  const base = 'https://site.invalid'
  if (Array.from(value).some((char) => char.charCodeAt(0) < 32)) return '/'
  const url = new URL(value, base)
  const path = url.pathname.replace(/\/+$/, '')
  if (url.origin !== base || url.pathname.startsWith('//') || !needsSiteSession(path)) return '/'
  if (path.startsWith('/api/') || path.startsWith('/_next/')) return '/'
  return url.pathname + url.search + url.hash
}
