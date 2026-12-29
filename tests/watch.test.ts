import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { Session, skiDelta, ordinary, Conflict } from '../features/watch/model'
import { ownerKey } from '../features/workout/lib/auth'
import { redis, listEntries, deleteEntry } from '../features/workout/lib/storage'
import { save } from '../features/watch/save'
import { getRounds } from '../features/golf/lib/storage'
import { changeLine, getLines } from '../features/climb/lib/storage'
import { grant, identity, digest, key, secret } from '../features/watch/auth'
import { POST as exchange } from '../app/api/watch/token/route'
import { GET as bootstrap } from '../app/api/watch/bootstrap/route'
import { POST as upload } from '../app/api/watch/sessions/route'

const user = randomUUID()+'@example.invalid'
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
    const config = await (await bootstrap(new Request('https://example.invalid',{headers:{authorization:'Bearer '+credentials.access}}))).json()
    assert.equal(config.owner,ownerKey(user))
    assert.ok(config.courses.length > 0 && config.exercises.length > 0)
    const a = ski(8), b = ski(4)
    a.runs[4].level = 'green'
    assert.equal((await upload(post(a))).status,401)
    assert.equal((await upload(post(a,credentials.access))).status,200)
    await Promise.all([save(user,a),save(user,b),save(user,b)])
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
    const refreshed = await (await exchange(post({refresh:credentials.refresh}))).json()
    assert.equal(await identity(post({},credentials.access)),null)
    assert.equal(await identity(post({},refreshed.access)),user)
    await exchange(post({refresh:refreshed.refresh,revoke:true}))
    assert.equal(await identity(post({},refreshed.access)),null)
    const revoked = await grant(user)
    process.env.WEBSITE_LAB_ALLOWED_EMAILS = ''
    assert.equal(await identity(post({},revoked.access)),null)
  } finally { await db.quit() }
})
