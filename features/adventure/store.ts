import { createHash, randomUUID } from 'node:crypto'
import { ownerKey } from '@/features/workout/lib/auth'
import { getGoals, getSettings, listUpTo, redis } from '@/features/workout/lib/storage'
import { weekStart } from '@/features/workout/lib/dates'
import { isDaily, journey, localTime, type Chapter, type Day, type Diary, type Journey } from './journey'
import { normalizeChapter, writeStory } from './story'

const key = (user: string) => 'adventure:' + ownerKey(user)
type Profile = { zone: string; start: string }

export async function enroll(user: string, zone: string, now: Date) {
  const db = await redis()
  const profile = key(user) + ':profile'
  await db.set(profile, JSON.stringify({ zone, start: localTime(now, zone).today }), { NX: true })
  return JSON.parse((await db.get(profile))!) as Profile
}

export async function saveMoment(user: string, date: string, moment: string, previous: string) {
  const db = await redis()
  // Do not overwrite another editor, or allow an in-flight generation to publish an old draft.
  return db.eval(
    `
    if redis.call("EXISTS",KEYS[3]) == 1 then return -1 end
    local old=redis.call("HGET",KEYS[1],ARGV[1]) or ""
    if old ~= ARGV[3] then return 0 end
    if old == ARGV[2] then return 1 end
    if ARGV[2] == "" then redis.call("HDEL",KEYS[1],ARGV[1])
    else redis.call("HSET",KEYS[1],ARGV[1],ARGV[2]) end
    redis.call("HDEL",KEYS[2],ARGV[1])
    return 1`,
    { keys: [key(user) + ':moments', key(user) + ':book', key(user) + ':lock'], arguments: [date, moment, previous] }
  )
}

function fingerprint(day: Day) {
  return createHash('sha256').update(JSON.stringify(day)).digest('hex')
}

async function read(user: string, profile: Profile, now: Date) {
  const { today, due } = localTime(now, profile.zone)
  const [rows, goals, settings, saved, moments] = await Promise.all([
    listUpTo(user, today),
    getGoals(user),
    getSettings(user),
    (await redis()).hGetAll(key(user) + ':book'),
    (await redis()).hGetAll(key(user) + ':moments'),
  ])
  const trip = journey(rows, goals, settings, today, profile.zone, moments)
  const chapters = new Map<string, Chapter>()
  for (const day of trip.days) {
    if (!saved[day.date]) continue
    const chapter: Chapter = JSON.parse(saved[day.date])
    if (chapter.fingerprint !== fingerprint(day)) continue
    // Repair older entries for both reading and continuation without rewriting Redis.
    chapter.chapter = normalizeChapter(chapter.chapter)
    chapters.set(day.date, chapter)
  }
  const next = trip.days.find((d) => d.date >= profile.start && d.date <= due && !chapters.has(d.date))
  return { trip, chapters, today, due: next?.date ?? null }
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
  const { trip, chapters, today, due } = await read(user, profile, now)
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
    days: trip.days.map(({ date, kinds, xp, wins, moment }) => ({
      date,
      kinds,
      xp,
      wins,
      moment,
      title: chapters.get(date)?.title,
    })),
    story: selected ? (chapters.get(selected.date)?.chapter ?? null) : null,
  }
}

// Serialize chapter creation per book, including cron and manual requests. Expired
// workers cannot publish over a newer lease or release another worker's lock.
export async function generate(user: string, profile: Profile, now: Date, date?: string) {
  const db = await redis()
  const lock = key(user) + ':lock'
  const token = randomUUID()
  if (!(await db.set(lock, token, { NX: true, EX: 75 }))) return 'busy'
  try {
    const { trip, chapters, due } = await read(user, profile, now)
    const day = trip.days.find((d) => d.date === (date ?? due))
    if (!day || chapters.has(day.date)) return 'skip'
    // Real-life entries must not replace the last adventure's cliffhanger.
    const prior = trip.days
      .slice()
      .reverse()
      .find((d) => d.date < day.date && !isDaily(d) && chapters.has(d.date))
    const previous = prior ? chapters.get(prior.date) : undefined
    const text = await writeStory(day, opponents(trip, day), previous)
    const chapter: Chapter = { ...text, fingerprint: fingerprint(day) }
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
  return generate(user, profile, now)
}
