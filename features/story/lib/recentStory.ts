import { isSiteSignedIn } from '@/features/website-lab/auth/server'
import { getRedisClient, listStories } from './kvStorage'
import { newestStory, parseRecentStory, type RecentStory } from './recentKey'
import { storyScope } from './scope'

const TIMEOUT_MS = 2500

async function read(): Promise<RecentStory | null> {
  const keys = await storyScope()
  const client = await getRedisClient()
  const saved = parseRecentStory(await client.get(keys.recent))
  if (saved) return { ...saved, name: (await client.hGet(keys.meta(saved.storyId), 'title')) || undefined }
  // 这个键出现之前写的故事：翻一遍，记下来，下次就只读一个键
  const found = newestStory(await listStories())
  if (found) await client.set(keys.recent, JSON.stringify(found), { NX: true })
  return found
}

// The most recently updated story, for the "continue" card on the home page.
// Only for a signed-in visitor (the story app needs sign-in). Never throws and
// never waits long: if the database is slow or down, the home page shows
// without the card.
export async function getRecentStory(): Promise<RecentStory | null> {
  try {
    if (!(await isSiteSignedIn())) return null
    return await Promise.race([read(), new Promise<null>((resolve) => setTimeout(() => resolve(null), TIMEOUT_MS))])
  } catch (error) {
    console.error('Could not load the recent story for the home page:', error)
    return null
  }
}
