import type { createClient } from 'redis'
import type { Session } from './model'

// 手表那一场的明细（每趟、每次、每球和心率汇总）只存在上传回执里，按账号分开。
// 日记和健身记录只有总数。不进日志，不进别人能看的页面，也不进给 AI 的内容。
type Client = Pick<ReturnType<typeof createClient>,'get'|'set'|'mGet'|'zmScore'|'exists'|'zRange'|'zRem'|'sMembers'|'del'>
/** gone：本人删过的那一场，只留版本号，防止重传把它带回来。 */
export type Receipt = { session:Session; rows:string[]; versions:Record<string,string>; gone?:undefined } | { gone:number; session?:undefined; rows?:undefined; versions?:undefined }
export const receiptKey = (owner:string,id:string) => 'watch:'+owner+':session:'+id
export const indexKey = (owner:string) => 'watch:'+owner+':sessions'
export const rowKey = (owner:string,row:string) => 'watch:'+owner+':row:'+row

const LIMIT = 200
export type Detail = Omit<Session,'owner'|'schemaVersion'>

/** 最近的在前。from、to 是开始时间，Unix 秒。 */
export async function listDetails(c:Client,owner:string,from = 0,to = Infinity,limit = LIMIT): Promise<Detail[]> {
  const ids = await c.zRange(indexKey(owner),to === Infinity ? '+inf' : to,from,{BY:'SCORE',REV:true,LIMIT:{offset:0,count:Math.min(limit,LIMIT)}})
  if (!ids.length) return []
  const texts = await c.mGet(ids.map(id=>receiptKey(owner,id)))
  return texts.flatMap(text=>{
    const session = text ? (JSON.parse(text) as Receipt).session : undefined
    if (!session) return []
    const {owner:_owner,schemaVersion:_version,...rest} = session
    return [rest]
  })
}

/** 只删手表明细，日记和健身记录不动。 */
export async function dropDetail(c:Client,owner:string,id:string): Promise<boolean> {
  const text = await c.get(receiptKey(owner,id))
  const old: Receipt | null = text ? JSON.parse(text) : null
  if (!old?.session) return false
  await c.set(receiptKey(owner,id),JSON.stringify({gone:old.session.revision}))
  await c.zRem(indexKey(owner),id)
  return true
}

/** 这几场里，哪些的明细被本人删掉了。只认留下的删除标记，没传过的不算。 */
export async function deletedDetails(c:Client,owner:string,ids:string[]): Promise<string[]> {
  if (!ids.length) return []
  // 还在的场次可能很大，先用索引排除，只读剩下的。
  const scores = await c.zmScore(indexKey(owner),ids)
  const missing = ids.filter((_,i)=>scores[i] == null)
  if (!missing.length) return []
  const texts = await c.mGet(missing.map(id=>receiptKey(owner,id)))
  return missing.filter((_,i)=>texts[i] && (JSON.parse(texts[i]) as Receipt).gone)
}

/** 健身记录里的一条被删了：由它带来的那几场，如果一条都不剩，明细也删掉。 */
export async function forgetRow(c:Client,owner:string,row:string,exists:(row:string)=>string) {
  const key = rowKey(owner,row)
  for (const id of await c.sMembers(key)) {
    const text = await c.get(receiptKey(owner,id))
    const old: Receipt | null = text ? JSON.parse(text) : null
    if (old?.rows && !(await c.exists(old.rows.map(exists)))) await dropDetail(c,owner,id)
  }
  await c.del(key)
}
