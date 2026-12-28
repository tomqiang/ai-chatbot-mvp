import { APPS, type AppId, type AppInfo } from '@/shared/apps'

// The apps opened last on this device, newest first. Kept in a cookie so the
// server can draw the right row at once, without the icons jumping after load.
// The value starts with a short account tag: two people can share an iPad.
export const RECENT_COOKIE = 'recent-apps'
export const RECENT_SHOWN = 6
const MAX_AGE = 60 * 60 * 24 * 365

const tag = (owner: string) => owner.slice(0, 12)

export function parseRecent(value: string | undefined, owner: string): AppId[] {
  const [who, ...ids] = (value ?? '').split('.')
  if (!owner || who !== tag(owner)) return []
  const known = ids.filter((id): id is AppId => APPS.some((app) => app.id === id))
  return [...new Set(known)].slice(0, RECENT_SHOWN)
}

export function addRecent(value: string | undefined, owner: string, id: AppId): string {
  const rest = parseRecent(value, owner).filter((item) => item !== id)
  return [tag(owner), id, ...rest].slice(0, RECENT_SHOWN + 1).join('.')
}

export function clearRecent() {
  document.cookie = `${RECENT_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`
}

export function appAtPath(pathname: string): AppInfo | undefined {
  return APPS.find((app) => pathname === app.href || pathname.startsWith(app.href + '/'))
}

export function readRecentCookie(): string | undefined {
  return document.cookie.split('; ').find((item) => item.startsWith(RECENT_COOKIE + '='))?.slice(RECENT_COOKIE.length + 1)
}

export function rememberApp(id: AppId) {
  const owner = document.documentElement.dataset.account
  if (!owner) return
  const value = addRecent(readRecentCookie(), owner, id)
  const secure = location.protocol === 'https:' ? '; Secure' : ''
  document.cookie = `${RECENT_COOKIE}=${value}; Path=/; Max-Age=${MAX_AGE}; SameSite=Lax${secure}`
}
