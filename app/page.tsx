import { cookies } from 'next/headers'
import { getServerSession } from 'next-auth'
import { Suspense } from 'react'
import { storyLine } from '@/features/story/lib/recentKey'
import { getRecentStory } from '@/features/story/lib/recentStory'
import { HomeCardPlace } from '@/features/sports/components/HomeCard'
import { getWorkoutUser, ownerKey } from '@/features/workout/lib/auth'
import { isAuthConfigured } from '@/features/website-lab/auth/access'
import { authOptions } from '@/features/website-lab/auth/options'
import { DEFAULT_PREFS, clockAt, firstName, type HomePrefs } from '@/shared/lib/homePrefs'
import { getHome } from '@/shared/lib/homeStore'
import { parseRecent, RECENT_COOKIE } from '@/shared/lib/recentApps'
import { CoachCard, coachHidden } from './home/CoachCard'
import { Home } from './home/Home'
import type { Resume } from './home/resume'

// Reads the signed-in session, so render per request.
export const dynamic = 'force-dynamic'

const WAIT_MS = 2500

// 读不出来就先用默认的样子，但这一次不让改：不然默认的会盖掉存好的。
async function prefsOf(user: string | null): Promise<{ prefs: HomePrefs; known: boolean }> {
  if (!user) return { prefs: DEFAULT_PREFS, known: false }
  try {
    const prefs = await Promise.race([getHome(user), new Promise<null>((resolve) => setTimeout(() => resolve(null), WAIT_MS))])
    if (prefs) return { prefs, known: true }
  } catch (error) {
    console.error('Home preferences failed:', error)
  }
  return { prefs: DEFAULT_PREFS, known: false }
}

async function storyItem(): Promise<Resume | null> {
  const s = await getRecentStory()
  if (!s || s.day <= 0) return null
  return { id: 'story', app: 'story', text: storyLine(s), href: `/apps/story/${encodeURIComponent(s.storyId)}`, go: '接着写', mark: `${s.storyId}-${s.day}` }
}

export default async function LauncherPage() {
  const user = await getWorkoutUser()
  const [{ prefs, known }, story, session] = await Promise.all([prefsOf(user), storyItem(), isAuthConfigured() ? getServerSession(authOptions) : null])
  const recent = parseRecent(cookies().get(RECENT_COOKIE)?.value, user ? ownerKey(user) : '')
  // 最近用过运动 app 的，先给那一块留好位置，免得图标跳一下
  const sporty = recent.some((id) => ['workout', 'golf', 'ski', 'swing', 'climb'].includes(id))
  const showToday = !!user && !coachHidden() && !prefs.hidden.includes('today')

  return (
    <Home
      prefs={prefs}
      canEdit={known}
      clock={clockAt(new Date(), 'America/Los_Angeles')}
      name={firstName(session?.user?.name)}
      email={isAuthConfigured() ? user : null}
      story={story}
      recent={recent}
      rows={Math.min(3, Number(cookies().get('home-rows')?.value) || 0)}
      today={
        showToday && user ? (
          <Suspense fallback={sporty ? <HomeCardPlace /> : null}>
            <CoachCard user={user} />
          </Suspense>
        ) : null
      }
    />
  )
}
