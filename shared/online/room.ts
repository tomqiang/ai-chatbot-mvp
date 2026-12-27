// 两台设备进同一个房间、互相传消息的服务器部分。所有双人游戏共用，房间不属于某一个游戏。
//
// 不用 WebSocket：每台设备开一条「只收」的流（Server-Sent Events），发消息走普通 POST，
// 中间用网站已有的 Redis Stream 转发，断线后按编号补发。能直连的时候，两台设备会改走
// WebRTC（见 link.ts），这里就只剩心跳。
//
// Redis：
//   online:code:{code}          四位房间码 -> 房间编号
//   online:room:{room}          哈希：code、s0 / s1（两个座位上的设备编号）、game / name（先开的人在哪个游戏里等）
//   online:here:{room}:{seat}   这台设备最近还在（45 秒没动静就没了）
//   online:msg:{room}:{seat}    Stream，这个座位最近发的消息。两边分开放，自己发的不会把自己的流也叫醒
//   online:used:{年月}          这个月中转大约用了多少次 Redis 命令
//   online:waiting              有序集合，还在等人的房间
//   online:tries:{who}:{分钟}   猜房间码的次数
//
// 设备编号是浏览器随机生成的，不是账号，所以两台设备登录同一个账号也能一起玩。

export interface Db {
  call(args: string[]): Promise<unknown>
}

export type SeatNo = 0 | 1

// 先开的人在哪个游戏里：id 和 shared/apps.ts 一致，name 给人看。
export interface Where {
  game: string
  name: string
}

export interface Seat {
  room: string
  code: string
  seat: SeatNo
  after: string // 从哪条消息之后开始收
}

const ROOM_TTL = 3 * 3600
const HERE_TTL = 45
const WAIT_MS = 15 * 60 * 1000
const TRIES_PER_MINUTE = 30
export const MAX_BATCH = 48 * 1024
export const MAX_MSGS = 80

export const isId = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9]{8,40}$/.test(v)
export const isGame = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9-]{1,40}$/.test(v)
export const isCode = (v: unknown): v is string => typeof v === 'string' && /^\d{4}$/.test(v)

const roomKey = (id: string) => `online:room:${id}`
const msgKey = (id: string, from: SeatNo) => `online:msg:${id}:${from}`
const codeKey = (code: string) => `online:code:${code}`
const WAITING = 'online:waiting'

export class RoomError extends Error {}

// 每段脚本都在 Redis 里一次做完，两个人同一瞬间点也不会乱。
const CREATE = `
if redis.call('SET', 'online:code:' .. ARGV[3], ARGV[2], 'NX', 'EX', ${ROOM_TTL}) then
  redis.call('HSET', 'online:room:' .. ARGV[2], 'code', ARGV[3], 's0', ARGV[1], 'game', ARGV[5], 'name', ARGV[6])
  redis.call('EXPIRE', 'online:room:' .. ARGV[2], ${ROOM_TTL})
  redis.call('SET', 'online:here:' .. ARGV[2] .. ':0', '1', 'EX', ${HERE_TTL})
  redis.call('ZADD', '${WAITING}', tonumber(ARGV[4]), ARGV[2])
  return 1
end
return 0
`

// 坐下：原来就在这儿的回原座；有空位坐空位；座位上的人早就走了，也可以顶上（换了浏览器或关了标签页再进）。
const SIT = `
local id = ARGV[2]
local seats = redis.call('HMGET', 'online:room:' .. id, 's0', 's1', 'code')
if not seats[3] then return {-1, ''} end
local seat = -1
if seats[1] == ARGV[1] then seat = 0
elseif seats[2] == ARGV[1] then seat = 1
elseif ARGV[3] == '1' then
  if not seats[2] then seat = 1
  elseif not seats[1] or redis.call('EXISTS', 'online:here:' .. id .. ':0') == 0 then seat = 0
  elseif redis.call('EXISTS', 'online:here:' .. id .. ':1') == 0 then seat = 1
  else return {-2, ''} end
end
if seat < 0 then return {-1, ''} end
redis.call('HSET', 'online:room:' .. id, 's' .. seat, ARGV[1])
redis.call('SET', 'online:here:' .. id .. ':' .. seat, '1', 'EX', ${HERE_TTL})
redis.call('EXPIRE', 'online:room:' .. id, ${ROOM_TTL})
redis.call('EXPIRE', 'online:code:' .. seats[3], ${ROOM_TTL})
if redis.call('HEXISTS', 'online:room:' .. id, 's1') == 1 then redis.call('ZREM', '${WAITING}', id) end
return {seat, seats[3]}
`

async function lastId(db: Db, id: string, from: SeatNo): Promise<string> {
  const rows = (await db.call(['XREVRANGE', msgKey(id, from), '+', '-', 'COUNT', '1'])) as [string, string[]][] | null
  return rows?.[0]?.[0] ?? '0-0'
}

// 开一间新房。fresh 和 draw 从外面传进来，方便测试。
export async function create(db: Db, client: string, fresh: string, where: Where, draw: () => string, now = Date.now()): Promise<Seat> {
  for (let i = 0; i < 20; i++) {
    const code = draw()
    if (Number(await db.call(['EVAL', CREATE, '0', client, fresh, code, String(now), where.game, where.name])) === 1) {
      return { room: fresh, code, seat: 0, after: '0-0' }
    }
  }
  throw new RoomError('房间码暂时用完了，过一会儿再试。')
}

async function sit(db: Db, client: string, id: string, take: boolean): Promise<Seat | 'gone' | 'full'> {
  const [seat, code] = (await db.call(['EVAL', SIT, '0', client, id, take ? '1' : '0'])) as [number, string]
  if (Number(seat) === -2) return 'full'
  if (Number(seat) < 0) return 'gone'
  const mine = Number(seat) as SeatNo
  return { room: id, code: String(code), seat: mine, after: await lastId(db, id, (1 - mine) as SeatNo) }
}

// 用房间码进房。who 是账号的哈希，只用来限制乱猜的次数。
export async function join(db: Db, client: string, code: string, who: string, now = Date.now()): Promise<Seat> {
  const key = `online:tries:${who}:${Math.floor(now / 60_000)}`
  const tries = Number(await db.call(['INCR', key]))
  if (tries === 1) await db.call(['EXPIRE', key, '120'])
  if (tries > TRIES_PER_MINUTE) throw new RoomError('试得太快了，等一分钟再输房间码。')
  const id = (await db.call(['GET', codeKey(code)])) as string | null
  const got = id ? await sit(db, client, id, true) : 'gone'
  if (got === 'gone') throw new RoomError('没有这个房间，看看房间码对不对。')
  if (got === 'full') throw new RoomError('这个房间已经有两个人了。')
  return got
}

// 刷新页面、换到另一个游戏以后回到原来的座位。
export async function back(db: Db, client: string, id: string, where: Where): Promise<Seat | null> {
  const got = await sit(db, client, id, false)
  if (typeof got === 'string') return null
  if (got.seat === 0) await db.call(['HSET', roomKey(id), 'game', where.game, 'name', where.name])
  return got
}

// 正在等人的房间，新的在前。只给已经登录的人看。
export async function waiting(db: Db, client: string, now = Date.now()): Promise<(Where & { code: string })[]> {
  await db.call(['ZREMRANGEBYSCORE', WAITING, '-inf', String(now - WAIT_MS)])
  const ids = (await db.call(['ZREVRANGE', WAITING, '0', '9'])) as string[]
  const rooms: (Where & { code: string })[] = []
  for (const id of ids) {
    const [code, s0, game, name] = (await db.call(['HMGET', roomKey(id), 'code', 's0', 'game', 'name'])) as (string | null)[]
    if (code && s0 && s0 !== client && Number(await db.call(['EXISTS', `online:here:${id}:0`]))) rooms.push({ code, game: game ?? '', name: name ?? '' })
  }
  return rooms
}

export async function seatOf(db: Db, id: string, client: string): Promise<SeatNo | null> {
  const [s0, s1] = (await db.call(['HMGET', roomKey(id), 's0', 's1'])) as (string | null)[]
  return s0 === client ? 0 : s1 === client ? 1 : null
}

// 发一批消息（batch 是一段 JSON 数组）。实时游戏一秒发十几次，所以平时只有 XADD 这一条命令；
// 「我还在」和续期由 beat 决定，浏览器隔十几秒带一次。
export async function say(db: Db, id: string, seat: SeatNo, batch: string | null, beat = true): Promise<void> {
  const jobs: Promise<unknown>[] = []
  if (batch) jobs.push(db.call(['XADD', msgKey(id, seat), 'MAXLEN', '~', '200', '*', 'm', batch]))
  if (beat) {
    jobs.push(
      db.call(['SET', `online:here:${id}:${seat}`, '1', 'EX', String(HERE_TTL)]),
      db.call(['EXPIRE', msgKey(id, seat), String(ROOM_TTL)]),
      db.call(['EXPIRE', roomKey(id), String(ROOM_TTL)]),
    )
  }
  await Promise.all(jobs)
}

// 中转每个月最多用多少次命令。整个网站共用一个数据库，免费档一个月 50 万次；
// 用完了日记、健身、故事也会读不出来，所以联机最多占一半。换了付费档可以用环境变量调高。
export const MONTHLY_COMMANDS = 250_000
const PER_POST = 2 // 一次发送：一条 XADD，加上对面那条流的一次 XREAD
const PER_BEAT = 5

// posts：上次报到以后发了几次。返回这个月是不是已经用得差不多了。
export async function meter(db: Db, posts: number, limit = MONTHLY_COMMANDS, now = Date.now()): Promise<boolean> {
  const key = `online:used:${new Date(now).toISOString().slice(0, 7)}`
  const add = Math.max(0, Math.min(1000, Math.round(posts))) * PER_POST + PER_BEAT
  const used = Number(await db.call(['INCRBY', key, String(add)]))
  if (used === add) await db.call(['EXPIRE', key, String(40 * 86_400)])
  return used > limit
}

// 离开。forever 是主动退出，座位也让出来；不然只是页面关了或刷新，座位留着。
export async function leave(db: Db, id: string, seat: SeatNo, forever: boolean, farewell: string): Promise<void> {
  await say(db, id, seat, farewell)
  await db.call(['DEL', `online:here:${id}:${seat}`])
  if (!forever) return
  await db.call(['ZREM', WAITING, id])
  await db.call(['HSET', roomKey(id), `s${seat}`, 'left'])
}

export interface StreamOptions {
  after: string
  signal: AbortSignal
  send(event: string, data: string, id?: string): void
  lifeMs?: number // 这条流开多久就让对方换一条新的
  blockMs?: number
}

// 一条流的一生：把对方的消息一条条推下去。
// reader 是这条流自己专用的连接，因为 XREAD BLOCK 会占住它。
export async function stream(reader: Db, id: string, seat: SeatNo, o: StreamOptions): Promise<void> {
  const born = Date.now()
  const life = o.lifeMs ?? 48_000
  const block = o.blockMs ?? 5000
  const mate = (1 - seat) as SeatNo
  let after = /^\d+-\d+$/.test(o.after) ? o.after : '0-0'
  let told = false
  let waits = true // 有的 Redis 服务不支持 BLOCK，马上就回空；那就改成隔一会儿问一次
  let idleSince = Date.now()
  o.send('ready', '1')
  while (!o.signal.aborted) {
    const age = Date.now() - born
    if (!told && age > life) {
      told = true
      o.send('again', '1') // 浏览器收到后先开新的一条，再关这一条
    }
    if (age > life + 5000) return
    const asked = Date.now()
    const wait = Math.min(block, told ? 1000 : Math.max(200, life - age + 50))
    let got: [string, [string, string[]][]][] | null
    try {
      got = (await reader.call(['XREAD', 'COUNT', '50', ...(waits ? ['BLOCK', String(wait)] : []), 'STREAMS', msgKey(id, mate), after])) as typeof got
    } catch (error) {
      if (waits && error instanceof Error && /block/i.test(error.message)) {
        waits = false
        continue
      }
      throw error
    }
    if (o.signal.aborted) return
    let sent = false
    for (const [entry, fields] of got?.[0]?.[1] ?? []) {
      after = entry
      const f: Record<string, string> = {}
      for (let i = 0; i < fields.length; i += 2) f[fields[i]] = fields[i + 1]
      o.send('msg', f.m, entry)
      sent = true
    }
    if (sent) idleSince = Date.now()
    else if (Date.now() - idleSince >= Math.min(block, 5000) - 50) {
      o.send('beat', '1')
      idleSince = Date.now()
    }
    if (!got) {
      if (waits && Date.now() - asked < wait / 2) waits = false
      if (!waits) await new Promise((r) => setTimeout(r, 120))
    }
  }
}
