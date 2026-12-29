import { APPS, appGroupName } from '@/shared/apps'
import { readUsage } from '@/shared/lib/aiUsage'
import { getWorkoutUser } from '@/features/workout/lib/auth'
import { latestChangeFor } from '@/app/changelog/entries'
import { backupNotice } from '@/features/backup/run'
import { OverviewApp } from '@/features/overview/OverviewApp'
import type { OverviewRow } from '@/features/overview/lib'

// 读当前账号的用量，每次请求现算。
export const dynamic = 'force-dynamic'

export default async function OverviewPage() {
  const user = await getWorkoutUser()
  const others = APPS.filter((app) => app.id !== 'overview')

  let usage: Awaited<ReturnType<typeof readUsage>> | null = null
  let usageError = false
  if (user) {
    try {
      usage = await readUsage(user, others.map((app) => app.id))
    } catch (error) {
      console.error('总览读用量失败:', error)
      usageError = true
    }
  } else {
    usageError = true
  }

  const rows: OverviewRow[] = others.map((app) => {
    const latest = latestChangeFor(app.id)
    return {
      id: app.id,
      name: app.name,
      shortName: app.shortName,
      href: app.href,
      gradient: app.gradient,
      group: appGroupName(app.id),
      needsKeyboard: Boolean(app.needsKeyboard),
      usage: usage?.[app.id] ?? null,
      latestUpdate: latest ? { date: latest.date, title: latest.title } : null,
    }
  })

  const backup = user ? await backupNotice() : null

  return <OverviewApp backup={backup} rows={rows} usageError={usageError} now={Date.now()} />
}
