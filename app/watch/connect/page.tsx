import { getWorkoutUser } from '@/features/workout/lib/auth'
import { valid, token } from '@/features/watch/auth'
import { z } from 'zod'

export const dynamic = 'force-dynamic'
export default async function Connect({ searchParams }: { searchParams: { challenge?: string; state?: string; scope?: string } }) {
  const user = await getWorkoutUser(false)
  const sports = searchParams.scope === 'sports'
  if (!user || !valid(user) || !token.safeParse(searchParams.challenge).success || !z.string().uuid().safeParse(searchParams.state).success)
    return <main>授权链接无效，请从手机重新登录。</main>
  return <main style={{ maxWidth: 460, margin: '12vh auto', padding: 24 }}>
    <h1>连接布布骑士运动</h1>
    <p>当前账号为 {user}。允许这台手机读取运动计划、线路、球场和训练记录，并在你开启同步后写入运动摘要。</p>
    {sports && <p>同时允许在应用内查看和编辑网站的运动页面，包括教练、照片和日记。网页操作直接保存到网站，手机与手表自动上传仍由你单独开启。</p>}
    <p>如果没有在自己的手机上发起登录，请关闭此页。</p>
    <form action="/api/watch/authorize" method="post">
      {sports && <input name="scope" type="hidden" value="sports" />}
      <input name="challenge" type="hidden" value={searchParams.challenge} />
      <input name="state" type="hidden" value={searchParams.state} />
      <button type="submit" style={{ padding: 16 }}>允许并返回手机应用</button>
    </form>
  </main>
}
