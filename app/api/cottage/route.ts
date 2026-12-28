import { randomBytes } from 'crypto'
import { fits, zones } from '@/features/cottage/placement'
import { decor } from '@/features/cottage/model'
import { WatchError } from 'redis'
import { z } from 'zod'
import { getWorkoutUser, ownerKey } from '@/features/workout/lib/auth'
import { redis, workoutDays } from '@/features/workout/lib/storage'
import { localTime } from '@/features/adventure/journey'
import {
  ActionError,
  furnish,
  goods,
  newRoom,
  perDay,
  sections,
  welcome,
  type Room,
  type Wallet,
  type Snapshot,
} from '@/features/cottage/model'

const pose = z.object({ x: z.number().finite(), z: z.number().finite(), turn: z.number().int().min(0).max(3) })
const command = z.discriminatedUnion('type', [
  z.object({ type: z.literal('read') }),
  z.object({
    type: z.literal('arrange'),
    zone: z.enum(zones),
    positions: z.object({ sofa: pose, shelf: pose, tea: pose, rug: pose, left: pose, right: pose }),
  }),
  z.object({ type: z.literal('invite') }),
  z.object({ type: z.literal('cancel') }),
  z.object({ type: z.literal('join'), code: z.string().regex(/^[A-F0-9]{12}$/) }),
  z.object({ type: z.literal('leave') }),
  z.object({ type: z.literal('place'), name: z.string().trim().min(1).max(16) }),
  z.object({
    type: z.literal('equip'),
    zone: z.enum(zones).default('living'),
    slot: z.custom<keyof typeof sections>((v) => typeof v === 'string' && Object.hasOwn(sections, v)),
    item: z.custom<keyof typeof goods>((v) => typeof v === 'string' && Object.hasOwn(goods, v)),
  }),
])
const input = z.object({
  zone: z
    .string()
    .min(1)
    .max(80)
    .refine((v) => {
      try {
        new Intl.DateTimeFormat('en', { timeZone: v })
        return true
      } catch {
        return false
      }
    }),
  owner: z.string().optional(),
  revision: z.number().int().optional(),
  visiting: z.boolean().optional(),
  command,
})
const walletKey = (id: string) => 'cottage:wallet:' + id
const roomKey = (id: string) => 'cottage:room:' + id
const ticket = (code: string) => 'cottage:invite:' + code
const failure = (error: string, status: number) => Response.json({ error }, { status })
const conflict = '检测到其他设备的更新，先看看最新的小屋再改。'

export async function POST(request: Request) {
  const user = await getWorkoutUser()
  if (!user) return failure('请先登录。', 401)
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') return failure('请求格式不正确。', 415)
  const parsed = input.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return failure('请检查输入内容。', 400)
  const { zone, command: cmd, revision, visiting } = parsed.data
  const me = ownerKey(user)
  if (cmd.type !== 'read' && parsed.data.owner !== me) return failure('账号已切换，请刷新。', 409)
  try {
    const days = await workoutDays(user, localTime(new Date(), zone).today)
    const client = await redis()
    return await client.executeIsolated(async (db) => {
      // Keep membership, purchases and invitation redemption atomic across both browsers.
      const load = async <T>(key: string, fallback: T): Promise<T> => {
        await db.watch(key)
        const raw = await db.get(key)
        return raw ? JSON.parse(raw) : fallback
      }
      try {
        const wallet = await load<Wallet>(walletKey(me), { spent: 0 })
        let id = wallet.visiting || me
        let room = await load<Room>(roomKey(id), newRoom())
        if (wallet.visiting && room.guest !== me) throw new ActionError(conflict)
        const tx = db.multi()
        if (cmd.type !== 'read') {
          if (revision !== room.revision || visiting !== !!wallet.visiting) throw new ActionError(conflict)
          switch (cmd.type) {
            case 'arrange':
              if (!fits(cmd.zone, decor(room, cmd.zone), cmd.positions)) throw new ActionError('位置有重叠或超出房间。')
              room.positions = { ...room.positions, [cmd.zone]: cmd.positions }
              break
            case 'equip':
              furnish(room, wallet, days, cmd.slot, cmd.item, cmd.zone)
              break
            case 'place':
              room.places = [cmd.name, ...room.places.filter((p) => p !== cmd.name)].slice(0, 30)
              break
            case 'cancel':
            case 'invite': {
              if (wallet.visiting || room.guest) throw new ActionError(conflict)
              if (room.code) tx.del(ticket(room.code))
              delete room.code
              if (cmd.type === 'invite') {
                room.code = randomBytes(6).toString('hex').toUpperCase()
                tx.set(ticket(room.code), me, { EX: 600 })
              }
              break
            }
            case 'join': {
              if (wallet.visiting || room.guest) throw new ActionError('请先结束当前合住。')
              await db.watch(ticket(cmd.code))
              const host = await db.get(ticket(cmd.code))
              if (!host || host === me) throw new ActionError('邀请码无效或已过期。')
              if (room.code) tx.del(ticket(room.code))
              id = host
              room = await load<Room>(roomKey(host), newRoom())
              if (room.code !== cmd.code || room.guest) throw new ActionError('邀请已失效。')
              tx.del(ticket(cmd.code))
              delete room.code
              room.guest = me
              wallet.visiting = host
              break
            }
            case 'leave': {
              if (!room.guest) throw new ActionError(conflict)
              if (wallet.visiting) {
                delete wallet.visiting
                delete room.guest
                room.revision++
                tx.set(roomKey(id), JSON.stringify(room))
                id = me
                room = await load<Room>(roomKey(me), newRoom())
                delete room.code
              } else {
                const guest = await load<Wallet>(walletKey(room.guest), { spent: 0 })
                if (guest.visiting !== me) throw new ActionError(conflict)
                delete guest.visiting
                tx.set(walletKey(room.guest), JSON.stringify(guest))
                delete room.guest
              }
              break
            }
          }
          room.revision++
          tx.set(roomKey(id), JSON.stringify(room)).set(walletKey(me), JSON.stringify(wallet))
          await tx.exec()
        }
        const { layout, owned, places, revision: rev } = room
        const snapshot: Snapshot = {
          positions: room.positions,
          annex: room.annex,
          owner: me,
          days,
          balance: Math.max(0, welcome + days * perDay - wallet.spent),
          revision: rev,
          layout,
          owned: [...new Set([...newRoom().owned, ...owned])],
          places,
          paired: !!room.guest,
          visiting: !!wallet.visiting,
        }
        if (room.code && id === me && (await db.exists(ticket(room.code)))) snapshot.code = room.code
        return Response.json(snapshot, { headers: { 'Cache-Control': 'private, no-store' } })
      } finally {
        await db.unwatch()
      }
    })
  } catch (error) {
    if (error instanceof WatchError) return failure(conflict, 409)
    if (error instanceof ActionError) return failure(error.message, 409)
    return failure('暂时连不上小屋，请稍后重试。', 503)
  }
}
