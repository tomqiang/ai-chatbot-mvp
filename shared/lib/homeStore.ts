import { ownerKey } from '@/features/workout/lib/auth'
import { redis } from '@/features/workout/lib/storage'
import { DEFAULT_PREFS, parsePrefs, type HomePrefs } from './homePrefs'

// Redis：home:{账号} 一个键，没动过首页的账号没有这个键。
const key = (user: string) => 'home:' + ownerKey(user)

export async function getHome(user: string): Promise<HomePrefs> {
  const raw = await (await redis()).get(key(user))
  try {
    return parsePrefs(raw && JSON.parse(raw))
  } catch {
    return DEFAULT_PREFS
  }
}

/** null 就是恢复默认。 */
export async function saveHome(user: string, prefs: HomePrefs | null): Promise<void> {
  const db = await redis()
  if (prefs) await db.set(key(user), JSON.stringify(prefs))
  else await db.del(key(user))
}
