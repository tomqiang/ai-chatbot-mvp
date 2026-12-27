import type { Round } from '@/features/golf/lib/schema'
import { AREAS } from '@/features/ski/lib/pass'
import type { SkiDay } from '@/features/ski/lib/storage'
import { SNOW } from '@/features/ski/lib/words'
import type { Session as SwingSession } from '@/features/swing/lib/storage'
import { isEasy, isSki } from '@/features/workout/lib/kind'
import { musclesFor } from '@/features/workout/lib/muscles'
import type { Entry, Settings } from '@/features/workout/lib/schema'
import { groupSessions } from '@/features/workout/lib/sessions'
import { daysBetween } from './dates'
import { confirmed, KIND_NAME, type Plan, type PlanKind, type PlanStatus, type SportType, type SwingLink } from './schema'

// 把四个 app 的记录排成一条线，一件事只算一次：
//   球场日记写进健身记录的那条、滑雪写进去的那条，都算在原来那场球、那天滑雪里。
//   挥杆数据没有时长，关联到练习以后就跟着那次练习走，不另算一次。
// 这里只存指向原记录的钥匙：golf:{日记 id}、ski:{日期}、swing:{挥杆 id}、wk:{健身条目 id}。

export interface Activity {
  key: string
  source: 'golf' | 'ski' | 'swing' | 'workout'
  sourceId: string
  sport: SportType
  date: string
  minutes: number | null // null = 没记
  title: string
  detail: string
  href: string
  aliases: string[] // 指向同一件事的其他钥匙
  linked: string[] // 关联的挥杆
  legs: boolean // 练到腿了
  felt?: number | null // 滑完自己记的腿部疲劳，1 到 5
  plan: string | null
}

export interface Sources {
  entries: Entry[]
  rounds: Pick<Round, 'id' | 'date' | 'name' | 'score' | 'holes' | 'minutes' | 'log'>[]
  ski: SkiDay[]
  swings: SwingSession[]
  links: SwingLink[]
  settings: Settings
}

const sum = (entries: Entry[]) => {
  const n = entries.reduce((a, e) => a + (e.minutes ?? 0), 0)
  return n > 0 ? n : null
}
const LEGS = ['quads', 'hamstrings', 'glutes', 'adductors', 'calves']
const LEG_WORDS = /腿|下肢|全身|臀|leg|glute/i

/** 哪几项算主要练腿：一半以上的组是练腿的动作，或者只写了「腿」。 */
export function trainsLegs(entries: Entry[], settings: Settings): boolean {
  let legs = 0
  let all = 0
  for (const e of entries) {
    if (e.sport !== 'gym') continue
    const n = e.gym.session ? 3 : e.gym.sets.length
    all += n
    if (e.gym.session ? LEG_WORDS.test(e.gym.exercise) : musclesFor(e.gym.exercise, settings)?.primary.some((m) => LEGS.includes(m))) legs += n
  }
  return legs > 0 && legs * 2 >= all
}

function fromWorkout(session: Entry[], settings: Settings): Activity {
  const first = session[0]
  const base = {
    key: `wk:${first.id}`,
    source: 'workout' as const,
    sourceId: first.id,
    date: first.date,
    minutes: sum(session),
    href: `/apps/workout/history?date=${first.date}`,
    aliases: session.slice(1).map((e) => `wk:${e.id}`),
    linked: [],
    legs: false,
    plan: null,
  }
  if (first.sport === 'climb') {
    const problems = session.flatMap((e) => (e.sport === 'climb' ? e.climb.problems : []))
    const sent = problems.filter((p) => p.sent).length
    return { ...base, sport: 'climbing', title: '抱石', detail: problems.length ? `${problems.length} 条线，完成 ${sent} 条` : '' }
  }
  if (first.sport === 'golf') {
    const round = session.find((e) => e.sport === 'golf' && e.golf.mode === 'round')
    if (round?.sport === 'golf' && round.golf.mode === 'round')
      return { ...base, sport: 'golf_round', title: round.golf.course ?? '下场打球', detail: [round.golf.holes && `${round.golf.holes} 洞`, round.golf.score && `${round.golf.score} 杆`].filter(Boolean).join('，') }
    const clubs = new Set<string>()
    let shots = 0
    let balls = 0
    for (const e of session) {
      if (e.sport !== 'golf') continue
      if (e.golf.mode === 'range') {
        clubs.add(e.golf.club)
        shots += e.golf.shots.length
      } else if (e.golf.mode === 'session') {
        balls += e.golf.balls ?? 0
        e.golf.clubs.forEach((c) => clubs.add(c))
      }
    }
    const n = Math.max(shots, balls)
    return { ...base, sport: 'golf_range', title: '高尔夫练习', detail: [n ? `${n} 球` : '', [...clubs].slice(0, 3).join('、')].filter(Boolean).join('，') }
  }
  if (isSki(first)) return { ...base, sport: 'ski', title: '滑雪', detail: first.note ?? '' }
  if (isEasy(first)) return { ...base, sport: 'recovery', title: first.sport === 'gym' ? first.gym.exercise : '轻松活动', detail: '' }
  const names = [...new Set(session.flatMap((e) => (e.sport === 'gym' ? [e.gym.exercise] : [])))]
  const sets = session.reduce((n, e) => n + (e.sport === 'gym' ? e.gym.sets.length : 0), 0)
  return { ...base, sport: 'gym', title: '健身', detail: [names.slice(0, 3).join('、') + (names.length > 3 ? ` 等 ${names.length} 个动作` : ''), sets ? `${sets} 组` : ''].filter(Boolean).join('，'), legs: trainsLegs(session, settings) }
}

/** 所有活动，新的在前。 */
export function buildActivities(s: Sources): Activity[] {
  const out: Activity[] = []
  const used = new Set<string>()
  const byId = new Map(s.entries.map((e) => [e.id, e]))

  for (const r of s.rounds) {
    const entry = r.log?.entry && !r.log.gone ? r.log.entry : null
    if (entry) used.add(entry)
    const there = entry ? byId.get(entry) : undefined
    out.push({
      key: `golf:${r.id}`,
      source: 'golf',
      sourceId: r.id,
      sport: 'golf_round',
      date: r.date,
      minutes: r.minutes ?? there?.minutes ?? null,
      title: r.name,
      detail: [r.holes && `${r.holes} 洞`, r.score && `${r.score} 杆`].filter(Boolean).join('，'),
      href: `/apps/golf#r/${r.id}`,
      aliases: entry ? [`wk:${entry}`] : [],
      linked: [],
      legs: false,
      plan: null,
    })
  }

  for (const d of s.ski) {
    // 同一天的滑雪只算一次：同步过去的那条，还有手打的「滑雪」，都并进来
    const same = s.entries.filter((e) => !used.has(e.id) && (e.id === d.workoutId || (isSki(e) && e.date === d.date)))
    same.forEach((e) => used.add(e.id))
    out.push({
      key: `ski:${d.date}`,
      source: 'ski',
      sourceId: d.date,
      sport: 'ski',
      date: d.date,
      minutes: d.minutes ?? sum(same),
      title: '滑雪',
      detail: [AREAS.find((a) => a.id === d.area)?.name ?? '', d.snow?.length ? d.snow.map((x) => SNOW[x]).join('、') : '', d.note].filter(Boolean).join('，'),
      href: `/apps/ski?day=${d.date}`,
      aliases: same.map((e) => `wk:${e.id}`),
      linked: [],
      legs: true,
      felt: d.legs ?? null,
      plan: null,
    })
  }

  const days = new Map<string, Entry[]>()
  for (const e of s.entries) if (!used.has(e.id)) days.set(e.date, [...(days.get(e.date) ?? []), e])
  for (const day of days.values()) {
    // 滑雪、拉伸和力量训练在健身记录里是同一种，先分开再按时间合成一次一次
    const ski = day.filter(isSki)
    const easy = day.filter(isEasy)
    const rest = day.filter((e) => !isSki(e) && !isEasy(e))
    if (ski.length) out.push({ ...fromWorkout(ski, s.settings), legs: true })
    if (easy.length) out.push(fromWorkout(easy, s.settings))
    for (const session of groupSessions(rest)) out.push(fromWorkout(session.entries, s.settings))
  }

  const find = finder(out)
  const link = new Map(s.links.map((l) => [l.swing, l]))
  for (const w of s.swings) {
    const to = link.get(w.id)?.to
    const host = to ? find(to) : undefined
    if (host) {
      host.linked.push(`swing:${w.id}`)
      continue
    }
    out.push({
      key: `swing:${w.id}`,
      source: 'swing',
      sourceId: w.id,
      sport: 'swing_analysis',
      date: w.date,
      minutes: null,
      title: '挥杆分析',
      detail: `${w.club}，${w.swings.length} 杆${w.note ? `，${w.note}` : ''}`,
      href: `/apps/swing#${w.id}`,
      aliases: [],
      linked: [],
      legs: false,
      plan: null,
    })
  }
  return out.sort((a, b) => b.date.localeCompare(a.date) || a.key.localeCompare(b.key))
}

/** 按钥匙找活动，旧钥匙（并进来以前的）也认。 */
export function finder(list: Activity[]): (key: string) => Activity | undefined {
  const map = new Map<string, Activity>()
  for (const a of list) for (const key of [a.key, ...a.aliases]) if (!map.has(key)) map.set(key, a)
  return (key) => map.get(key)
}

// ---- 计划对上记录 ----
export const COUNTS_FOR: Record<PlanKind, SportType[]> = {
  gym: ['gym'],
  golf_round: ['golf_round'],
  golf_practice: ['golf_range', 'golf_practice'],
  swing_analysis: ['swing_analysis'],
  ski: ['ski'],
  climbing: ['climbing'],
  recovery: ['recovery'],
  rest: [],
  custom: [],
}

export interface LivePlan extends Plan {
  matched: Activity | null
  lost: boolean // 对上过的那条记录后来删了
  auto: boolean // 是按日期自动对上的，不是用户点的
}

/**
 * 每次读的时候现算，不写回去：
 *   用户点过「就是这条」的，跟着那条走；那条删了，计划回到没完成。
 *   没点过的，同一天同一种运动刚好只有一条没被占的记录，就算完成。两条都像就不猜。
 */
export function resolvePlans(plans: Plan[], activities: Activity[]): LivePlan[] {
  const find = finder(activities)
  const taken = new Set<string>()
  const out = plans.map((p): LivePlan => {
    const hit = p.activity ? find(p.activity) : undefined
    if (hit) taken.add(hit.key)
    const lost = !!p.activity && !hit
    return { ...p, matched: hit ?? null, lost, auto: false, status: lost && p.status === 'completed' ? 'planned' : p.status }
  })
  const free = (p: LivePlan) => p.status === 'planned' || p.status === 'in_progress'
  for (const p of out) {
    if (!free(p) || p.matched) continue
    const like = activities.filter((a) => a.date === p.date && COUNTS_FOR[p.kind].includes(a.sport) && !taken.has(a.key) && !p.unlinked.some((k) => k === a.key || a.aliases.includes(k)))
    const rivals = out.filter((q) => q !== p && q.date === p.date && q.kind === p.kind && free(q) && !q.matched)
    if (like.length !== 1 || rivals.length) continue
    taken.add(like[0].key)
    Object.assign(p, { matched: like[0], auto: true, status: 'completed' as PlanStatus })
  }
  for (const p of out)
    if (p.matched) {
      p.matched.plan = p.id
      if (p.kind === 'golf_practice' && p.matched.sport === 'golf_range') p.matched.sport = 'golf_practice'
    }
  return out
}

/** 同一天、时间撞上的计划。没写开始时间的不算撞。 */
export function overlaps(a: Pick<Plan, 'date' | 'start' | 'minutes'>, b: Pick<Plan, 'date' | 'start' | 'minutes'>): boolean {
  if (a.date !== b.date || !a.start || !b.start) return false
  const at = (p: Pick<Plan, 'start' | 'minutes'>) => {
    const [h, m] = p.start!.split(':').map(Number)
    return [h * 60 + m, h * 60 + m + (p.minutes ?? 60)]
  }
  const [a0, a1] = at(a)
  const [b0, b1] = at(b)
  return a0 < b1 && b0 < a1
}

export const conflicts = (plan: Pick<Plan, 'id' | 'date' | 'start' | 'minutes'>, plans: Plan[]) => plans.filter((p) => p.id !== plan.id && confirmed(p) && overlaps(plan, p))

// ---- 挥杆该归哪次练习 ----
const CLUB_IN_LOG: Record<string, string[]> = { 一号木: ['1号木'], 球道木: ['3号木', '5号木'], 挖起杆: ['A杆', 'S杆', 'L杆'] }
/** 挥杆分析里的球杆名字，对到健身记录里的。 */
export const clubInLog = (club: string) => CLUB_IN_LOG[club] ?? [club]

/** 还没关联的挥杆，和同一天可能的练习。只有一条像的才建议，也只是建议。 */
export function swingMatches(activities: Activity[], links: SwingLink[]): { swing: Activity; practice: Activity }[] {
  const said = new Set(links.map((l) => l.swing))
  return activities
    .filter((a) => a.sport === 'swing_analysis' && !said.has(a.sourceId))
    .flatMap((swing) => {
      const near = activities.filter((a) => a.date === swing.date && (a.sport === 'golf_range' || a.sport === 'golf_practice'))
      return near.length === 1 ? [{ swing, practice: near[0] }] : []
    })
}

export const activityName = (a: Activity) => (a.sport === 'golf_round' ? a.title : KIND_NAME[a.sport])

/** 最近 n 天里的活动，休息和挥杆分析不算练。 */
export const recent = (list: Activity[], today: string, days: number) =>
  list.filter((a) => a.sport !== 'swing_analysis' && daysBetween(a.date, today) >= 0 && daysBetween(a.date, today) < days)

/** 到今天（或昨天）为止连着动了几天。 */
export function streak(list: Activity[], today: string): number {
  const days = new Set(list.filter((a) => a.sport !== 'swing_analysis' && a.sport !== 'recovery').map((a) => daysBetween(a.date, today)))
  let n = 0
  for (let i = days.has(0) ? 0 : 1; days.has(i); i++) n++
  return n
}
