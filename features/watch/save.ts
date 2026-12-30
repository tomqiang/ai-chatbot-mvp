import { randomUUID } from 'node:crypto'
import { WatchError } from 'redis'
import { ownerKey } from '@/features/workout/lib/auth'
import { redis } from '@/features/workout/lib/storage'
import { dayScore } from '@/features/workout/lib/dates'
import { EntryBody, type Entry } from '@/features/workout/lib/schema'
import { SkiLog } from '@/features/ski/lib/storage'
import { skiWorkoutBody } from '@/features/ski/lib/workoutSync'
import { Round, MAX_ROUNDS } from '@/features/golf/lib/schema'
import { facts, workoutEntry } from '@/features/golf/lib/workout'
import { findCourse } from '@/features/golf/lib/courses'
import { Line, Try, MAX_TRIES } from '@/features/climb/lib/schema'
import { tryProblem } from '@/features/climb/lib/plan'
import { trackerBody } from '@/features/climb/lib/tracker'
import { Conflict, DetailDeleted, minutes, ordinary, Session, skiDelta, type Outcome } from './model'
import { digest } from './auth'
import { briefKey, briefOf, indexKey, receiptKey, rowKey, type Receipt } from './details'

const hash = (value:unknown) => digest(JSON.stringify(value))
const skiMetrics = (day: SkiLog['days'][number]) => hash([day.runs,day.minutes,day.levelRuns?.green,day.levelRuns?.blue,day.levelRuns?.black,day.levelRuns?.double,day.vertical,day.workoutId])
const golfMetrics = (r:Round) => hash([r.date,r.course,r.card,r.score,r.holes,r.minutes,r.tee,r.log?.entry])

// All projections and the receipt share one optimistic transaction on the existing Redis.
export async function save(user:string,s:Session) {
  const owner = ownerKey(user)
  if (owner !== s.owner) throw new Conflict()
  const client = await redis()
  const receipt = receiptKey(owner,s.id)
  const day = s.localDate, now = new Date().toISOString()
  const answer = (result:Outcome) => ({ id:s.id,revision:s.revision,result })
  for (let attempt = 0;attempt<5;attempt++) {
    try {
      return await client.executeIsolated(async db => {
        await db.watch(receipt)
        try {
          const text = await db.get(receipt)
          const kept: Receipt | null = text ? JSON.parse(text) : null
          // 本人在网站上删过这一场：不让重传把它带回来。
          if (kept?.gone) { if (kept.gone === s.revision) return answer('detail-deleted'); throw new DetailDeleted() }
          const old = kept?.session ? kept : null
          const prev = old?.session
          if (prev) {
            if (prev.revision === s.revision && hash(prev) === hash(s)) return answer('repeated')
            if (prev.revision >= s.revision || prev.sport !== s.sport || prev.localDate !== day ||
                prev.started !== s.started || prev.round !== s.round) throw new Conflict()
          }
          const tx = db.multi()
          const next = {session:s,rows:[] as string[],versions:{} as Record<string,string>}
          const index = 'wk:'+user+':entries'
          const entryKey = (id:string) => 'wk:'+user+':entry:'+id
          async function existing(id?:string|null) {
            if (!id) return null
            await db.watch(entryKey(id))
            const value = await db.get(entryKey(id))
            if (!value) throw new Conflict()
            return JSON.parse(value) as Entry
          }
          function put(body:EntryBody, before:Entry|null) {
            const id = before?.id ?? randomUUID()
            const row: Entry = { id, date:day, createdAt:new Date(s.started*1000).toISOString(), raw:'手表运动',
              source:'manual', sequence:next.rows.length,...before,...EntryBody.parse(body),updatedAt:now }
            tx.set(entryKey(id),JSON.stringify(row)).zAdd(index,{score:dayScore(day),value:id})
            next.rows.push(id); next.versions[id] = hash(row)
            return id
          }
          async function unlocked(prefix:string) {
            await db.watch(prefix+':lock')
            if (await db.exists(prefix+':lock')) throw new WatchError()
          }
          const bodies = ordinary(s)
          let oldBodyOffset = 0
          let wasPending = false
          if (s.sport === 'ski') {
            const key = 'ski:'+user+':log', stamp = 'watch:'+owner+':ski:'+day
            await db.watch([key,stamp])
            const log = SkiLog.parse(JSON.parse(await db.get(key) ?? '{}'))
            const before = log.days.find(d=>d.date===day)
            // The site is still writing this day to the workout log. Try again shortly.
            if (before?.owed) throw new WatchError()
            // A new session only adds, so an edit on the site in between is fine. A revision takes
            // its old share out first, so it needs the day exactly as the watch left it.
            const [era,last] = (await db.get(stamp))?.split('|') ?? ['0']
            const untouched = !!before && skiMetrics(before) === last
            if (prev && (!untouched || old?.versions.ski !== era)) throw new Conflict()
            const nextEra = untouched ? era : String(Number(era)+1)
            next.versions.ski = nextEra
            const row = skiDelta(before,s,prev)
            const entry = await existing(row.workoutId)
            if (entry && (entry.sport !== 'gym' || entry.gym.exercise !== '滑雪' || entry.date !== day ||
                (entry.minutes ?? null) !== (before?.minutes ?? null) || !entry.gym.session || entry.gym.sets.length)) throw new Conflict()
            const body = skiWorkoutBody(row.area ?? null,row.minutes ?? null,row.note)
            if (entry) body.note = entry.note
            row.workoutId = put(body,entry)
            row.syncId ??= randomUUID()
            log.days = [...log.days.filter(d=>d.date!==day),row].sort((a,b)=>a.date.localeCompare(b.date))
            tx.set(key,JSON.stringify(SkiLog.parse(log))).set(stamp,nextEra+'|'+skiMetrics(row))
          } else if (s.sport === 'golf' && s.round) {
            const prefix = 'golf:'+owner, key = prefix+':rounds'
            await unlocked(prefix)
            await db.watch([key,prefix+':gone'])
            const raw = await db.hGet(key,s.id)
            const before = raw ? Round.parse(JSON.parse(raw)) : null
            if (await db.sIsMember(prefix+':gone',s.id) || !!before !== !!prev ||
                before && old?.versions.round !== golfMetrics(before) || !before && await db.hLen(key) >= MAX_ROUNDS) throw new Conflict()
            const spot = findCourse(s.course ?? null)
            if (s.course && !spot) throw new Conflict()
            const count = s.card.length
            const total = s.card.reduce((v,h)=>v+(h.score ?? 0),0)
            const complete = (count===9 || count===18) && s.card.every(h=>h.score != null)
            const round = Round.parse({ ...before, id:s.id, name:spot?.name ?? '自选球场', course:s.course ?? null,
              date:day,createdAt:before?.createdAt ?? now,updatedAt:now,card:s.card,holes:complete ? count : null,
              score:complete ? total : null, tee:s.tee ? {name:s.tee} : null,
              minutes:minutes(s)>=10 && minutes(s)<=900 ? minutes(s) : null })
            const entry = await existing(before?.log?.entry)
            if (entry && old?.versions[entry.id] !== hash(entry)) throw new Conflict()
            const id = put(workoutEntry(round,entry,before?.log?.wrote ?? null).body,entry)
            round.log = {key:before?.log?.key ?? randomUUID(),entry:id,adopted:false,gone:false,wrote:facts(round)}
            tx.hSet(key,s.id,JSON.stringify(round))
            next.versions.round = golfMetrics(round)
          } else if (s.sport === 'climb') {
            const prefix = 'climb:'+owner, key = prefix+':lines'
            await unlocked(prefix)
            await db.watch(key)
            const project = (a: Session['attempts'][number]) => a.route.id && (a.outcome==='完攀' || a.outcome==='掉落' && a.reason && a.hold)
            const linked = s.attempts.filter(project)
            const pending = s.attempts.filter(a=>!project(a))
            const priorLinked = prev?.attempts.filter(project) ?? []
            const priorIds = new Set(priorLinked.map(a=>a.id))
            oldBodyOffset = new Set(priorLinked.map(a=>a.route.id)).size
            wasPending = !!prev && (prev.attempts.some(a=>!project(a)) || !priorLinked.length)
            // Permit completing previously missing details. Never rewrite an existing web try.
            for (const oldTry of priorLinked) {
              const current = linked.find(a=>a.id===oldTry.id)
              if (!current || current.route.id!==oldTry.route.id || current.outcome!==oldTry.outcome ||
                  oldTry.reason!==current.reason || oldTry.hold!==current.hold) throw new Conflict()
            }
            for (const id of new Set(linked.map(a=>a.route.id))) {
              const raw = await db.hGet(key,id)
              if (!raw) throw new Conflict()
              const line = Line.parse(JSON.parse(raw))
              if (line.gone || line.owed.includes(day)) throw new Conflict()
              for (const a of linked.filter(a=>a.route.id===id)) {
                const item = Try.parse({id:a.id,day,at:new Date(a.end*1000).toISOString(),from:null,to:null,
                  fell:a.outcome==='掉落' ? a.hold : null,why:a.outcome==='掉落' ? a.reason : null})
                const prior = line.tries.find(t=>t.id===a.id)
                if (prior ? hash(prior)!==hash(item) : priorIds.has(a.id) || line.tries.length>=MAX_TRIES || tryProblem(line,item,now.slice(0,10))) throw new Conflict()
                if (!prior) line.tries.push(item)
              }
              const entry = await existing(line.log[day]?.entry)
              const body = trackerBody(line,day,entry)
              if (!body) throw new Conflict()
              if (!next.rows.length && !pending.length && (!prev || wasPending)) body.minutes = (entry?.minutes ?? 0)+minutes(s)
              line.log[day] = {key:line.log[day]?.key ?? randomUUID(),entry:put(body,entry)}
              line.updatedAt = now
              tx.hSet(key,id,JSON.stringify(line))
            }
            if (pending.length || !linked.length) {
              const groups = new Map<string,typeof pending>()
              for (const a of pending) {
                const k = JSON.stringify(a.route)
                groups.set(k,[...(groups.get(k) ?? []),a])
              }
              bodies.push({sport:'climb',minutes:minutes(s),climb:{gym:pending[0]?.route.gym,
                problems:Array.from(groups.values()).map(rows=>({project:rows[0].route.name,grade:rows[0].route.grade ?? null,
                  color:rows[0].route.color,angle:null,attempts:rows.length,sent:rows.some(a=>a.outcome==='完攀')}))}})
            }
          }
          if (old && s.sport === 'climb' && wasPending && bodies.length === 0) {
            // All pending attempts now have project details. Retire our own unchanged
            // temporary workout in the same transaction that links the actual tries.
            const pendingRow = await existing(old.rows[oldBodyOffset])
            if (!pendingRow || pendingRow.photo || old.versions[pendingRow.id] !== hash(pendingRow)) throw new Conflict()
            tx.del(entryKey(pendingRow.id)).zRem(index,pendingRow.id)
          } else if (old && s.sport !== 'climb' && next.rows.length+bodies.length !== old.rows.length) throw new Conflict()
          for (const body of bodies) {
            const before = await existing(old?.rows[s.sport === 'climb' ? oldBodyOffset : next.rows.length])
            if (before && old?.versions[before.id] !== hash(before)) throw new Conflict()
            put(body,before)
          }
          for (const row of next.rows) tx.sAdd(rowKey(owner,row),s.id)
          await tx.set(receipt,JSON.stringify(next)).zAdd(indexKey(owner),{score:s.started,value:s.id})
            .hSet(briefKey(owner),s.id,JSON.stringify(briefOf(s))).exec()
          return answer('saved')
        } finally { await db.unwatch().catch(()=>{}) }
      })
    } catch (e) { if (!(e instanceof WatchError) || attempt===4) throw e }
  }
  throw new Conflict()
}
