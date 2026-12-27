import { createHash, randomUUID } from 'node:crypto'
import { ownerKey } from '@/features/workout/lib/auth'
import { getGoals, getSettings, listUpTo, redis } from '@/features/workout/lib/storage'
import { weekStart } from '@/features/workout/lib/dates'
import { isDaily, journey, localTime, type Chapter, type Day, type Diary, type Journey } from './journey'
import { normalizeChapter, writeStory } from './story'
import { takeAiCall } from '@/shared/lib/aiLimit'
import { isDiaryPhoto, type MomentEdit } from './photo'

const key = (user: string) => 'adventure:' + ownerKey(user)
type Profile = { zone: string; start: string }
const MAX_MOMENT = 1200

export async function enroll(user: string, zone: string, now: Date) {
  const db = await redis()
  const profile = key(user) + ':profile'
  await db.set(profile, JSON.stringify({ zone, start: localTime(now, zone).today }), { NX: true })
  const saved = JSON.parse((await db.get(profile))!) as Profile
  // 旅行/搬家换了时区就跟着更新（start 不变），不然「今天」和夜间生成一直按旧时区算。
  if (saved.zone !== zone) {
    saved.zone = zone
    await db.set(profile, JSON.stringify(saved))
  }
  return saved
}

export async function getPhoto(user: string, id: string) {
  return (await redis()).hGet(key(user) + ':photos', id)
}

// keepChapter：别的应用自动加的一句，不能把已经写好的那章清掉。留着的那章会标「记录后来改过」。
export async function saveMoment(user: string, date: string, edit: MomentEdit, keepChapter = false) {
  const db = await redis()
  const { moment, previous, photo, previousPhoto = '' } = edit
  const prefix = key(user)
  const photoId =
    photo === undefined
      ? previousPhoto
      : photo
        ? createHash('sha256')
            .update(prefix + date + photo)
            .digest('hex')
        : ''
  // Do not overwrite another editor, or allow an in-flight generation to publish an old draft.
  return db.eval(
    `
    if redis.call("EXISTS",KEYS[3]) == 1 then return -1 end
    local old=redis.call("HGET",KEYS[1],ARGV[1]) or ""
    local oldPhoto=redis.call("HGET",KEYS[4],ARGV[1]) or ""
    if old ~= ARGV[3] or oldPhoto ~= ARGV[4] then return 0 end
    if old == ARGV[2] and oldPhoto == ARGV[5] then return 1 end
    if oldPhoto ~= ARGV[5] then
      if ARGV[5] == "" then redis.call("HDEL",KEYS[4],ARGV[1])
      else
        redis.call("HSET",KEYS[5],ARGV[5],ARGV[6])
        redis.call("HSET",KEYS[4],ARGV[1],ARGV[5])
      end
      if oldPhoto ~= "" then redis.call("HDEL",KEYS[5],oldPhoto) end
    end
    if ARGV[2] == "" then redis.call("HDEL",KEYS[1],ARGV[1])
    else redis.call("HSET",KEYS[1],ARGV[1],ARGV[2]) end
    if ARGV[7] ~= "1" then redis.call("HDEL",KEYS[2],ARGV[1]) end
    return 1`,
    {
      keys: [':moments', ':book', ':lock', ':photoIds', ':photos'].map((suffix) => prefix + suffix),
      arguments: [date, moment, previous, previousPhoto, photoId, photo ?? '', keepChapter ? '1' : ''],
    }
  )
}

// 别的应用往某一天的随记后面加一句（球场日记用）。已经有这句就不再加；
// 那天没有照片时才放照片。故事正在生成时返回 false，调用的人稍后再试。
export async function appendMoment(user: string, date: string, line: string, photo: string | null = null): Promise<boolean> {
  const db = await redis()
  for (let attempt = 0; attempt < 3; attempt++) {
    const [previous, previousPhoto] = await Promise.all([
      db.hGet(key(user) + ':moments', date).then((v) => v ?? ''),
      db.hGet(key(user) + ':photoIds', date).then((v) => v ?? ''),
    ])
    if (previous.includes(line)) return true
    const moment = previous ? previous + '\n' + line : line
    if (moment.length > MAX_MOMENT) return true // 那天已经写满了，不硬挤
    const result = await saveMoment(
      user,
      date,
      { moment, previous, previousPhoto, ...(photo && !previousPhoto && isDiaryPhoto(photo) ? { photo } : {}) },
      true
    )
    if (result === 1) return true
    if (result === -1) return false
  }
  return false
}

function fingerprint(day: Day) {
  return createHash('sha256').update(JSON.stringify(day)).digest('hex')
}

// 生成失败退避：自动生成（夜间 cron + 开页面自动触发）失败后记下时间与当时的
// 素材指纹，间隔内不再重复付费；素材变了（补了记录/随记）立刻可重试，手动按钮
// 永远不被退避拦。间隔 30 分钟起、每次翻倍、上限 6 小时。
export interface DiaryFailure { at: number; fingerprint: string; count: number }
export function diaryBackoffMs(count: number): number {
  return Math.min(30 * 60_000 * 2 ** Math.max(0, count - 1), 6 * 60 * 60_000)
}
export function diaryInBackoff(failure: DiaryFailure | null, dayFingerprint: string, now: Date): boolean {
  if (!failure || failure.fingerprint !== dayFingerprint) return false
  return now.getTime() - failure.at < diaryBackoffMs(failure.count)
}

async function read(user: string, profile: Profile, now: Date) {
  const { today, due } = localTime(now, profile.zone)
  const db = await redis()
  const [rows, goals, settings, saved, moments, photoIds] = await Promise.all([
    listUpTo(user, today),
    getGoals(user),
    getSettings(user),
    db.hGetAll(key(user) + ':book'),
    db.hGetAll(key(user) + ':moments'),
    db.hGetAll(key(user) + ':photoIds'),
  ])
  const trip = journey(rows, goals, settings, today, profile.zone, moments, photoIds)
  const chapters = new Map<string, Chapter>()
  // Records can change after a chapter was written. The chapter stays as it is
  // until the reader asks for a new one; the page only says that it is older.
  const changed = new Set<string>()
  for (const day of trip.days) {
    if (!saved[day.date]) continue
    let chapter: Chapter
    try {
      chapter = JSON.parse(saved[day.date])
      if (!chapter || typeof chapter.chapter !== 'string') throw new Error('chapter shape')
    } catch (error) {
      // 一章坏了只跳过这一章（会重新生成），别让整本日记打不开。
      console.error('Diary chapter unreadable, skipped:', day.date, error)
      continue
    }
    if (chapter.fingerprint !== fingerprint(day)) changed.add(day.date)
    // Repair older entries for both reading and continuation without rewriting Redis.
    chapter.chapter = normalizeChapter(chapter.chapter)
    chapters.set(day.date, chapter)
  }
  const next = trip.days.find((d) => d.date >= profile.start && d.date <= due && !chapters.has(d.date))
  return { trip, chapters, changed, today, due: next?.date ?? null }
}

function opponents(trip: Journey, day: Day) {
  if (!day.kinds.length) return []
  return trip.bosses
    .filter((b) => {
      if (b.created > day.date || b.wins.has(day.date)) return false
      if (b.kind !== 'days' && !day.kinds.includes(b.kind === 'carry' ? 'golf' : b.kind)) return false
      return ![...b.wins].some(
        (date) => date < day.date && (b.kind !== 'days' || weekStart(date) === weekStart(day.date))
      )
    })
    .map((b) => b.name + ' · ' + b.title)
}

export async function diary(user: string, profile: Profile, now: Date, date?: string): Promise<Diary> {
  const { trip, chapters, changed, today, due } = await read(user, profile, now)
  const selected = trip.days.find((d) => d.date === date) ?? trip.days.at(-1) ?? null
  return {
    start: profile.start,
    owner: ownerKey(user),
    today,
    due,
    zone: profile.zone,
    selected,
    stats: trip.stats,
    xp: trip.xp,
    bosses: trip.bosses.map(({ name, title, detail, pct, done }) => ({ name, title, detail, pct, done })),
    days: trip.days.map(({ date, kinds, xp, wins, moment, photoId }) => ({
      date,
      kinds,
      xp,
      wins,
      moment,
      photoId,
      title: chapters.get(date)?.title,
    })),
    story: selected ? (chapters.get(selected.date)?.chapter ?? null) : null,
    changed: selected ? changed.has(selected.date) : false,
  }
}

// Serialize chapter creation per book, including cron and manual requests. Expired
// workers cannot publish over a newer lease or release another worker's lock.
// A finished chapter is replaced only with rewrite, which only the reader's own button sends.
export async function generate(user: string, profile: Profile, now: Date, date?: string, rewrite = false, automatic = false) {
  const db = await redis()
  const lock = key(user) + ':lock'
  const token = randomUUID()
  if (!(await db.set(lock, token, { NX: true, EX: 75 }))) return 'busy'
  try {
    const { trip, chapters, due } = await read(user, profile, now)
    const day = trip.days.find((d) => d.date === (date ?? due))
    if (!day || (chapters.has(day.date) && !rewrite)) return 'skip'
    // Real-life entries must not replace the last adventure's cliffhanger.
    const prior = trip.days
      .slice()
      .reverse()
      .find((d) => d.date < day.date && !isDaily(d) && chapters.has(d.date))
    const previous = prior ? chapters.get(prior.date) : undefined
    const dayFingerprint = fingerprint(day)
    if (automatic) {
      const raw = await db.hGet(key(user) + ':fail', day.date)
      const failure = raw ? (JSON.parse(raw) as DiaryFailure) : null
      if (diaryInBackoff(failure, dayFingerprint, now)) return 'backoff'
    }
    const photo = day.photoId ? await getPhoto(user, day.photoId) : undefined
    await takeAiCall(user, 'diary')
    let text
    try {
      text = await writeStory(day, opponents(trip, day), previous, photo)
    } catch (error) {
      // 只记真正付了费/解析失败的尝试；限额错误在 takeAiCall 已抛出，不进这里。
      const raw = await db.hGet(key(user) + ':fail', day.date).catch(() => null)
      const prev = raw ? (JSON.parse(raw) as DiaryFailure) : null
      const count = prev && prev.fingerprint === dayFingerprint ? prev.count + 1 : 1
      await db
        .hSet(key(user) + ':fail', day.date, JSON.stringify({ at: now.getTime(), fingerprint: dayFingerprint, count }))
        .catch(() => {})
      throw error
    }
    await db.hDel(key(user) + ':fail', day.date).catch(() => {})
    const chapter: Chapter = { ...text, fingerprint: dayFingerprint }
    const saved = await db.eval(
      'if redis.call("GET",KEYS[1]) ~= ARGV[1] then return 0 end redis.call("HSET",KEYS[2],ARGV[2],ARGV[3]) return 1',
      { keys: [lock, key(user) + ':book'], arguments: [token, day.date, JSON.stringify(chapter)] }
    )
    return saved ? 'written' : 'busy'
  } finally {
    await db.eval('if redis.call("GET",KEYS[1]) == ARGV[1] then return redis.call("DEL",KEYS[1]) end return 0', {
      keys: [lock],
      arguments: [token],
    })
  }
}

export async function runNight(user: string, now: Date) {
  const raw = await (await redis()).get(key(user) + ':profile')
  if (!raw) return 'skip'
  const profile: Profile = JSON.parse(raw)
  const { today, hour, due } = localTime(now, profile.zone)
  // Retry overnight, including after midnight for workouts logged after the first run.
  if (due < profile.start || (due !== today && hour >= 4)) return 'skip'
  return generate(user, profile, now, undefined, false, true)
}
