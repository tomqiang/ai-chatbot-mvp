import { NextResponse } from 'next/server'
import { z } from 'zod'
import { dropDetail, pageDetails } from '@/features/watch/details'
import { badRequest, withUser } from '@/features/workout/lib/api'
import { DateString } from '@/features/workout/lib/schema'
import { ownerKey } from '@/features/workout/lib/auth'
import { redis } from '@/features/workout/lib/storage'

export const dynamic = 'force-dynamic'
const headers = { 'Cache-Control': 'private, no-store' }
const Query = z.object({
  sport: z.enum(['ski', 'golf', 'climb', 'strength']).optional(),
  day: DateString.optional(),
  before: z.string().regex(/^\d{1,10}(\.\d{1,9})?\|[0-9a-fA-F-]{36}$/).optional(),
  limit: z.coerce.number().int().min(1).max(60).optional(),
})

// 本人网页会话（包括 App 内运动网页）可读。原生 Bearer 不能用，运动网页票据无权删除。
export async function GET(request: Request) {
  return withUser(async (user) => {
    const q = Query.parse(Object.fromEntries(new URL(request.url).searchParams))
    return NextResponse.json(await pageDetails(await redis(), ownerKey(user), q), { headers })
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
