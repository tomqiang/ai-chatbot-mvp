import { ZodError } from 'zod'
import { identity, reply } from '@/features/watch/auth'
import { Conflict, DetailDeleted, Session } from '@/features/watch/model'
import { save } from '@/features/watch/save'

export async function POST(request: Request) {
  const user = await identity(request)
  if (!user) return reply({ error:'请重新登录' },401)
  if (Number(request.headers.get('content-length')) > 1000000) return reply({error:'摘要过大'},413)
  const parsed = Session.safeParse(await request.json().catch(()=>null))
  if (!parsed.success) return reply({ error:'请检查运动数据' },422)
  try { return reply(await save(user,parsed.data)) }
  catch (e) {
    if (e instanceof DetailDeleted) return reply({error:'这一场的明细已在网站删除',result:'detail-deleted'},409)
    if (e instanceof Conflict) return reply({error:'记录已更改或删除，请核对'},409)
    if (e instanceof ZodError) return reply({error:'数据超出网站支持范围'},422)
    return reply({error:'稍后重试'},503)
  }
}
