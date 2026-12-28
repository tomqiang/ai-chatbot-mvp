import { WatchError } from 'redis'
import { ownerKey } from '@/features/workout/lib/auth'
import { redis } from '@/features/workout/lib/storage'
import { DEFAULT_PREFS, parsePrefs, type HomePrefs } from './homePrefs'

// Redis：home:{账号} 一个键，没动过首页的账号没有这个键。
const key = (user: string) => 'home:' + ownerKey(user)

export async function getHome(user: string): Promise<HomePrefs> {
  return decode(await (await redis()).get(key(user)))
}

function decode(raw: string | null): HomePrefs {
  try {
    return parsePrefs(raw && JSON.parse(raw))
  } catch {
    return DEFAULT_PREFS
  }
}

/** null 就是恢复默认。只合并改动的字段，并发写入时重新读取再合并。 */
export async function saveHome(user: string, changes: Partial<HomePrefs> | null): Promise<HomePrefs> {
  const db = await redis()
  const id = key(user)
  if (changes === null) {
    await db.del(id)
    return DEFAULT_PREFS
  }
  for (let attempt = 0; ; attempt++) {
    try {
      return await db.executeIsolated(async (client) => {
        await client.watch(id)
        try {
          const prefs = { ...decode(await client.get(id)), ...changes }
          await client.multi().set(id, JSON.stringify(prefs)).exec()
          return prefs
        } finally {
          await client.unwatch().catch(() => {})
        }
      })
    } catch (error) {
      if (!(error instanceof WatchError) || attempt >= 4) throw error
    }
  }
}
