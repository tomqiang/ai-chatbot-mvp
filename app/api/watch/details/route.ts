import { NextResponse } from 'next/server'
import { z } from 'zod'
import { dropDetail, listDetails } from '@/features/watch/details'
import { badRequest, withUser } from '@/features/workout/lib/api'
import { ownerKey } from '@/features/workout/lib/auth'
import { redis } from '@/features/workout/lib/storage'

export const dynamic = 'force-dynamic'
const headers = { 'Cache-Control': 'private, no-store' }
const Query = z.object({
  from: z.coerce.number().min(0).optional(),
  to: z.coerce.number().min(0).optional(),
  sport: z.enum(['ski', 'golf', 'climb', 'strength']).optional(),
})

// 手表记录的明细，给滑雪、抱石、高尔夫和健身页面看。只给网页登录的本人，手机凭证不能用。
export async function GET(request: Request) {
  return withUser(async (user) => {
    const q = Query.parse(Object.fromEntries(new URL(request.url).searchParams))
    const all = await listDetails(await redis(), ownerKey(user), q.from, q.to)
    return NextResponse.json({ sessions: q.sport ? all.filter((s) => s.sport === q.sport) : all }, { headers })
  })
}

// 只删手表明细，日记和健身记录不动。
export async function DELETE(request: Request) {
  return withUser(async (user) => {
    const id = z.string().uuid().safeParse(new URL(request.url).searchParams.get('id'))
    if (!id.success) return badRequest('没有这一场。')
    return NextResponse.json({ ok: await dropDetail(await redis(), ownerKey(user), id.data) }, { headers })
  })
}
