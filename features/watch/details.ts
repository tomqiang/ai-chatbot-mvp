import type { createClient } from 'redis'
import type { Session } from './model'
import { meanHand } from './report'

// 手表那一场的明细（每趟、每次、每球和心率汇总）只存在上传回执里，按账号分开。
// 日记和健身记录只有总数。不进日志，不进别人能看的页面，也不进给 AI 的内容。
type Client = Pick<ReturnType<typeof createClient>,'get'|'set'|'mGet'|'zmScore'|'exists'|'zRange'|'zRangeWithScores'|'hmGet'|'hSetNX'|'hDel'|'zRem'|'sMembers'|'del'>
/** gone：本人删过的那一场，只留版本号，防止重传把它带回来。 */
export type Receipt = { session:Session; rows:string[]; versions:Record<string,string>; gone?:undefined } | { gone:number; session?:undefined; rows?:undefined; versions?:undefined }
export const receiptKey = (owner:string,id:string) => 'watch:'+owner+':session:'+id
export const indexKey = (owner:string) => 'watch:'+owner+':sessions'
export const rowKey = (owner:string,row:string) => 'watch:'+owner+':row:'+row

export type Detail = Omit<Session,'owner'|'schemaVersion'>
type Sport = Session['sport']

// 每场的摘要：哪项运动、哪天、每支杆的平均手速。找记录和画走势只读它，不用把逐杆数据都搬出来。
// 能从明细算回来，所以不备份；缺了就当场补。改了内容要换键名里的号。
export const briefKey = (owner:string) => 'watch:'+owner+':brief:1'
type ClubSpeed = { club:string; hand:number; count:number }
export type Brief = { sport:Sport; round:boolean; day:string; clubs?:ClubSpeed[] }
export function briefOf(s:Pick<Session,'sport'|'round'|'localDate'|'swings'>): Brief {
  const brief: Brief = {sport:s.sport,round:s.round,day:s.localDate}
  if (s.sport !== 'golf' || s.round) return brief
  const groups = new Map<string,typeof s.swings>()
  for (const x of s.swings) if (x.status === '已击球') groups.set(x.club,[...(groups.get(x.club) ?? []),x])
  const clubs = [...groups].flatMap(([club,balls])=>{ const m = meanHand(balls); return m ? [{club,...m}] : [] })
  return clubs.length ? {...brief,clubs} : brief
}

type Known = { id:string; started:number; brief:Brief }
/** 这个账号全部的场次，最近的在前。 */
async function known(c:Client,owner:string): Promise<Known[]> {
  const index = await c.zRangeWithScores(indexKey(owner),0,-1,{REV:true})
  if (!index.length) return []
  const key = briefKey(owner), ids = index.map(x=>x.value)
  const texts = await c.hmGet(key,ids)
  const briefs = new Map<string,Brief>()
  ids.forEach((id,i)=>{ if (texts[i]) briefs.set(id,JSON.parse(texts[i])) })
  const missing = ids.filter(id=>!briefs.has(id))
  for (let i = 0;i<missing.length;i+=READ) {
    const part = missing.slice(i,i+READ)
    const receipts = await c.mGet(part.map(id=>receiptKey(owner,id)))
    await Promise.all(part.map(async (id,n)=>{
      const session = receipts[n] ? (JSON.parse(receipts[n]) as Receipt).session : undefined
      if (!session) return
      const brief = briefOf(session)
      briefs.set(id,brief)
      // 只补空的：正好有新版在存，以它写的为准。
      await c.hSetNX(key,id,JSON.stringify(brief))
    }))
  }
  return index.flatMap(x=>{ const brief = briefs.get(x.value); return brief ? [{id:x.value,started:x.score,brief}] : [] })
}

const READ = 20 // 一次从库里读几场。一场练习能有几百 KB
const BYTES = 1_500_000 // 一页最多多少字，免得回答大到发不出来
export type Page = { sessions:Detail[]; older:Detail[]; total:number; next:string|null; clubs?:ClubTrend[] }
export type Ask = { sport?:Sport; day?:string; before?:string; limit?:number }

/** 一页明细，最近的在前。older 是页外最近的同类一场，只用来和上次比。 */
export async function pageDetails(c:Client,owner:string,ask:Ask = {}): Promise<Page> {
  const all = (await known(c,owner)).filter(x=>!ask.sport || x.brief.sport === ask.sport)
  const mine = ask.day ? all.filter(x=>x.brief.day === ask.day) : all
  // 从哪一场之后接着读。那一场要是刚被删了，就按它的时间接。
  const [at,last] = ask.before?.split('|') ?? []
  const from = ask.before ? mine.filter(x=>x.started < Number(at) || x.started === Number(at) && x.id < last) : mine
  const sessions: Detail[] = []
  let used = 0, taken = 0
  const limit = ask.limit ?? 10
  read: for (let i = 0;i<Math.min(from.length,limit);i+=READ) {
    const part = from.slice(i,Math.min(i+READ,limit))
    const texts = await c.mGet(part.map(x=>receiptKey(owner,x.id)))
    for (const text of texts) {
      if (text && used && used+text.length > BYTES) break read
      taken++
      const detail = text && detailOf(text)
      if (!detail) continue
      used += text.length
      sessions.push(detail)
    }
  }
  const end = from[taken-1]
  const kind = (b:Brief) => b.sport+(b.round ? ':round' : '')
  const shown = new Set(sessions.map(s=>s.id))
  const needed = new Map<string,string>()
  if (end) for (const s of sessions) {
    const k = kind(briefOf(s))
    if (needed.has(k)) continue
    const old = all.find(x=>x.started < end.started && !shown.has(x.id) && kind(x.brief) === k)
    if (old) needed.set(k,old.id)
  }
  const olds = needed.size ? await c.mGet([...needed.values()].map(id=>receiptKey(owner,id))) : []
  return { sessions, older:olds.flatMap(t=>{ const d = t && detailOf(t); return d ? [d] : [] }), total:mine.length,
    next:end && taken < from.length ? end.started+'|'+end.id : null,
    ...(ask.sport === 'golf' && !ask.before && !ask.day ? {clubs:clubTrends(all)} : {}) }
}
function detailOf(text:string): Detail | null {
  const session = (JSON.parse(text) as Receipt).session
  if (!session) return null
  const {owner:_owner,schemaVersion:_version,...rest} = session
  return rest
}

export type ClubTrend = { club:string; points:{ id:string; day:string; hand:number; count:number }[] }
/** 同一支杆每场的平均手速，早的在前，常打的杆在前。球数不够的那场不算。 */
export function clubTrends(all:Known[]): ClubTrend[] {
  const clubs = new Map<string,ClubTrend['points']>()
  for (const x of [...all].reverse()) for (const c of x.brief.clubs ?? [])
    clubs.set(c.club,[...(clubs.get(c.club) ?? []),{id:x.id,day:x.brief.day,hand:c.hand,count:c.count}])
  return [...clubs].map(([club,points])=>({club,points})).sort((a,b)=>b.points.length-a.points.length)
}

/** 只删手表明细，日记和健身记录不动。 */
export async function dropDetail(c:Client,owner:string,id:string): Promise<boolean> {
  const text = await c.get(receiptKey(owner,id))
  const old: Receipt | null = text ? JSON.parse(text) : null
  if (!old?.session) return false
  await c.set(receiptKey(owner,id),JSON.stringify({gone:old.session.revision}))
  await c.zRem(indexKey(owner),id)
  await c.hDel(briefKey(owner),id)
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
