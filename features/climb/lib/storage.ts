import { randomUUID } from 'crypto'
import { ownerKey } from '@/features/workout/lib/auth'
import { deletePhoto, savePhoto } from '@/features/workout/lib/photos'
import { addEntries, deleteAnalysis, deleteEntry, getEntry, redis, updateEntry } from '@/features/workout/lib/storage'
import { addTry, dropTry, moveTries, tryProblem } from './plan'
import { Line, MAX_LINES, MAX_TRIES, type Change, type LineView } from './schema'
import { trackerBody } from './tracker'

// Redis layout, under one signed-in user (owner = 账号的哈希，不放邮箱):
//   climb:{owner}:lines  hash，线的 id -> Line 的 JSON
//   climb:{owner}:lock   改动时的短锁，手机和 iPad 同时记也不会互相盖掉
// 照片在私有的 Blob 里，只能登录后从 /api/climb/photo/[id] 读。

const linesKey = (u: string) => `climb:${ownerKey(u)}:lines`

export class LineError extends Error {}
export class BusyError extends Error {} // 只是有别的保存在进行，等一下就好

export async function getLines(user: string): Promise<Line[]> {
  const raw = await (await redis()).hVals(linesKey(user))
  return raw
    .flatMap((v) => {
      try {
        return [Line.parse(JSON.parse(v))]
      } catch (error) {
        console.error('Climb line unreadable:', error)
        return []
      }
    })
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

export async function getLine(user: string, id: string): Promise<Line | null> {
  const raw = await (await redis()).hGet(linesKey(user), id)
  return raw ? Line.parse(JSON.parse(raw)) : null
}

async function put(user: string, line: Line) {
  await (await redis()).hSet(linesKey(user), line.id, JSON.stringify(Line.parse(line)))
}

async function locked<T>(user: string, work: () => Promise<T>): Promise<T> {
  const c = await redis()
  const key = `climb:${ownerKey(user)}:lock`
  const token = randomUUID()
  const until = Date.now() + 8000
  while (!(await c.set(key, token, { NX: true, PX: 30_000 }))) {
    if (Date.now() > until) throw new BusyError('另一台设备正在保存，稍后会自动再存。')
    await new Promise((r) => setTimeout(r, 60))
  }
  try {
    return await work()
  } finally {
    // 只放自己的锁
    await c
      .eval("if redis.call('get',KEYS[1])==ARGV[1] then return redis.call('del',KEYS[1]) end return 0", { keys: [key], arguments: [token] })
      .catch(() => {})
  }
}

// 把欠着的日子写进健身记录。create：那条记录被删掉时要不要重新建。
async function settle(user: string, line: Line, create: boolean, oldName?: string): Promise<string | null> {
  try {
    for (const day of [...line.owed]) {
      const link = line.log[day]
      const old = link?.entry ? await getEntry(user, link.entry) : null
      const body = trackerBody(line, day, old, oldName)
      if (!body) {
        // 这条线那天没尝试了，把它从健身记录里拿掉。只动它自己的那一条：
        // 记录在健身那边被改过、已经不是这条线时，整条留着，只断开关联。
        const mine = old?.sport === 'climb' && old.climb.problems.some((p) => p.project === (oldName ?? line.name))
        if (old?.sport === 'climb' && mine && old.climb.problems.length > 1) {
          const rest = old.climb.problems.filter((p) => p.project !== (oldName ?? line.name))
          await updateEntry(user, old.id, day, { sport: 'climb', climb: { ...old.climb, problems: rest }, note: old.note, minutes: old.minutes })
        } else if (old && mine) {
          await deleteEntry(user, old.id)
          await deleteAnalysis(user, old.id)
          if (old.photo) await deletePhoto(old.photo)
        }
        delete line.log[day]
      } else if (old) {
        await updateEntry(user, old.id, old.date, body)
      } else if (!link?.entry || create) {
        // 先记下 key 再写，中途断掉时重试也只会有一条
        const key = link && !link.entry ? link.key : randomUUID()
        line.log[day] = { key, entry: null }
        await put(user, line)
        const [entry] = await addEntries(user, day, `磕线 ${line.name}`, 'manual', [body], new Map(), {
          id: key,
          owner: ownerKey(user),
          at: new Date().toISOString(),
        })
        if (entry) line.log[day] = { key, entry: entry.id }
        else delete line.log[day]
      }
      line.owed = line.owed.filter((d) => d !== day)
      await put(user, line)
    }
    return null
  } catch (error) {
    console.error('Climb -> workout sync failed:', error)
    return '已记下，但还没存进健身记录，下次记的时候会补上。'
  }
}

const owe = (line: Line, days: string[]) => [...new Set([...line.owed, ...days])]

export async function changeLine(user: string, change: Change): Promise<{ line: Line | null; warning: string | null }> {
  // 照片先传好，不占着锁
  let photo: Line['photo'] = null
  let warning: string | null = null
  if ((change.action === 'create' || change.action === 'edit') && change.photo) {
    try {
      photo = await savePhoto(user, change.photo)
    } catch (error) {
      console.error('Climb photo upload failed:', error)
      warning = '线已保存，但照片没存上。可以在「修改」里再传一次。'
    }
  }
  let used = false
  try {
    return await locked(user, async () => {
      const now = new Date().toISOString()
      const old = await getLine(user, change.id)
      if (change.action === 'create') {
        if (old) return { line: old, warning: null } // 同一次新建重复发送
        if ((await (await redis()).hLen(linesKey(user))) >= MAX_LINES)
          throw new LineError(`已经有 ${MAX_LINES} 条线了，删掉不磕的再建新的。`)
        await unique(user, change.id, change.line)
        const line = Line.parse({ ...change.line, id: change.id, createdAt: now, updatedAt: now, photo })
        await put(user, line)
        used = true
        return { line, warning }
      }
      if (change.action === 'remove') {
        if (old) {
          await (await redis()).hDel(linesKey(user), old.id)
          if (old.photo) await deletePhoto(old.photo)
        }
        return { line: null, warning: null }
      }
      if (!old) throw new LineError('这条线已经不在了。')
      let line: Line = { ...old, updatedAt: now }
      if (change.action === 'gone') {
        line.gone = change.gone
        await put(user, line)
        return { line, warning: null }
      }
      if (change.action === 'edit') {
        await unique(user, change.id, change.line)
        line = {
          ...line,
          ...change.line,
          // 新照片没传上时，旧照片和旧尺寸一起留着
          ...(change.photo && !photo ? { w: old.w, h: old.h } : {}),
          photo: photo ?? old.photo,
          tries: moveTries(old.holds, change.line.holds, old.tries),
        }
        line.owed = owe(line, Object.keys(line.log))
        await put(user, line)
        used = true
        if (photo && old.photo) await deletePhoto(old.photo)
        const late = await settle(user, line, false, old.name)
        return { line, warning: warning ?? late }
      }
      const before = line.tries.length
      let day: string | undefined
      if (change.action === 'try') {
        // 重复发送同一次：不算新的一次，但上次没存进健身记录的要补上。
        if (line.tries.some((t) => t.id === change.item.id)) {
          return { line: old, warning: line.owed.length ? await settle(user, line, true) : null }
        }
        const problem = tryProblem(line, change.item, new Date().toISOString().slice(0, 10))
        if (problem) throw new LineError(problem)
        if (before >= MAX_TRIES) throw new LineError('这条线记满 1000 次了。')
        line = addTry(line, change.item)
        day = change.item.day
      } else {
        day = line.tries.find((t) => t.id === change.item)?.day
        line = dropTry(line, change.item)
      }
      if (line.tries.length === before || !day) return { line: old, warning: null }
      line.owed = owe(line, [day])
      await put(user, line)
      return { line, warning: await settle(user, line, change.action === 'try') }
    })
  } finally {
    if (photo && !used) await deletePhoto(photo)
  }
}

// 健身记录按馆和名字归并同一条线，重名会混在一起。
async function unique(user: string, id: string, line: { name: string; gym: string | null }) {
  const same = (await getLines(user)).some(
    (l) => l.id !== id && l.name.toLowerCase() === line.name.toLowerCase() && (l.gym ?? '').toLowerCase() === (line.gym ?? '').toLowerCase()
  )
  if (same) throw new LineError('这个馆里已经有一条同名的线，换个名字。')
}

export function view(line: Line): LineView {
  const { photo, log: _log, owed: _owed, ...rest } = line
  // 换照片后地址跟着变，浏览器不会拿旧图
  return { ...rest, photo: photo ? `/api/climb/photo/${line.id}?v=${photo.pathname.slice(-12, -4)}` : null }
}
