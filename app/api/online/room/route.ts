import { randomBytes, randomInt } from 'crypto'
import { NextResponse } from 'next/server'
import { badRequest, withUser } from '@/features/workout/lib/api'
import { ownerKey } from '@/features/workout/lib/auth'
import { db } from '@/shared/online/redis'
import { back, create, isCode, isGame, isId, join, leave, MAX_BATCH, MAX_MSGS, meter, MONTHLY_COMMANDS, RoomError, say, seatOf, waiting, type SeatNo } from '@/shared/online/room'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// 实时游戏一秒发十几次，不必每次都去问座位还在不在：问过一次，记十秒。
const seats = new Map<string, { seat: SeatNo; until: number }>()
async function seatNow(room: string, client: string): Promise<SeatNo | null> {
  const key = `${room}:${client}`
  const now = Date.now()
  const known = seats.get(key)
  if (known && known.until > now) return known.seat
  const seat = await seatOf(db, room, client)
  if (seats.size > 200) seats.clear()
  if (seat === null) seats.delete(key)
  else seats.set(key, { seat, until: now + 10_000 })
  return seat
}

const GONE = { error: '这个房间已经结束了。' }

// 有没有人开好了房间在等？
export async function GET(request: Request) {
  return withUser(async () => {
    const client = new URL(request.url).searchParams.get('client')
    if (!isId(client)) return badRequest('设备编号不对。')
    return NextResponse.json({ rooms: await waiting(db, client) }, { headers: { 'Cache-Control': 'no-store' } })
  })
}

// 双人游戏的房间，所有游戏共用：
//   { do: 'create', client, game, name }   开一间，拿到四位房间码
//   { do: 'join', client, code }           用房间码进去
//   { do: 'back', client, room, game, name } 刷新或换游戏后回到原来的座位
//   { do: 'say', client, room, msgs: [], n }  发一批消息给搭档；msgs 为空就是心跳。
//                                          n：0 是普通的一批；大于 0 是顺便报到，数字是上次报到后发了几次；不写是旧页面
//   { do: 'bye', client, room, forever, s } 离开
export async function POST(request: Request) {
  return withUser(async (user) => {
    const text = await request.text()
    if (text.length > MAX_BATCH) return badRequest('消息太长。')
    let body: { do?: unknown; client?: unknown; room?: unknown; code?: unknown; msgs?: unknown; forever?: unknown; s?: unknown; n?: unknown; game?: unknown; name?: unknown }
    try {
      body = JSON.parse(text)
    } catch {
      return badRequest('看不懂这条请求。')
    }
    const client = body?.client
    if (!isId(client)) return badRequest('设备编号不对。')
    const where = { game: isGame(body.game) ? body.game : '', name: typeof body.name === 'string' ? body.name.slice(0, 30) : '' }
    try {
      if (body.do === 'create') {
        const draw = () => String(randomInt(0, 10_000)).padStart(4, '0')
        return NextResponse.json(await create(db, client, randomBytes(8).toString('hex'), where, draw))
      }
      if (body.do === 'join') {
        if (!isCode(body.code)) return badRequest('房间码是四位数字。')
        return NextResponse.json(await join(db, client, body.code, ownerKey(user)))
      }
    } catch (error) {
      if (error instanceof RoomError) return NextResponse.json({ error: error.message }, { status: 404 })
      throw error
    }
    const id = body.room
    if (!isId(id)) return badRequest('房间编号不对。')
    if (body.do === 'back') {
      const seat = await back(db, client, id, where)
      return seat ? NextResponse.json(seat) : NextResponse.json(GONE, { status: 404 })
    }
    const seat = body.do === 'say' ? await seatNow(id, client) : await seatOf(db, id, client)
    if (seat === null) return NextResponse.json(GONE, { status: 404 })
    if (body.do === 'say') {
      if (!Array.isArray(body.msgs) || body.msgs.length > MAX_MSGS) return badRequest('消息格式不对。')
      const beat = body.n !== 0
      await say(db, id, seat, body.msgs.length ? JSON.stringify(body.msgs) : null, beat)
      if (!beat || typeof body.n !== 'number') return NextResponse.json({ ok: true })
      return NextResponse.json({ ok: true, tight: await meter(db, body.n, Number(process.env.ONLINE_MONTHLY_COMMANDS) || MONTHLY_COMMANDS) })
    }
    if (body.do === 'bye') {
      const forever = body.forever === true
      seats.delete(`${id}:${client}`)
      await leave(db, id, seat, forever, JSON.stringify([{ t: 'bye', s: isId(body.s) ? body.s : '', forever }]))
      return NextResponse.json({ ok: true })
    }
    return badRequest('看不懂这条请求。')
  })
}
