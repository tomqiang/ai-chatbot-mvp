import { encode, decode } from 'next-auth/jwt'
import { isAuthConfigured } from '@/features/website-lab/auth/access'

// Only a random handle, never an email or a NextAuth browser session.
// Edge checks the envelope and path. Data requests also need a live Redis grant.
export const sportsCookie = '__Host-bubu-sports'
const lifetime = 30 * 86400
export function sportsPath(path: string, method: string) {
  if (path.includes('\\') || /%2f|%5c|%2e/i.test(path) || path.includes('..')) return false
  if (/^\/api\/(workout|climb|golf|swing|ski|sports)(\/|$)/.test(path)) return true
  if (!['GET', 'HEAD'].includes(method)) return false
  // All four sports embed WatchReports. Its accountFetch redirects to login on 401.
  // The in-app viewer can read its own reports, never delete or authorize devices.
  if (path === '/api/watch/details') return true
  return path === '/api/account/owner' || /^\/(apps\/(workout|climb|golf|swing|ski)|golf|swing|fonts|workout-splash)(\/|$)/.test(path)
}
export async function sportsTicket(handle: string) {
  return encode({ secret: process.env.NEXTAUTH_SECRET!, salt: sportsCookie, token: { handle }, maxAge: lifetime })
}
export async function sportsHandle(cookie?: string) {
  if (!cookie || !isAuthConfigured()) return null
  try {
    const token = await decode({ secret: process.env.NEXTAUTH_SECRET!, salt: sportsCookie, token: cookie })
    const id = token?.handle
    return typeof id === 'string' && /^[a-f0-9]{64}$/.test(id) ? id : null
  } catch { return null }
}
