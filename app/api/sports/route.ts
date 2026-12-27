import { getRounds } from '@/features/golf/lib/storage'
import { getSettings } from '@/features/workout/lib/storage'
import { COURSES } from '@/public/golf/courses.mjs'
import { withSports } from '@/features/sports/lib/api'
import { contextOf, loadAll, loadWeather, overview, usualCourse } from '@/features/sports/lib/load'
import { measure } from '@/features/sports/lib/goals'
import { finishPractice } from '@/features/sports/lib/finish'
import { Change } from '@/features/sports/lib/schema'
import { change, getData } from '@/features/sports/lib/storage'

export const dynamic = 'force-dynamic'

// 设置页要的：现在的档案，和能直接选的东西（从别的 app 已有的数据来，不用重新填）。
export async function GET() {
  return withSports(async (user) => {
    const [{ profile }, rounds, settings] = await Promise.all([getData(user), getRounds(user).catch(() => []), getSettings(user).catch(() => null)])
    return {
      profile,
      usual: usualCourse({ ...profile, golf: { ...profile.golf, courses: [] } }, rounds)?.id ?? null,
      courses: COURSES.map(({ id, name, city }) => ({ id, name, city })),
      exercises: settings?.exercises.map((e) => e.name) ?? [],
    }
  })
}

// 改档案、记身体状态、加计划、改计划、说不合适、关联挥杆。做完把新的一份带回去，页面不用再读一次。
export async function POST(request: Request) {
  return withSports(async (user) => {
    const op = Change.parse(await request.json().catch(() => null))
    // 目标的起点由服务器量，不听页面的
    const baseline = op.action === 'goal' && op.goal.metric !== 'own' ? measure(op.goal.metric, await loadAll(user), { skill: op.goal.skill }).value : null
    const data = op.action === 'finish' ? await finishPractice(user, op) : await change(user, op, baseline)
    const all = await loadAll(user, new Date(), data)
    return overview(all, await loadWeather(all, contextOf(all).course, 3000))
  })
}
