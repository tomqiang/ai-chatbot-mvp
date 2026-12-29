import { randomUUID } from 'node:crypto'
import { redis } from '@/features/workout/lib/storage'
import { laDate } from '@/shared/lib/laDate'
import { encrypt } from './age'
import { B2Error, upload } from './b2'
import { dump, pack, type Db } from './dump'
import { readPublic } from './key'
import { NAMES, notice, type Notice, type Saved } from './status'

// 每晚把数据库整个备份一份，加密后传到 Backblaze。怎么恢复见 docs/backup.md。
//   backup:status  最近一次成没成（JSON）
//   backup:lock    正在备份，免得两个定时任务撞上

const STATUS = 'backup:status'
const LOCK = 'backup:lock'
export type Result = 'off' | 'done' | 'already' | 'busy' | 'failed'

const env = (name: string) => process.env[name]?.trim() ?? ''
const missing = () => NAMES.filter((name) => !env(name))

export const dbOf = (client: { sendCommand(args: string[]): Promise<unknown> }): Db => ({ call: (args) => client.sendCommand(args) })

async function readSaved(db: Db): Promise<Saved | null> {
  const raw = await db.call(['GET', STATUS])
  try {
    return typeof raw === 'string' ? (JSON.parse(raw) as Saved) : null
  } catch {
    return null
  }
}

/** 应用总览用。读不到就不说，那一页自己会说数据库连不上。 */
export async function backupNotice(now = new Date()): Promise<Notice | null> {
  const gaps = missing()
  if (gaps.length) return notice(gaps, null, now)
  try {
    return notice(gaps, await readSaved(dbOf(await redis())), now)
  } catch (error) {
    console.error('备份状态读不到:', error)
    return null
  }
}

class Told extends Error {}

/** 一天只成一次，没成的下次来接着试。只返回一个词：定时任务的日志是公开的。 */
export async function runBackup(now = new Date(), send: typeof upload = upload): Promise<Result> {
  const gaps = missing()
  if (gaps.length === NAMES.length) return 'off'
  const db = dbOf(await redis())
  const token = randomUUID()
  if ((await db.call(['SET', LOCK, token, 'NX', 'EX', '320'])) !== 'OK') return 'busy'
  let before: Saved | null = null
  try {
    before = await readSaved(db)
    if (before?.ok && !before.fail && laDate(new Date(before.ok.at)) === laDate(now)) return 'already'
    if (gaps.length) throw new Told(`Vercel 里还差 ${gaps.join('、')}`)
    const to = readPublic(env('BACKUP_PUBLIC_KEY'))
    if (!to) throw new Told('BACKUP_PUBLIC_KEY 不对，要填 age1 开头的那一把')

    const count = { keys: 0 }
    const parts: Buffer[] = []
    for await (const part of encrypt(pack(dump(db, count, now)), to)) parts.push(part)
    if (!count.keys) throw new Told('数据库里什么都没有')
    const file = Buffer.concat(parts)
    parts.length = 0
    await send(file, { id: env('BACKUP_B2_KEY_ID'), secret: env('BACKUP_B2_KEY') })

    const past = before?.ok?.keys ?? 0
    const saved: Saved = {
      ok: { at: now.toISOString(), bytes: file.length, keys: count.keys },
    }
    const shrunk = past >= 20 && count.keys < past / 2 ? { from: past, to: count.keys, at: now.toISOString() } : before?.shrunk
    // 挂一个星期，免得那天没打开就错过；数目回来了就不说了
    if (shrunk && count.keys < shrunk.from / 2 && now.getTime() - Date.parse(shrunk.at) < 7 * 86_400_000) saved.shrunk = shrunk
    await db.call(['SET', STATUS, JSON.stringify(saved)])
    return 'done'
  } catch (error) {
    console.error('自动备份没成功:', error)
    const why = error instanceof Told || error instanceof B2Error ? error.message : '读数据库时出错'
    const saved: Saved = { ...before, fail: { at: now.toISOString(), why } }
    await db.call(['SET', STATUS, JSON.stringify(saved)]).catch(() => {})
    return 'failed'
  } finally {
    await db.call(['EVAL', "if redis.call('get',KEYS[1])==ARGV[1] then return redis.call('del',KEYS[1]) end return 0", '1', LOCK, token]).catch(() => {})
  }
}
