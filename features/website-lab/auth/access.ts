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
// shared by the session callback, the middleware that guards the story app,
// and server actions. Reads only the JWT fields that next-auth puts there.
export function isAllowedToken(token: unknown): boolean {
  if (!isAuthConfigured() || !token || typeof token !== 'object') return false
  const t = token as { websiteLabVerified?: unknown; email?: unknown }
  return t.websiteLabVerified === true && isAllowedEmail(t.email)
}

// Local development without Google keys keeps the story app usable;
// everywhere else a missing setup means locked.
export function storyLoginRequired(): boolean {
  return isAuthConfigured() || process.env.NODE_ENV !== 'development'
}

// Only same-site paths may be used as the place to return to after sign-in.
export function safeCallbackPath(value: unknown, fallback = '/apps/website-lab'): string {
  if (typeof value !== 'string') return fallback
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return fallback
  return value
}
