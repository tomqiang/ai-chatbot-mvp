import { WatchError } from 'redis'
import { ownerKey } from '@/features/workout/lib/auth'
import { redis } from '@/features/workout/lib/storage'
import { mergeHome, parsePrefs, type HomePrefs, type Times } from './homePrefs'

// Redis：home:{账号} 一个键，没动过首页的账号没有这个键。
const key = (user: string) => 'home:' + ownerKey(user)

export async function getHome(user: string): Promise<HomePrefs> {
  return parsePrefs(decode(await (await redis()).get(key(user))))
}

function decode(raw: string | null): unknown {
  try {
    return raw && JSON.parse(raw)
  } catch {
    return null
  }
}

/** 只合并改动的项，每一项留改得晚的。并发写入时重新读取再合并。返回合并后的样子。 */
export async function saveHome(user: string, changes: Partial<HomePrefs>, at: Times): Promise<HomePrefs> {
  const db = await redis()
  const id = key(user)
  for (let attempt = 0; ; attempt++) {
    try {
      return await db.executeIsolated(async (client) => {
        await client.watch(id)
        try {
          const next = mergeHome(decode(await client.get(id)), changes, at)
          await client.multi().set(id, JSON.stringify(next)).exec()
          return parsePrefs(next)
        } finally {
          await client.unwatch().catch(() => {})
        }
      })
    } catch (error) {
      if (!(error instanceof WatchError) || attempt >= 4) throw error
    }
  }
}
