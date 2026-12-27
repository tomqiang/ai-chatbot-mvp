import { randomUUID } from 'crypto'
import { appendMoment } from '@/features/adventure/store'
import { ownerKey } from '@/features/workout/lib/auth'
import { deletePhoto, readPhoto, savePhoto } from '@/features/workout/lib/photos'
import type { Entry } from '@/features/workout/lib/schema'
import { addEntries, deleteAnalysis, deleteEntry, getEntry, listEntries, redis, updateEntry } from '@/features/workout/lib/storage'
import { diaryLine } from '@/public/golf/format.mjs'
import { findCourse } from './courses'
import { MAX_ALL_PHOTOS, MAX_PHOTOS, MAX_ROUNDS, Round, type Change, type RoundView } from './schema'
import { dayWeather } from './weather'
import { facts, isRound, MARK, twin, workoutEntry } from './workout'

// Redis layout, under one signed-in user (owner = 账号的哈希，不放邮箱):
//   golf:{owner}:rounds  hash，日记 id -> Round 的 JSON
//   golf:{owner}:want    set，想去的球场 id
//   golf:{owner}:gone    set，删掉的日记 id，断网补发的旧请求不会把它们写回来
//   golf:{owner}:lock    改动时的短锁，手机和电脑同时记也不会互相盖掉
// 照片在私有的 Blob 里，只能登录后从 /api/golf/photo/[id]/[photo] 读。

const k = (user: string, name: string) => `golf:${ownerKey(user)}:${name}`

export class RoundError extends Error {}

export async function getRounds(user: string): Promise<Round[]> {
  const raw = await (await redis()).hVals(k(user, 'rounds'))
  return raw
    .flatMap((v) => {
      try {
        return [Round.parse(JSON.parse(v))]
      } catch (error) {
        console.error('Golf round unreadable:', error)
        return []
      }
    })
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
}

export async function getRound(user: string, id: string): Promise<Round | null> {
  const raw = await (await redis()).hGet(k(user, 'rounds'), id)
  return raw ? Round.parse(JSON.parse(raw)) : null
}

async function put(user: string, round: Round) {
  await (await redis()).hSet(k(user, 'rounds'), round.id, JSON.stringify(Round.parse(round)))
}

export async function getWant(user: string): Promise<string[]> {
  return (await redis()).sMembers(k(user, 'want'))
}

async function locked<T>(user: string, work: () => Promise<T>): Promise<T> {
  const c = await redis()
  const key = k(user, 'lock')
  const token = randomUUID()
  const until = Date.now() + 8000
  while (!(await c.set(key, token, { NX: true, PX: 30_000 }))) {
    // 不是用户的错，页面会留着稍后再发
    if (Date.now() > until) throw new Error('另一台设备正在保存，稍后再试。')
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

// 从健身记录里撤掉。本来就在健身那边的只断开，日记建的才删。
async function withdraw(user: string, round: Round) {
  const link = round.log
  const entry = link?.entry ? await getEntry(user, link.entry) : null
  if (link && isRound(entry)) {
    if (!link.adopted) {
      await deleteEntry(user, entry.id)
      await deleteAnalysis(user, entry.id)
      if (entry.photo) await deletePhoto(entry.photo)
    } else if (entry.note?.startsWith(MARK)) {
      await updateEntry(user, entry.id, entry.date, { sport: 'golf', golf: entry.golf, note: null, minutes: entry.minutes })
    }
  }
}

const GONE = '健身记录里的那一条已经被删了，所以没有再加回去。想要的话，先关掉「记进健身记录」保存一次，再打开。'

async function toWorkout(user: string, round: Round, adopt: string | null): Promise<string | null> {
  if (!round.toWorkout) {
    await withdraw(user, round)
    round.log = null
    return null
  }
  if (round.log?.gone) return null
  let entry: Entry | null = null
  if (round.log?.entry) {
    entry = await getEntry(user, round.log.entry)
    if (!isRound(entry)) {
      // 在健身那边删掉了，或者改成了别的运动
      round.log = { ...round.log, gone: true }
      return GONE
    }
  } else if (!round.log) {
    const taken = new Set((await getRounds(user)).flatMap((r) => (r.id !== round.id && r.log?.entry ? [r.log.entry] : [])))
    const asked = adopt && !taken.has(adopt) ? await getEntry(user, adopt) : null
    entry = isRound(asked) ? asked : twin(round, await listEntries(user, round.date, round.date), taken)
    // 先记下 key 再写，中途断掉时重试也只会有一条
    round.log = { key: randomUUID(), entry: entry?.id ?? null, adopted: !!entry, gone: false, wrote: null }
    await put(user, round)
  }
  const { date, body } = workoutEntry(round, entry, round.log.wrote)
  if (entry) {
    if (!(await updateEntry(user, entry.id, date, body))) {
      round.log = { ...round.log, gone: true }
      return GONE
    }
  } else {
    const [made] = await addEntries(user, date, `球场日记 ${round.name}`, 'manual', [body], new Map(), {
      id: round.log.key,
      owner: ownerKey(user),
      at: new Date().toISOString(),
    })
    if (!made) {
      round.log = { ...round.log, gone: true }
      return GONE
    }
    round.log = { ...round.log, entry: made.id }
  }
  round.log = { ...round.log, wrote: facts(round) }
  return null
}

// 把欠着的写进健身记录和布布一二的日记。失败不影响日记本身，下次再补。
async function settle(user: string, round: Round, adopt: string | null = null, thumb: string | null = null): Promise<string | null> {
  let warning: string | null = null
  if (round.owed) {
    try {
      warning = await toWorkout(user, round, adopt)
      round.owed = false
      await put(user, round)
    } catch (error) {
      console.error('Golf -> workout sync failed:', error)
      warning = '日记存好了，但还没写进健身记录，下次打开会自动补上。'
    }
  }
  if (round.diary === 'owed') {
    try {
      const done = await appendMoment(user, round.date, diaryLine(round), thumb)
      if (done) {
        round.diary = 'done'
        await put(user, round)
      } else warning ??= '日记存好了，布布和一二那边正在写故事，下次打开会自动补上。'
    } catch (error) {
      console.error('Golf -> adventure diary failed:', error)
      warning ??= '日记存好了，但还没放进布布和一二的日记，下次打开会自动补上。'
    }
  }
  return warning
}

export async function catchUp(user: string, rounds: Round[]): Promise<Round[]> {
  if (!rounds.some((r) => r.owed || r.diary === 'owed')) return rounds
  await locked(user, async () => {
    for (const r of await getRounds(user)) if (r.owed || r.diary === 'owed') await settle(user, r)
  }).catch((error) => console.error('Golf catch-up failed:', error))
  return getRounds(user)
}

export interface Changed {
  round: Round | null
  removed?: string
  want?: string[]
  warning: string | null
}

export async function change(user: string, op: Change): Promise<Changed> {
  if (op.action === 'want') {
    if (!findCourse(op.course)) throw new RoundError('没有这个球场。')
    const c = await redis()
    if (op.on) await c.sAdd(k(user, 'want'), op.course)
    else await c.sRem(k(user, 'want'), op.course)
    return { round: null, want: await getWant(user), warning: null }
  }
  if (op.action === 'photo') return addPhoto(user, op)

  if (op.action === 'reminder') {
    return locked(user, async () => {
      const round = await getRound(user, op.round)
      if (!round || !!round.nextDone === op.done) return { round, warning: null }
      round.nextDone = op.done
      round.updatedAt = new Date().toISOString()
      await put(user, round)
      return { round, warning: null }
    })
  }

  if (op.action === 'dropPhoto') {
    return locked(user, async () => {
      const round = await getRound(user, op.round)
      const gone = round?.photos.find((p) => p.id === op.id)
      if (!round || !gone) return { round, warning: null }
      round.photos = round.photos.filter((p) => p.id !== op.id)
      round.updatedAt = new Date().toISOString()
      await put(user, round)
      await deletePhoto(gone.photo)
      return { round, warning: null }
    })
  }

  if (op.action === 'remove') {
    return locked(user, async () => {
      const c = await redis()
      const round = await getRound(user, op.id)
      await c.sAdd(k(user, 'gone'), op.id)
      if (round) {
        // 先撤健身那条：这一步失败时日记还在，可以再删一次
        await withdraw(user, round)
        await c.hDel(k(user, 'rounds'), op.id)
        for (const p of round.photos) await deletePhoto(p.photo)
      }
      return { round: null, removed: op.id, warning: null }
    })
  }

  const input = op.round
  const spot = findCourse(input.course)
  if (input.course && !spot) throw new RoundError('没有这个球场。')
  if (input.date > new Date(Date.now() + 14 * 3600_000).toISOString().slice(0, 10)) throw new RoundError('日期还没到。')
  // 天气先取好，不占着锁
  const before = await getRound(user, input.id)
  const moved = !before || before.date !== input.date || before.course !== input.course
  const weather = spot && (moved || !before?.weather) ? await dayWeather(spot, input.date) : moved ? null : before!.weather

  return locked(user, async () => {
    const c = await redis()
    const old = await getRound(user, input.id)
    if (!old) {
      if (await c.sIsMember(k(user, 'gone'), input.id)) return { round: null, removed: input.id, warning: null }
      if (!op.create) throw new RoundError('这篇日记已经不在了。')
      if ((await c.hLen(k(user, 'rounds'))) >= MAX_ROUNDS) throw new RoundError(`已经记满 ${MAX_ROUNDS} 场了。`)
    }
    const now = new Date().toISOString()
    const round = Round.parse({
      ...(old ?? { createdAt: now, photos: [], log: null, diary: 'no' }),
      ...input,
      weather,
      updatedAt: now,
      owed: true,
    })
    // 提醒换了内容，就是一条新的提醒
    if (old && input.nextDone === undefined && old.next !== round.next) round.nextDone = false
    // 放进布布和一二的日记只放一次，之后在那边改
    if (input.toDiary && round.diary === 'no') round.diary = 'owed'
    await put(user, round)
    return { round, warning: await settle(user, round, op.adopt, op.thumb) }
  })
}

async function addPhoto(user: string, op: Extract<Change, { action: 'photo' }>): Promise<Changed> {
  const check = (list: Round[]) => {
    const round = list.find((r) => r.id === op.round) ?? null
    if (!round || round.photos.some((p) => p.id === op.id)) return { round, done: true }
    if (round.photos.length >= MAX_PHOTOS) throw new RoundError(`一场最多放 ${MAX_PHOTOS} 张照片。`)
    if (list.reduce((n, r) => n + r.photos.length, 0) >= MAX_ALL_PHOTOS) throw new RoundError(`照片已经存满 ${MAX_ALL_PHOTOS} 张，先删几张旧的。`)
    return { round, done: false }
  }
  const first = check(await getRounds(user))
  if (first.done) return { round: first.round, warning: null }
  // 照片先传好，不占着锁
  const photo = await savePhoto(user, op.image).catch((error) => {
    // 照片本身不行就直说，重发也没用；存储一时连不上的，页面会留着再试
    const why = error instanceof Error ? error.message : ''
    throw /^照片/.test(why) ? new RoundError(why + '，换一张试试。') : error
  })
  let used = false
  try {
    return await locked(user, async () => {
      const { round, done } = check(await getRounds(user))
      if (done || !round) return { round, warning: null }
      round.photos.push({ id: op.id, photo })
      round.updatedAt = new Date().toISOString()
      await put(user, round)
      used = true
      return { round, warning: null }
    })
  } finally {
    if (!used) await deletePhoto(photo)
  }
}

export async function openPhoto(user: string, id: string, photo: string, etag?: string) {
  const found = (await getRound(user, id))?.photos.find((p) => p.id === photo)
  return found ? readPhoto(found.photo, etag) : null
}

export function view(round: Round): RoundView {
  const { log, owed, diary: _diary, photos, ...rest } = round
  return {
    ...rest,
    photos: photos.map((p) => ({ id: p.id, src: `/api/golf/photo/${round.id}/${p.id}` })),
    workout: !round.toWorkout ? 'off' : log?.gone ? 'gone' : owed ? 'late' : 'in',
  }
}

// 健身记录里打过、但还没写日记的场次，最近的在前。
export function loose(rounds: Round[], entries: Entry[]) {
  const taken = new Set(rounds.flatMap((r) => (r.log?.entry ? [r.log.entry] : [])))
  return entries
    .filter(isRound)
    .filter((e) => !taken.has(e.id))
    .reverse()
    .map((e) => ({ entry: e.id, date: e.date, course: e.golf.course, score: e.golf.score, holes: e.golf.holes, minutes: e.minutes ?? null }))
}
