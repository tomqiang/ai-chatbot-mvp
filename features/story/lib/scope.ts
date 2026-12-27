import { getWorkoutUser, ownerKey } from '@/features/workout/lib/auth'

// Never infer ownership of the pre-account library from the first visitor,
// an invitation list position, a browser value or a story ID.
export async function storyScope() {
  const user = await getWorkoutUser()
  if (!user) throw new Error('请先登录。')
  return storyKeys(ownerKey(user))
}

export function storyKeys(owner: string) {
  if (!/^[a-f0-9]{32}$/.test(owner)) throw new Error('账号信息不完整。')
  const prefix = `library:${owner}:`
  return {
    prefix,
    active: prefix + 'active',
    recent: prefix + 'recent',
    index: prefix + 'index',
    meta: (story: string) => prefix + 'meta:' + story,
    state: (story: string) => prefix + 'state:' + story,
    days: (story: string) => prefix + 'days:' + story,
    entry: (story: string, day: number) => prefix + 'entry:' + story + ':' + day,
    logIndex: prefix + 'logs',
    log: (id: string) => prefix + 'log:' + id,
    createLock: prefix + 'lock:create',
    writeLock: (story: string) => prefix + 'lock:write:' + story,
    clearLock: `lock:clear-library:${owner}`,
  }
}
