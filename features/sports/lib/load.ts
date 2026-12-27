import { getRounds } from '@/features/golf/lib/storage'
import type { Round } from '@/features/golf/lib/schema'
import { week as golfWeek } from '@/features/golf/lib/weather'
import { getConditions, type Conditions } from '@/features/ski/lib/conditions'
import { inSeason, SEASON_END, SEASON_START } from '@/features/ski/lib/pass'
import { getLog as getSki, type SkiLog } from '@/features/ski/lib/storage'
import { getLog as getSwing, type SwingLog } from '@/features/swing/lib/storage'
import { pickToday, type TodayPick } from '@/features/workout/lib/pick'
import type { Entry, Settings } from '@/features/workout/lib/schema'
import { DEFAULT_SETTINGS, getSettings, listEntries } from '@/features/workout/lib/storage'
import { COURSES } from '@/public/golf/courses.mjs'
import { byDate } from '@/public/golf/format.mjs'
import { change as swingChange, compareSwing, METRICS, show } from '@/public/swing/compare.mjs'
import { buildActivities, resolvePlans, swingMatches, type Activity, type LivePlan } from './activity'
import { addDays, dayIn, daysBetween, timeIn, weekday, weekStart } from './dates'
import { clubFacts, golfFacts, sideNote, type GolfFacts } from './golfAnalysis'
import { NO_WEATHER, suggestToday, type Context, type Course, type Today, type Weather } from './recommendations'
import { readBody, type Body } from './recovery'
import type { Checkin, Profile } from './schema'
import { getData, type SportsData } from './storage'

// 把几个 app 的记录读到一起。每次打开大约 6 条数据库命令：
// 自己的一格 1，健身记录 2（条目多时每 200 条多 1），健身设置 1，球场 1，滑雪 1，挥杆 1（最多 7）。

const HISTORY_DAYS = 120 // 健身记录往回看多久；球场日记和滑雪本来就是一次读完

export interface Everything {
  today: string
  now: string
  data: SportsData
  entries: Entry[]
  rounds: Round[]
  ski: SkiLog
  swing: SwingLog
  settings: Settings
  activities: Activity[]
  plans: LivePlan[]
  missing: string[] // 这次没读出来的，页面要说
}

/** 某一个 app 读不出来时别的照样用，但要说出来，不能当成没有记录。 */
export async function loadAll(user: string, clock = new Date(), fresh?: SportsData): Promise<Everything> {
  const data = fresh ?? (await getData(user))
  const today = dayIn(data.profile.timezone, clock)
  const missing: string[] = []
  const or = async <T>(name: string, work: Promise<T>, fallback: T): Promise<T> =>
    work.catch((error) => {
      console.error(`Sports: ${name} unreadable:`, error)
      missing.push(name)
      return fallback
    })
  const [entries, settings, rounds, ski, swing] = await Promise.all([
    or('健身记录', listEntries(user, addDays(today, -HISTORY_DAYS), addDays(today, 1)), [] as Entry[]),
    or('健身设置', getSettings(user), DEFAULT_SETTINGS),
    or('球场日记', getRounds(user), [] as Round[]),
    or('滑雪', getSki(user), { days: [], settings: { passPrice: 0, origin: '' } } as SkiLog),
    or('挥杆分析', getSwing(user), { sessions: [] } as SwingLog),
  ])
  return assemble({ today, now: timeIn(data.profile.timezone, clock), data, entries, rounds, ski, swing, settings, missing })
}

export function assemble(raw: Omit<Everything, 'activities' | 'plans'>): Everything {
  const activities = buildActivities({ entries: raw.entries, rounds: raw.rounds, ski: raw.ski.days, swings: raw.swing.sessions, links: raw.data.links, settings: raw.settings })
  return { ...raw, activities, plans: resolvePlans(raw.data.plans, activities) }
}

// ---- 天气 ----
const CITY = { lat: 47.6, lon: -122.33 }
const within = <T>(work: Promise<T>, ms: number): Promise<T | null> => {
  let timer: ReturnType<typeof setTimeout>
  return Promise.race([work, new Promise<null>((done) => (timer = setTimeout(() => done(null), ms)))])
    .catch((error) => {
      console.error('Sports weather failed:', error)
      return null
    })
    .finally(() => clearTimeout(timer))
}

const ROAD_FRESH_MIN = 6 * 60

export function readWeather(golf: Weather['golf'], golfPlace: string, cond: Conditions | null, zone: string, clock: Date): Weather {
  const road = cond?.road.ok ? cond.road : null
  const stamp = road?.updated ? new Date(road.updated) : null
  const age = stamp ? (clock.getTime() - stamp.getTime()) / 60_000 : Infinity
  const measured = cond?.measured.ok ? cond.measured : null
  // 测站停更几个小时的，不能当成今天的新雪
  const seen = measured ? (Date.parse(measured.observedAt.replace(' ', 'T') + ':00-08:00') || 0) : 0
  return {
    golf,
    golfPlace,
    snow: cond?.snow.ok ? cond.snow.days : null,
    newCm: measured && clock.getTime() - seen < 12 * 3600_000 ? measured.new24Cm : null,
    road,
    roadAt: stamp ? timeIn(zone, stamp) : null,
    roadOld: age > ROAD_FRESH_MIN,
  }
}

export async function loadWeather(all: Everything, course: Course | null, ms: number, clock = new Date()): Promise<Weather> {
  const spot = COURSES.find((c) => c.id === course?.id)
  const [golf, cond] = await Promise.all([within(golfWeek(spot ?? CITY), ms), inSeason(all.today) ? within(getConditions(all.today), ms) : Promise.resolve(null)])
  return readWeather(golf, spot?.city === 'Seattle' || !spot ? '西雅图' : spot.city, cond, all.data.profile.timezone, clock)
}

// ---- 建议要的上下文 ----
/** 常去的球场：自己填的优先，没填就用打得最多的那个。都没有就不说球场。 */
export function usualCourse(profile: Profile, rounds: Round[]): Course | null {
  const named = profile.golf.courses.map((id) => COURSES.find((c) => c.id === id)).find(Boolean)
  if (named) return named as Course
  const n = new Map<string, number>()
  for (const r of [...rounds].sort(byDate).slice(0, 30)) if (r.course) n.set(r.course, (n.get(r.course) ?? 0) + 1)
  const top = [...n.entries()].sort((a, b) => b[1] - a[1])[0]
  return ((top && COURSES.find((c) => c.id === top[0])) as Course | undefined) ?? null
}

export function contextOf(all: Everything, weather: Weather = NO_WEATHER): Context & { golf: GolfFacts; body: Body; checkin: Checkin | null } {
  const { today, now, data, entries, rounds, activities, plans, settings } = all
  const checkin = data.checkins.find((c) => c.date === today) ?? null
  const body = readBody(checkin, activities, today)
  const tomorrow = plans.some((p) => p.date === addDays(today, 1) && (p.kind === 'ski' || p.kind === 'golf_round') && (p.status === 'planned' || p.status === 'in_progress'))
  const noLegs = body.legsTired || !!body.legsUsed || tomorrow
  const gym: TodayPick = pickToday(entries, settings, today, { areas: noLegs ? ['腿'] : [], moves: data.profile.gym.avoid })
  return {
    today,
    now,
    profile: data.profile,
    body,
    checkin,
    activities,
    plans,
    feedback: data.feedback,
    golf: golfFacts(rounds, today, data.profile.golf.target),
    side: sideNote(clubFacts(entries.filter((e) => daysBetween(e.date, today) <= 60), '1号木', settings.distanceUnit)),
    gym,
    course: usualCourse(data.profile, rounds),
    weather,
  }
}

// ---- 最近进步：每项一行，没有数据就不出现 ----
export interface ProgressRow {
  id: 'golf' | 'swing' | 'ski' | 'gym' | 'climb'
  name: string
  what: string
  value: string
  note: string
  href: string
}

export function progressRows(all: Everything, golf: GolfFacts): ProgressRow[] {
  const { today, data, activities, swing, ski } = all
  const rows: ProgressRow[] = []
  if (golf.form) {
    const f = golf.form
    rows.push({ id: 'golf', name: '高尔夫', what: `最近 ${f.of} 场 ${f.holes} 洞平均`, value: String(f.average), note: f.diff === null ? '' : f.diff === 0 ? '和之前一样' : `比之前 ${f.wasOf} 场${f.diff < 0 ? '少' : '多'} ${Math.abs(f.diff)} 杆`, href: '/apps/golf#stats' })
  }
  const last = [...swing.sessions].sort((a, b) => b.date.localeCompare(a.date))[0]
  if (last) {
    const c = compareSwing(last, swing.sessions)
    const row = c.rows.find((r) => r.key === 'tempo') ?? c.rows[0]
    const m = row && METRICS.find((x) => x.key === row.key)
    if (row && m) rows.push({ id: 'swing', name: '挥杆', what: `${last.club}${m.name}（${row.of} 杆）`, value: show(m, row.now), note: swingChange(row), href: `/apps/swing#${last.id}` })
  }
  const season = ski.days.filter((d) => d.date >= SEASON_START && d.date <= SEASON_END)
  if (season.length || data.profile.ski.goalDays) rows.push({ id: 'ski', name: '滑雪', what: '这个雪季', value: `${season.length} 天`, note: data.profile.ski.goalDays ? `目标 ${data.profile.ski.goalDays} 天` : '', href: '/apps/ski' })
  const start = weekStart(today)
  const gym = activities.filter((a) => a.sport === 'gym')
  if (gym.length) rows.push({ id: 'gym', name: '健身', what: '这周', value: `${gym.filter((a) => a.date >= start).length} 次`, note: data.profile.gym.perWeek ? `目标 ${data.profile.gym.perWeek} 次` : '', href: '/apps/workout/progress' })
  return rows
}

// ---- 给页面的一份 ----
export interface WeekDay {
  date: string
  sports: { sport: Activity['sport']; done: boolean }[]
}
export interface Overview {
  today: Today
  weekday: number
  now: string
  next: LivePlan[] // 今天以后七天内定好的
  body: { checkin: Checkin | null; notes: string[]; ask: boolean }
  week: WeekDay[]
  activeDays: number
  progress: ProgressRow[]
  recent: Activity[]
  swingMatches: { swing: Activity; practice: Activity }[]
  gym: TodayPick | null
  setup: Profile['setup']
  empty: boolean
  missing: string[]
}

const PLAN_SPORT: Record<string, Activity['sport']> = { golf_practice: 'golf_practice', golf_round: 'golf_round', rest: 'recovery' }

export function overview(all: Everything, weather: Weather): Overview {
  const c = contextOf(all, weather)
  const start = weekStart(all.today)
  const week = Array.from({ length: 7 }, (_, i) => addDays(start, i)).map((date) => {
    const done = all.activities.filter((a) => a.date === date && !(a.sport === 'swing_analysis'))
    const mine = all.plans.filter((p) => p.date === date && p.kind !== 'rest')
    const left = mine.filter((p) => p.status === 'planned' || p.status === 'in_progress')
    const ticked = mine.filter((p) => p.status === 'completed' && !p.matched)
    return { date, sports: [...done.map((a) => ({ sport: a.sport, done: true })), ...ticked.map((p) => ({ sport: PLAN_SPORT[p.kind] ?? (p.kind as Activity['sport']), done: true })), ...left.map((p) => ({ sport: PLAN_SPORT[p.kind] ?? (p.kind as Activity['sport']), done: false }))] }
  })
  return {
    today: suggestToday(c),
    weekday: weekday(all.today),
    now: all.now,
    next: all.plans.filter((p) => p.date > all.today && p.date <= addDays(all.today, 7) && (p.status === 'planned' || p.status === 'in_progress')),
    body: { checkin: c.checkin, notes: c.body.notes, ask: all.data.profile.askBody },
    week,
    activeDays: week.filter((d) => d.sports.some((s) => s.done)).length,
    progress: progressRows(all, c.golf),
    recent: all.activities.filter((a) => a.date <= all.today && a.date > addDays(all.today, -30)),
    swingMatches: swingMatches(all.activities, all.data.links).slice(0, 3),
    gym: c.gym,
    setup: all.data.profile.setup,
    empty: all.activities.length === 0,
    missing: all.missing,
  }
}
