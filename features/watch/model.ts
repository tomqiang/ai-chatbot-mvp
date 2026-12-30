import { z } from 'zod'
import { CLUBS, GRADES } from '@/features/workout/lib/constants'
import { DateString, EntryBody } from '@/features/workout/lib/schema'
import { SkiDay } from '@/features/ski/lib/storage'
import { Hole } from '@/features/golf/lib/schema'
import { WHYS } from '@/features/climb/lib/plan'

const uuid = z.string().uuid()
const seconds = z.number().finite().min(0).max(4102444800)
const speed = z.number().min(0).max(70)
const bpm = z.number().min(20).max(260)
const Pulse = z.object({ average:bpm,maximum:bpm,hard:z.number().min(0).max(86400).optional() })
const origin = z.enum(['estimated','manual','measured','corrected'])
const run = z.object({ id:uuid,start:seconds,end:seconds,level:z.enum(['unknown','green','blue','black','double']),
  descent:z.number().min(0).max(10000).optional(), origin, confirmed:z.literal(true),
  averageSpeed:speed.optional(),maxSpeed:speed.optional(),slope:z.number().min(0).max(1000).optional() })
const attempt = z.object({ id:uuid,start:seconds,end:seconds,origin,height:z.number().min(0).max(20).optional(),
  outcome:z.enum(['完攀','掉落','主动下来']), hold:z.string().max(40).optional(),
  reason:z.enum(WHYS.map(w=>w.id) as [string,...string[]]).optional(),
  route:z.object({id:z.union([uuid,z.literal('')]),name:z.string().max(48),color:z.string().max(12).optional(),
    gym:z.string().max(60).optional(),grade:z.enum(GRADES).optional()}) })
const swing = z.object({ id:uuid,time:seconds,club:z.enum(CLUBS),status:z.enum(['已击球','试挥','待确认','忽略']),
  back:z.number().positive().max(5).optional(),down:z.number().positive().max(5).optional(),
  acceleration:z.number().nonnegative().optional(),rotation:z.number().nonnegative().optional(),
  turn:z.number().positive().max(720).optional(),hand:z.number().positive().max(20).optional(),
  lost:z.number().min(0).max(1).optional(),pulse:bpm.optional(),note:z.string().max(20).optional() })
const set = z.object({ id:uuid,time:seconds,exercise:z.string().trim().min(1).max(60),unit:z.enum(['kg','lb']),
  reps:z.number().int().positive().max(9999),weight:z.number().min(0).max(5000).optional(),rest:z.number().int().min(0).max(600) })
export const Session = z.object({
  id:uuid, schemaVersion:z.literal(1), revision:z.number().int().positive().max(1000000),
  owner:z.string().regex(/^[0-9a-f]{32}$/), sport:z.enum(['ski','golf','climb','strength']),
  started:seconds,ended:seconds,active:z.number().min(0).max(86400),localDate:DateString,timezone:z.string().max(80),
  area:SkiDay.shape.area,board:z.boolean().optional(),runs:z.array(run).max(200).default([]),
  attempts:z.array(attempt).max(500).default([]),swings:z.array(swing).max(2000).default([]),
  sets:z.array(set).max(500).default([]),course:z.string().max(40).optional(),tee:z.string().max(30).optional(),
  card:z.array(Hole).max(18).default([]),round:z.boolean().default(false),
  distance:z.number().min(0).max(1000000).optional(),fastest:z.number().min(0).max(50).optional(),
  downhill:seconds.optional(),lift:seconds.optional(),
  // 苹果健康的汇总和本人的打分。旧版 app 不带，缺哪项都行。
  pulse:z.object({average:bpm.optional(),maximum:bpm.optional()}).optional(),
  zones:z.array(z.object({low:bpm.optional(),high:bpm.optional(),seconds:z.number().min(0).max(86400)})).max(12).optional(),
  pulses:z.record(uuid,Pulse).optional(),effort:z.number().int().min(1).max(10).optional(),
  recovery:z.object({resting:bpm.optional(),usualResting:bpm.optional(),hrv:z.number().min(0).max(500).optional(),
    usualHRV:z.number().min(0).max(500).optional()}).optional(),
  trend:z.object({turnEnd:z.number().min(0).optional(),turnStart:z.number().min(0).optional(),tempo:z.number().min(0).optional(),turn:z.number().min(0).optional(),pace:z.number().min(0).optional(),
    pulse:z.number().min(-200).max(200).optional()}).optional(),
}).strict().superRefine((s,ctx) => {
  const bad = () => ctx.addIssue({ code:'custom',message:'记录内容不一致' })
  if (s.ended < s.started || s.active > s.ended-s.started+1 || s.ended > Date.now()/1000 + 600) bad()
  if (s.sport !== 'ski' && s.runs.length || s.sport !== 'climb' && s.attempts.length || s.sport !== 'strength' && s.sets.length ||
      s.sport !== 'golf' && (s.round || s.swings.length) || !s.round && s.card.length) bad()
  for (const rows of [s.runs,s.attempts,s.sets,s.swings]) if (new Set(rows.map(r => r.id)).size !== rows.length) bad()
  const own = new Set([...s.runs,...s.attempts].map(r=>r.id))
  if (Object.keys(s.pulses ?? {}).some(id=>!own.has(id)) || s.trend && s.sport !== 'golf') bad()
  if (new Set(s.card.map(h=>h.hole)).size !== s.card.length) bad()
  for (const row of [...s.runs,...s.attempts]) if (row.end < row.start || row.start < s.started-2 || row.end > s.ended+2) bad()
  try {
    const day = new Intl.DateTimeFormat('sv-SE',{timeZone:s.sport === 'ski' ? 'America/Los_Angeles' : s.timezone}).format(new Date(s.started*1000))
    if (day !== s.localDate) bad()
  } catch { bad() }
})
export type Session = z.infer<typeof Session>
export class Conflict extends Error {}
/** 本人在网站上删过这一场的明细，手机又传来了别的版本。旧版 app 仍当作需要核对。 */
export class DetailDeleted extends Conflict {}
/** 回执多带的一项。旧版 app 只认编号和版本，不受影响。 */
export type Outcome = 'saved' | 'repeated' | 'detail-deleted'
export const minutes = (s:Session) => Math.round(s.active/60)

export function skiDelta(day:SkiDay | undefined, s:Session, previous?:Session): SkiDay {
  const result:SkiDay = { date:s.localDate, note:'', ...day, area:day?.area ?? s.area }
  const levels = {...day?.levelRuns}
  let vertical = day?.vertical ?? 0
  let measured = day?.vertical != null
  for (const [rows,sign] of [[previous?.runs ?? [],-1],[s.runs,1]] as const) {
    for (const r of rows) {
      if (r.level !== 'unknown') levels[r.level] = (levels[r.level] ?? 0)+sign
      if (r.descent != null && sign > 0) measured = true
    }
    vertical += sign*Math.round(rows.reduce((v,r)=>v+(r.descent ?? 0),0)/0.3048)
  }
  result.minutes = (day?.minutes ?? 0) + minutes(s) - (previous ? minutes(previous) : 0)
  result.runs = (day?.runs ?? 0) + s.runs.length - (previous?.runs.length ?? 0)
  result.levelRuns = levels
  result.vertical = measured ? vertical : null
  if (day?.gone || !SkiDay.safeParse(result).success) throw new Conflict()
  return result
}

export function ordinary(s:Session): EntryBody[] {
  const time = minutes(s)
  if (s.sport === 'strength') {
    const groups = new Map<string,typeof s.sets>()
    for (const set of s.sets) {
      const key = set.exercise + ':' + set.unit
      groups.set(key,[...(groups.get(key) ?? []),set])
    }
    if (!groups.size) return [{ sport:'gym',gym:{exercise:'力量训练',sets:[],weightUnit:'kg',session:true},minutes:time }]
    return Array.from(groups.values()).map((rows,i)=>EntryBody.parse({sport:'gym',minutes:i ? null : time,
      gym:{exercise:rows[0].exercise,weightUnit:rows[0].unit,sets:rows.map(r=>({reps:r.reps,weight:r.weight ?? null}))}}))
  }
  if (s.sport === 'golf' && !s.round) {
    const balls = s.swings.filter(x=>x.status === '已击球')
    return [{sport:'golf',minutes:time,golf:{mode:'session',place:null,balls:balls.length,clubs:[...new Set(balls.map(b=>b.club))]}}]
  }
  return []
}
