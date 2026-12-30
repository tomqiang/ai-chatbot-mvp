import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { Session, skiDelta, ordinary, Conflict } from '../features/watch/model'
import { ownerKey } from '../features/workout/lib/auth'
import { redis, listEntries, deleteEntry } from '../features/workout/lib/storage'
import { save } from '../features/watch/save'
import { deletedDetails, dropDetail, pageDetails, receiptKey, type Ask } from '../features/watch/details'
import { getRounds } from '../features/golf/lib/storage'
import { changeLine, getLines } from '../features/climb/lib/storage'
import { grant, identity, digest, key, secret } from '../features/watch/auth'
import { POST as exchange } from '../app/api/watch/token/route'
import { GET as bootstrap } from '../app/api/watch/bootstrap/route'
import { POST as history } from '../app/api/watch/history/route'
import { POST as upload } from '../app/api/watch/sessions/route'

const user = randomUUID()+'@example.invalid'
const listDetails = async (db: Parameters<typeof pageDetails>[0], owner: string, ask: Ask = {}) => (await pageDetails(db,owner,{limit:60,...ask})).sessions
const start = Date.parse('2025-12-18T22:00:00Z')/1000
const day = '2025-12-18'
function ski(n:number) {
  return Session.parse({id:randomUUID(),owner:ownerKey(user),schemaVersion:1,revision:1,started:start,ended:start+3600,active:3000,
    sport:'ski',area:'west',timezone:'America/Los_Angeles',localDate:day,
    runs:Array.from({length:n},(_,i)=>({id:randomUUID(),start:start+i*200,end:start+i*200+150,
      confirmed:true,descent:30.48,level:'blue',origin:'estimated'}))})
}

test('手表滑雪以当前版本替换旧贡献，保留同日其他场和笔记',()=>{
  const a = ski(8), b = ski(4)
  const first = skiDelta({date:day,note:'照片旁的笔记',gear:'双板'},a)
  const both = skiDelta(first,b)
  assert.equal(both.runs,12)
  const updated = skiDelta(both,{...a,runs:a.runs.slice(1),revision:2},a)
  assert.equal(updated.runs,11)
  assert.equal(updated.vertical,1100)
  assert.equal(updated.levelRuns?.blue,11)
  assert.equal(updated.note,'照片旁的笔记')
  assert.equal(updated.gear,'双板')
  assert.throws(()=>skiDelta({...updated,gone:true},a),Conflict)
})
test('网站拒收原始流、错误日期、重复趟次和未经确认的滑行',()=>{
  const w = ski(1)
  for (const patch of [{heart:[123]},{gps:[1,2]},{localDate:'2025-12-20'},{runs:[...w.runs,...w.runs]},
    {runs:[{...w.runs[0],confirmed:false}]},{sport:'strength'},{active:9000}])
    assert.equal(Session.safeParse({...w,...patch}).success,false)
})
test('多动作时长只计一次，未知重量保持为空',()=>{
  const sets = ['卧推','深蹲','卧推'].map(exercise=>({exercise,id:randomUUID(),unit:'kg',time:start,rest:90,reps:8}))
  const rows = ordinary(Session.parse({...ski(0),sport:'strength',sets}))
  assert.equal(rows.length,2)
  assert.deepEqual(rows.map(r=>r.minutes),[50,null])
  assert.ok(rows[0].sport==='gym' && rows[0].gym.sets[1].weight===null)
})
test('未确认挥杆不计球数',()=>{
  const swings = ['已击球','试挥','待确认','忽略'].map(status=>({id:randomUUID(),club:'7号铁',status,time:start}))
  const [row] = ordinary(Session.parse({...ski(0),sport:'golf',swings}))
  assert.ok(row.sport==='golf' && row.golf.mode==='session' && row.golf.balls===1)
})
function rich() {
  const w = ski(2), [one] = w.runs
  return {...w,runs:[{...one,averageSpeed:8.2,maxSpeed:13.1,slope:22},w.runs[1]],pulse:{average:121,maximum:163},
    zones:[{high:112,seconds:600},{low:112,high:130,seconds:900},{low:130,seconds:300}],pulses:{[one.id]:{average:130,maximum:158,hard:40}},
    recovery:{resting:54,usualResting:52,hrv:48.5,usualHRV:55},effort:6}
}
test('新数据可有可无，对不上的不收',()=>{
  const w = rich()
  assert.deepEqual(Session.parse(w).pulses,w.pulses)
  assert.equal(Session.parse(ski(1)).pulse,undefined)
  // 手表传来的编号是大写
  const id = randomUUID().toUpperCase()
  assert.ok(Session.safeParse({...w,runs:[{...w.runs[0],id}],pulses:{[id]:w.pulses[w.runs[0].id]}}).success)
  for (const patch of [{pulses:{[randomUUID()]:{average:100,maximum:120}}},{effort:11},{sleep:27000},{kcal:300},{beats:[1]},{curve:[1]},
    {pulse:{average:900}},{trend:{tempo:2}},{recovery:{resting:5}}]) assert.equal(Session.safeParse({...w,...patch}).success,false,JSON.stringify(patch))
  const swing = {id:randomUUID(),club:'7号铁',status:'已击球',time:start,turn:142,hand:7.4,lost:0.04,pulse:101,note:'上杆长了'}
  const golf = Session.parse({...ski(0),sport:'golf',swings:[swing],trend:{tempo:1.9,pace:0.7,pulse:12}})
  assert.deepEqual(golf.swings[0],swing)
  assert.doesNotMatch(JSON.stringify(ordinary(golf)),/turn|hand|pulse|101/)
})
test('本机隔离 Redis 事务、登录、回执、冲突与四项运动', { skip: process.env.WATCH_TEST_REDIS !== 'local' },async()=>{
  assert.equal(process.env.REDIS_URL,'redis://127.0.0.1:16481/15')
  const db = await redis()
  try {
    Object.assign(process.env,{WEBSITE_LAB_ALLOWED_EMAILS:user,GOOGLE_CLIENT_ID:'test',GOOGLE_CLIENT_SECRET:'test',NEXTAUTH_SECRET:'test',NEXTAUTH_URL:'http://localhost'})
    const code = secret(), verifier = secret()
    const post = (data:unknown, access='')=>new Request('https://example.invalid',{method:'POST',body:JSON.stringify(data),headers:{authorization:'Bearer '+access}})
    await db.set(key('code',code),JSON.stringify({challenge:digest(verifier),user}),{EX:90})
    const credentials = await (await exchange(post({code,verifier}))).json()
    assert.equal((await exchange(post({code,verifier}))).status,401)
    assert.equal(await identity(post({},credentials.access)),user)
    assert.equal(credentials.web, undefined)
    const { sportsHandle } = await import('../features/watch/web')
    const approved = secret()
    await db.set(key('code', approved), JSON.stringify({ challenge: digest(verifier), user, sports: true }), { EX: 90 })
    const paired = await (await exchange(post({ code: approved, verifier }))).json()
    const handle = await sportsHandle(paired.web)
    assert.ok(handle)
    assert.equal(await db.get(key('web', handle)), user)
    const rotated = await (await exchange(post({ refresh: paired.refresh }))).json()
    assert.equal(await sportsHandle(rotated.web), handle)
    await exchange(post({ refresh: rotated.refresh, revoke: true }))
    assert.equal(await db.get(key('web', handle)), null)
    const config = await (await bootstrap(new Request('https://example.invalid',{headers:{authorization:'Bearer '+credentials.access}}))).json()
    assert.equal(config.owner,ownerKey(user))
    assert.ok(config.courses.length > 0 && config.exercises.length > 0)
    const a = ski(8), b = ski(4)
    a.runs[4].level = 'green'
    assert.equal((await upload(post(a))).status,401)
    assert.equal((await upload(post(a,credentials.access))).status,200)
    const results = (await Promise.all([save(user,a),save(user,b),save(user,b)])).map(r=>r.result)
    assert.equal(results[0],'repeated')
    assert.deepEqual(results.slice(1).sort(),['repeated','saved'])
    const changed = await upload(post({...a,active:2000},credentials.access))
    assert.equal(changed.status,409)
    assert.equal((await changed.json()).result,undefined)
    const revised = {...a,revision:2,runs:a.runs.slice(1)}
    await save(user,revised)
    await assert.rejects(save(user,a),Conflict)
    await assert.rejects(save('another@example.invalid',b),Conflict)
    const logKey = 'ski:'+user+':log'
    const log = JSON.parse((await db.get(logKey))!)
    assert.equal(log.days[0].runs,11)
    assert.equal((await listEntries(user,day,day)).length,1)
    log.days[0].runs++
    await db.set(logKey,JSON.stringify(log))
    await assert.rejects(save(user,{...revised,revision:3}),Conflict)
    // An edit on the site must not block later sessions of the same day, nor their own corrections.
    const later = ski(3)
    await save(user,later)
    await save(user,{...later,revision:2,runs:later.runs.slice(1)})
    await assert.rejects(save(user,{...revised,revision:3}),Conflict)
    const added = JSON.parse((await db.get(logKey))!)
    assert.equal(added.days[0].runs,14)
    // The site is still busy with this day: a retry, not a conflict that needs the user.
    await db.set(logKey,JSON.stringify({...added,days:[{...added.days[0],owed:true}]}))
    await assert.rejects(save(user,ski(1)),(e:unknown)=>!(e instanceof Conflict))
    await db.set(logKey,JSON.stringify(added))
    // 明细：重传一次还是一场，改过的取新版，只有本人能读，日记里不混进心率。
    const owner = ownerKey(user), w = rich()
    await save(user,Session.parse(w)); await save(user,Session.parse(w))
    await save(user,Session.parse({...w,revision:2,effort:7}))
    const mine = (await listDetails(db,owner)).filter(s=>s.id===w.id)
    assert.equal(mine.length,1)
    assert.equal(mine[0].effort,7); assert.equal(mine[0].runs[0].slope,22); assert.ok(!('owner' in mine[0]))
    assert.equal((await listDetails(db,owner,{day:'2025-12-19'})).length,0)
    assert.equal((await listDetails(db,ownerKey('another@example.invalid'))).length,0)
    assert.doesNotMatch((await db.get(logKey))!+JSON.stringify(await listEntries(user,day,day)),/hrv|zones|pulse|163/)
    // 只删明细：日记不变，重传不会带回来。
    const total = JSON.parse((await db.get(logKey))!).days[0].runs
    assert.equal(await dropDetail(db,owner,w.id),true)
    assert.equal(await dropDetail(db,owner,w.id),false)
    assert.doesNotMatch((await db.get(receiptKey(owner,w.id)))!,/163|runs/)
    // 同一版重传：仍是 200 和原来的编号、版本，旧版 app 照常收下，多一项说明明细已删。
    for (let i=0;i<2;i++) {
      const again = await upload(post({...w,revision:2,effort:7},credentials.access))
      assert.equal(again.status,200)
      assert.deepEqual(await again.json(),{id:w.id,revision:2,result:'detail-deleted'})
    }
    // 手机改过再传：409 不变，说清是删除，不是网站改过。
    const edited = await upload(post({...w,revision:3},credentials.access))
    assert.equal(edited.status,409)
    assert.equal((await edited.json()).result,'detail-deleted')
    await assert.rejects(save(user,Session.parse({...w,revision:3})),Conflict)
    assert.equal((await listDetails(db,owner)).some(s=>s.id===w.id),false)
    // 早就同步过的场次：手机刷新历史时可以问，没传过的和别人的不算删除。
    const unknown = randomUUID()
    const asked = await history(post({owner,check:[w.id,later.id,unknown]},credentials.access))
    assert.deepEqual(await asked.json(),{owner,deleted:[w.id]})
    assert.deepEqual(await deletedDetails(db,ownerKey('another@example.invalid'),[w.id]),[])
    assert.equal((await history(post({owner,check:[w.id]}))).status,401)
    for (const check of [[],['x'],Array.from({length:101},()=>randomUUID())])
      assert.equal((await history(post({owner,check},credentials.access))).status,422)
    assert.equal(JSON.parse((await db.get(logKey))!).days[0].runs,total)
    // 健身记录里删掉那一条，明细一起删。
    const lift = Session.parse({...ski(0),sport:'strength',pulse:{average:99,maximum:140}})
    await save(user,lift)
    assert.ok((await listDetails(db,owner)).some(s=>s.id===lift.id))
    await deleteEntry(user,(await listEntries(user,day,day)).find(r=>r.sport==='gym' && r.gym.exercise==='力量训练')!.id)
    assert.equal((await listDetails(db,owner)).some(s=>s.id===lift.id),false)
    const card = [{hole:1,par:4,score:5},{hole:2,par:4}]
    const round = Session.parse({...ski(0),sport:'golf',round:true,card})
    await save(user,round); await save(user,round)
    const rounds = await getRounds(user)
    assert.equal(rounds.length,1); assert.equal(rounds[0].score,null); assert.equal(rounds[0].card[1].score,null)
    const strength = Session.parse({...ski(0),sport:'strength'})
    await save(user,strength)
    const gym = (await listEntries(user,day,day)).find(r=>r.sport==='gym' && r.gym.exercise==='力量训练')!
    await deleteEntry(user,gym.id)
    await assert.rejects(save(user,{...strength,revision:2}),Conflict)
    const id = randomUUID()
    await changeLine(user,{action:'create',id,line:{name:'测试',gym:null,grade:null,color:null,angle:null,note:'',w:500,h:500,
      holds:[1,2,3].map(i=>({id:'hold'+i,x:0.2,y:i/4}))}})
    const attempts = ['完攀','掉落','主动下来'].map(outcome=>({id:randomUUID(),start,end:start+10,route:{id,name:'测试'},origin:'estimated',outcome}))
    const climb = Session.parse({...ski(0),sport:'climb',attempts})
    await save(user,climb); await save(user,climb)
    assert.equal((await getLines(user))[0].tries.length,1)
    const detailed = Session.parse({...climb,revision:2,attempts:[attempts[0],{...attempts[1],hold:'hold2',reason:'foot'}, attempts[2]]})
    await save(user,detailed)
    assert.equal((await getLines(user))[0].tries.length,2)
    const only = Session.parse({...ski(0),sport:'climb',attempts:[{...attempts[1],id:randomUUID()}]})
    await save(user,only)
    const completed = Session.parse({...only,revision:2,attempts:[{...only.attempts[0],hold:'hold3',reason:'pump'}]})
    await save(user,completed)
    assert.equal((await getLines(user))[0].tries.length,3)
    const visits = (await listEntries(user,day,day)).filter(e=>e.sport==='climb')
    assert.equal(visits.length,2)
    assert.equal(visits.reduce((m,e)=>m+(e.minutes ?? 0),0),100)
    const page = { owner, offset: 0 }
    const mobile = (body: unknown) => history(post(body, credentials.access))
    assert.equal((await history(post(page))).status, 401)
    assert.equal((await mobile({ ...page, owner: ownerKey('other') })).status, 422)
    const original = await (await mobile(page)).json()
    assert.ok(original.rows.some((x: {sessions: string[]}) => x.sessions.includes(round.id)))
    const linked = original.rows.find((x: {sessions: string[]}) => x.sessions.includes(round.id))
    assert.equal((await mobile({ owner, id: linked.id, version: linked.version, note: 'test' })).status, 409)
    const ids = Array.from({ length: 35 }, () => randomUUID())
    for (const id of ids) {
      await db.set('wk:' + user + ':entry:' + id, JSON.stringify({ id, date: day, createdAt: '2025-12-18T22:00:00Z',
        raw: 'private input', photo: 'private image', sport: 'gym', gym: { exercise: '卧推', sets: [{ reps: 5, weight: 25 }], weightUnit: 'kg' } }))
      await db.zAdd('wk:' + user + ':entries', { score: 20251218, value: id })
    }
    const first = await (await mobile(page)).json()
    assert.equal(first.rows.length, 32)
    assert.equal((await mobile({ ...page, offset: first.next, snapshot: original.snapshot })).status, 409)
    const second = await (await mobile({ owner, offset: first.next, snapshot: first.snapshot })).json()
    const rows = [...first.rows, ...second.rows]
    assert.equal(rows.filter(row => ids.includes(row.id)).length, ids.length)
    assert.doesNotMatch(JSON.stringify(rows), /private input|private image|hrv|pulse/)
    const row = rows.find(x => x.id === ids[0])
    const edit = { owner, id: row.id, version: row.version, note: '下次加重', minutes: 25 }
    assert.equal((await mobile({ ...edit, balls: 8 })).status, 409)
    assert.equal((await mobile({ ...edit, sets: [] })).status, 409)
    assert.equal((await mobile({ ...edit, sets: [{ reps: -1, weight: null }] })).status, 422)
    const updated = await (await mobile(edit)).json()
    assert.equal(updated.row.note, edit.note)
    assert.equal((await mobile(edit)).status, 200)
    assert.equal((await mobile({ ...edit, note: '过期' })).status, 409)
    const kept = JSON.parse((await db.get('wk:' + user + ':entry:' + row.id))!)
    assert.equal(kept.photo, 'private image')
    assert.equal(kept.minutes, 25)
    const reps = { ...edit, version: updated.row.version, sets: [{ reps: 8, weight: 26.5 }] }
    assert.equal((await mobile(reps)).status, 200)
    assert.equal((await mobile(reps)).status, 200)
    assert.equal((await mobile({ ...reps, sets: [{ reps: 10, weight: 28 }] })).status, 409)
    const golfId = ids[1]
    await db.set('wk:' + user + ':entry:' + golfId, JSON.stringify({ ...kept, id: golfId, sport: 'golf',
      golf: { mode: 'session', place: null, balls: 4, clubs: [] } }))
    const golfEdit = { owner, id: golfId, version: digest((await db.get('wk:' + user + ':entry:' + golfId))!), note: '', balls: 8 }
    assert.equal((await (await mobile(golfEdit)).json()).row.balls, 8)
    await deleteEntry(user, row.id)
    assert.equal((await mobile(edit)).status, 409)
    // 只要变了的：没变时一次问完，改了、删了各自能看到，照片和原文照样不给。
    const rowsNow: { id: string; version: string }[] = []
    for (let next: number | null = 0, snapshot: string | undefined; next !== null;) {
      const p: { rows: typeof rowsNow; next: number | null; snapshot: string } = await (await mobile({ owner, offset: next, ...(snapshot && { snapshot }) })).json()
      rowsNow.push(...p.rows); next = p.next; snapshot = p.snapshot
    }
    const have = rowsNow.map(x => x.id + ':' + x.version.slice(0, 12))
    assert.deepEqual(await (await mobile({ owner, have })).json(), { owner, rows: [], gone: [], more: false })
    const [lost, moved] = rowsNow.filter(x => ids.slice(5).some(id => id === x.id))
    await deleteEntry(user, lost.id)
    assert.equal((await mobile({ owner, id: moved.id, version: moved.version, note: '换了备注' })).status, 200)
    const delta = await (await mobile({ owner, have })).json()
    assert.deepEqual(delta.gone, [lost.id])
    assert.deepEqual(delta.rows.map((x: { id: string; note: string }) => [x.id, x.note]), [[moved.id, '换了备注']])
    const fresh = await (await mobile({ owner, have: [] })).json()
    assert.equal(fresh.rows.length, rowsNow.length - 1); assert.equal(fresh.more, false)
    assert.ok(fresh.rows.some((x: {sessions: string[]}) => x.sessions.includes(round.id)))
    assert.doesNotMatch(JSON.stringify(fresh), /private input|private image/)
    assert.equal((await mobile({ owner, have: ['x'] })).status, 422)
    assert.equal((await mobile({ owner: ownerKey('other'), have: [] })).status, 422)
    const refreshed = await (await exchange(post({refresh:credentials.refresh,sports:true}))).json()
    assert.equal(refreshed.web, undefined)
    assert.equal(await identity(post({},credentials.access)),null)
    assert.equal(await identity(post({},refreshed.access)),user)
    await exchange(post({refresh:refreshed.refresh,revoke:true}))
    assert.equal(await identity(post({},refreshed.access)),null)
    const revoked = await grant(user)
    process.env.WEBSITE_LAB_ALLOWED_EMAILS = ''
    assert.equal(await identity(post({},revoked.access)),null)
  } finally { await db.quit() }
})
