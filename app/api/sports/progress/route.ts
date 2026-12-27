import { seasonStats, THIS_SEASON } from '@/features/ski/lib/season'
import { skillName, STATE_NAME, skillsFor } from '@/features/ski/lib/skills'
import { goalProgress } from '@/features/workout/lib/goals'
import { getGoals } from '@/features/workout/lib/storage'
import { withSports } from '@/features/sports/lib/api'
import { addDays, weekStart } from '@/features/sports/lib/dates'
import { goalViews } from '@/features/sports/lib/goals'
import { loadAll } from '@/features/sports/lib/load'

export const dynamic = 'force-dynamic'

// 进步页：目标、滑雪、健身、身体状态。高尔夫那块在 /api/sports/golf。
export async function GET() {
  return withSports(async (user) => {
    const [all, strength] = await Promise.all([loadAll(user), getGoals(user).catch(() => [])])
    const { today, ski, activities, data } = all
    const s = seasonStats(ski, THIS_SEASON)
    const start = weekStart(today)
    return {
      today,
      goals: goalViews(data.goals, all),
      // 健身记录里定过的力量目标照样算，不用重新定
      strength: strength.map((g) => goalProgress(g, all.entries, all.settings, today)).map(({ goal, title, detail, pct, done }) => ({ id: goal.id, title, detail, pct, done })),
      ski: {
        days: s.days,
        minutes: s.minutes,
        goal: data.profile.ski.goalDays,
        months: s.months,
        skills: Object.entries(ski.skills).filter(([, r]) => r.state !== 'none' || r.goal).map(([id, r]) => ({ id, name: skillName(id, ski.skills), state: STATE_NAME[r.state], goal: r.goal, days: ski.days.filter((d) => d.skills?.includes(id)).length })),
        list: skillsFor(ski.settings.board, ski.skills).map(({ id, name }) => ({ id, name })),
      },
      gym: {
        perWeek: data.profile.gym.perWeek,
        weeks: Array.from({ length: 8 }, (_, i) => addDays(start, -7 * (7 - i))).map((from) => {
          const list = activities.filter((a) => a.sport === 'gym' && a.date >= from && a.date <= addDays(from, 6))
          return { from, times: list.length, legs: list.filter((a) => a.legs).length }
        }),
      },
      body: data.checkins.filter((c) => c.date > addDays(today, -14)).map(({ date, legs, overall, sleep }) => ({ date, legs, overall, sleep })),
      missing: all.missing,
    }
  })
}
