import { createHash, randomUUID } from 'node:crypto'
import { ownerKey } from '@/features/workout/lib/auth'
import { getGoals, getSettings, listUpTo, redis } from '@/features/workout/lib/storage'
import { weekStart } from '@/features/workout/lib/dates'
import { journey, localTime, type Chapter, type Day, type Diary, type Journey } from './journey'
import { normalizeChapter, writeStory } from './story'

const key = (user: string) => 'adventure:' + ownerKey(user)
type Profile = { zone: string; start: string }

export async function enroll(user: string, zone: string, now: Date) {
  const db = await redis()
  const profile = key(user) + ':profile'
  await db.set(profile, JSON.stringify({ zone, start: localTime(now, zone).today }), { NX: true })
  return JSON.parse((await db.get(profile))!) as Profile
}

function fingerprint(day: Day) {
  return createHash('sha256').update(JSON.stringify(day)).digest('hex')
}

async function read(user: string, profile: Profile, now: Date) {
  const { today, due } = localTime(now, profile.zone)
  const [rows, goals, settings, saved] = await Promise.all([
    listUpTo(user, today),
    getGoals(user),
    getSettings(user),
    (await redis()).hGetAll(key(user) + ':book'),
  ])
  const trip = journey(rows, goals, settings, today, profile.zone)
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
    owner: ownerKey(user),
    today,
    due,
    zone: profile.zone,
    selected,
    stats: trip.stats,
    xp: trip.xp,
    bosses: trip.bosses.map(({ name, title, detail, pct, done }) => ({ name, title, detail, pct, done })),
    days: trip.days.map(({ date, kinds, xp, wins }) => ({ date, kinds, xp, wins, title: chapters.get(date)?.title })),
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
    const previous = [...chapters].reverse().find(([when]) => when < day.date)?.[1]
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
