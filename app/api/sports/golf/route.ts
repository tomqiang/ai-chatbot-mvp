import { withSports } from '@/features/sports/lib/api'
import { golfDesk } from '@/features/sports/lib/golfDesk'
import { loadAll } from '@/features/sports/lib/load'

export const dynamic = 'force-dynamic'

// 高尔夫的一份：最值得练的、每支杆的球、练习、挥杆、小实验、练了以后。练习页、球杆页和挥杆分析都用它。
export async function GET(request: Request) {
  return withSports(async (user) => {
    const round = new URL(request.url).searchParams.get('round')
    return golfDesk(await loadAll(user), round)
  })
}
