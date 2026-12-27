import Link from 'next/link'
import { cookies } from 'next/headers'
import { Suspense } from 'react'
import { groupApps, type AppGroup } from '@/shared/apps'
import { parseRecent, RECENT_COOKIE } from '@/shared/lib/recentApps'
import { HomeCardPlace } from '@/features/sports/components/HomeCard'
import { getWorkoutUser, ownerKey } from '@/features/workout/lib/auth'
import { isAuthConfigured } from '@/features/website-lab/auth/access'
import { AccountMenu } from './home/AccountMenu'
import { AppIcon } from './home/AppIcon'
import { CoachCard, coachHidden } from './home/CoachCard'
import { ContinueStory } from './home/ContinueStory'
import { RecentApps } from './home/RecentApps'
import launcher from './launcher.module.css'
import styles from './home/home.module.css'

// Reads the signed-in session, so render per request.
export const dynamic = 'force-dynamic'

function Group({ group }: { group: AppGroup }) {
  return (
    <section className={styles.group} aria-label={group.name}>
      <h2 className={styles.groupName}>{group.name}</h2>
      <div className={styles.apps}>
        {group.apps.map((app) => <AppIcon key={app.id} app={app} />)}
      </div>
    </section>
  )
}

export default async function LauncherPage() {
  const user = await getWorkoutUser()
  const recent = parseRecent(cookies().get(RECENT_COOKIE)?.value, user ? ownerKey(user) : '')
  // 最近用过运动 app 的，先给那一块留好位置，免得图标跳一下
  const known = recent.some((id) => ['workout', 'golf', 'ski', 'swing', 'climb'].includes(id))
  const groups = groupApps()
  const last = groups.pop()

  return (
    <div className={launcher.page}>
      <div className={launcher.glow} aria-hidden="true" />
      <div className={launcher.grid} aria-hidden="true" />

      <div className={styles.wrap}>
        <header className={styles.header}>
          <h1 className={styles.title}>应用中心</h1>
          {isAuthConfigured() && user && <AccountMenu email={user} />}
        </header>

        <main>
          {user && !coachHidden() && (
            <Suspense fallback={known ? <HomeCardPlace /> : null}>
              <CoachCard user={user} />
            </Suspense>
          )}
          <RecentApps initial={recent} />
          <div className={styles.groups}>
            {groups.map((group) => <Group key={group.name} group={group} />)}
            <div className={styles.side}>
              {last && <Group group={last} />}
              <Suspense fallback={null}>
                <ContinueStory />
              </Suspense>
            </div>
          </div>
        </main>

        <footer className={`${launcher.footer} ${styles.footer}`}>
          <span>© bubuqishi.com</span>
          <Link href="/changelog" className={launcher.footerLink}>
            更新日志
          </Link>
        </footer>
      </div>
    </div>
  )
}
