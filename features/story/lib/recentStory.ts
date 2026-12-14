import { isStorySignedIn } from '@/features/website-lab/auth/server'
import { listStories, type StoryMeta } from './kvStorage'

const TIMEOUT_MS = 2500

// The most recently updated story, for the "continue" card on the home page.
// Only for a signed-in visitor (the story app needs sign-in). Never throws and
// never waits long: if the database is slow or down, the home page shows
// without the card.
export async function getRecentStory(): Promise<StoryMeta | null> {
  try {
    if (!(await isStorySignedIn())) return null
    const stories = await Promise.race([
      listStories(),
      new Promise<StoryMeta[]>((resolve) => setTimeout(() => resolve([]), TIMEOUT_MS)),
    ])
    if (stories.length === 0) return null
    const time = (story: StoryMeta) => {
      const value = Date.parse(story.updatedAt)
      return Number.isNaN(value) ? 0 : value
    }
    return [...stories].sort((a, b) => time(b) - time(a))[0] ?? null
  } catch (error) {
    console.error('Could not load the recent story for the home page:', error)
    return null
  }
}
