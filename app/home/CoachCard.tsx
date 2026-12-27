import { cookies } from 'next/headers'
import { HomeCard } from '@/features/sports/components/HomeCard'
import { heroOf } from '@/features/sports/lib/hero'
import { contextOf, loadAll, loadWeather, overview } from '@/features/sports/lib/load'

/** 在教练设置里关掉的，连数据都不读。 */
export const coachHidden = () => cookies().get('coach-home')?.value === 'off'

// 自己慢慢读，不挡着图标出来。天气最多等 2.5 秒，没等到就先不说天气。
export async function CoachCard({ user }: { user: string }) {
  try {
    const all = await loadAll(user)
    if (!all.data.profile.homeCard) return null
    // 一条记录都没有的账号（只来玩游戏的）不占地方
    if (all.activities.length === 0 && all.plans.length === 0) return null
    const o = overview(all, await loadWeather(all, contextOf(all).course, 2500))
    const { kind, title, sub, note } = heroOf(o)
    return <HomeCard kind={kind} title={title} sub={sub} note={note} today={o.today.date} week={o.week} progress={o.progress} />
  } catch (error) {
    console.error('Home coach card failed:', error)
    return null
  }
}
