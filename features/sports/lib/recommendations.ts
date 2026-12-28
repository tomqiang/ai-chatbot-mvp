import { golfGrade, type Day } from '@/features/golf/lib/weather'
import type { RoadReport } from '@/features/ski/lib/conditions'
import { AREAS, inSeason, planDay } from '@/features/ski/lib/pass'
import { rankWeek, type SnowDayLite } from '@/features/ski/lib/rank'
import type { TodayPick } from '@/features/workout/lib/pick'
import { lastTee, money, sky, wet } from '@/public/golf/format.mjs'
import { FOCUS } from '@/public/golf/review.mjs'
import { COUNTS_FOR, type Activity, type LivePlan } from './activity'
import { addDays, daysBetween, duration, relativeDay, toMinutes, toTime, weekday, weekStart } from './dates'
import type { FocusId, GolfFacts } from './golfAnalysis'
import type { Body } from './recovery'
import { REASON_NAME, type Family, type Feedback, type PlanKind, type Profile } from './schema'

// 今天（或某一天）做什么。全是写死的规则，没有 AI：
//   先排除做不了的（没开门、雪票用不上、天黑前打不完、时间不够、和已定的计划撞），再按偏好和最近的记录排先后。
//   没有的数据就写没有，不猜。分数只用来排先后，页面上只给理由。

export interface Course {
  id: string
  name: string
  holes: number
  fee?: { weekday?: number | null; weekend?: number | null } | null
}

export interface Weather {
  golf: Day[] | null // null = 没拿到
  golfPlace: string
  snow: SnowDayLite[] | null
  newCm: number | null // 测站实测的 24 小时新雪
  road: RoadReport | null
  roadAt: string | null // 'HH:MM'，路况是几点的
  roadOld: boolean // 超过 6 小时，或者没写时间
}
export const NO_WEATHER: Weather = { golf: null, golfPlace: '西雅图', snow: null, newCm: null, road: null, roadAt: null, roadOld: true }

export interface Context {
  today: string
  now: string
  profile: Profile
  body: Body
  activities: Activity[]
  plans: LivePlan[]
  feedback: Feedback[]
  golf: GolfFacts
  side: string | null // 开球方向那句
  gym: TodayPick | null
  course: Course | null // 常去的球场
  weather: Weather
}

export interface Option {
  id: string
  kind: PlanKind
  title: string
  sub: string // 在哪、几点
  minutes: number | null
  start: string | null
  // 9 点到 21 点那条线：能用的一段
  window: { from: string; until: string; label: string } | null
  focus: string
  focusId: FocusId | null
  reasons: string[]
  unknown: string[] // 没拿到、要自己确认的
  course: string | null
  holes: 9 | 18 | null
  area: (typeof AREAS)[number]['id'] | null
  score: number
}
export interface RuledOut {
  id: string
  kind: PlanKind
  title: string
  why: string
  said: boolean // 是用户自己说不去的，可以撤回
}
export interface DayOptions {
  date: string
  options: Option[]
  out: RuledOut[]
}

const FAMILY: Partial<Record<PlanKind, Family>> = { gym: 'gym', golf_round: 'golf', golf_practice: 'golf', swing_analysis: 'golf', ski: 'ski', climbing: 'climb' }
const NEED = { golf18: 255, golf9: 130, ski: 180, climbing: 45, gym: 20, golf_practice: 15, recovery: 10 } // 至少要这么多分钟
const DRIVE_SKI = 60 // 来回各一小时左右，这里只算去程，和滑雪页一样

const minutesOr = (n: number | null, max: number | null) => (n === null ? max : max === null ? n : Math.min(n, max))

/** 某一天能做什么。date 是今天时才看现在几点、身体状态和今天的反馈。 */
export function dayOptions(c: Context, date: string): DayOptions {
  const isToday = date === c.today
  const p = c.profile
  const options: Option[] = []
  const out: RuledOut[] = []
  const w = weekday(date)
  const weekend = w === 0 || w === 6
  const free = isToday ? (c.body.checkin?.minutes ?? null) : null // 今天自己填的时间，是硬的
  const usual = p.minutes // 平时一次多久，只用来定默认时长
  const offDay = p.days.length > 0 && !p.days.includes(w)
  const doneToday = isToday ? [...c.activities.filter((a) => a.date === date && a.sport !== 'swing_analysis'), ...c.plans.filter((x) => x.date === date && x.status === 'completed' && !x.matched)] : []
  const next = c.plans.filter((x) => x.date === addDays(date, 1) && (x.status === 'planned' || x.status === 'in_progress'))
  const nextBig = next.find((x) => x.kind === 'ski' || x.kind === 'golf_round')
  const week = weekStart(date)
  const inWeek = (kind: PlanKind) =>
    c.activities.filter((a) => COUNTS_FOR[kind].includes(a.sport) && a.date >= week && a.date <= addDays(week, 6)).length +
    c.plans.filter((x) => x.kind === kind && x.date >= week && x.date <= addDays(week, 6) && x.date !== date && (x.status === 'planned' || x.status === 'in_progress')).length

  /** 很看重的、好久没练的排前面。从来没记过、也没说看重的往后放。 */
  function base(kind: PlanKind): number {
    const family = FAMILY[kind]
    if (!family) return 0
    const at = p.priorities.indexOf(family)
    let score = p.priorities.length ? (at < 0 ? 4 : [24, 17, 11, 6][at]) : 14
    const last = c.activities.find((a) => COUNTS_FOR[kind].includes(a.sport) && a.date < date)
    score += last ? Math.min(10, daysBetween(last.date, date)) : at >= 0 ? 6 : -10
    for (const f of c.feedback) {
      if (f.kind !== kind) continue
      const ago = daysBetween(f.date, c.today)
      if (f.action === 'dismiss' && f.reason === 'dislike' && ago <= 14) score -= 12
    }
    // 上次照着建议去了的加一点，加进计划又跳过的减一点
    let habit = 0
    for (const x of c.plans)
      if (x.kind === kind && x.origin === 'coach' && x.date < c.today && daysBetween(x.date, c.today) <= 30) habit += x.status === 'completed' ? 1 : x.status === 'skipped' ? -1 : 0
    score += Math.max(-3, Math.min(3, habit))
    if (offDay) score -= 15
    if (doneToday.length) score -= 25
    return score
  }
  const rule = (id: string, kind: PlanKind, title: string, why: string, said = false) => void out.push({ id, kind, title, why, said })
  const short = (need: number) => (free !== null && free < need ? `你填了今天只有 ${duration(free)}` : null)
  const make = (o: Partial<Option> & Pick<Option, 'id' | 'kind' | 'title' | 'score'>): Option => ({ sub: '', minutes: null, start: null, window: null, focus: '', focusId: null, reasons: [], unknown: [], course: null, holes: null, area: null, ...o })

  // ---- 高尔夫 ----
  const sky1 = c.weather.golf?.find((d) => d.date === date) ?? null
  const grade = sky1 ? golfGrade(sky1) : null
  const skyText = sky1 ? `${c.weather.golfPlace}${sky(sky1.code)[1]}，${sky1.lo} 到 ${sky1.hi} 度，${wet(sky1, '基本不下雨')}` : ''
  const chance = c.golf.chances[0] ?? null
  const cost = c.course?.fee ? (weekend ? (c.course.fee.weekend ?? c.course.fee.weekday) : c.course.fee.weekday) : null
  const tooDear = p.golf.budget !== null && cost != null && cost > p.golf.budget

  for (const holes of [18, 9] as const) {
    const id = `golf-${holes}`
    const title = `去打 ${holes} 洞`
    if (c.course && c.course.holes === 9 && holes === 18) continue
    const why = short(holes === 18 ? NEED.golf18 : NEED.golf9)
    if (why) {
      rule(id, 'golf_round', title, why)
      continue
    }
    if (grade === 0 && sky1) {
      rule(id, 'golf_round', title, sky1.rain >= 6 || sky1.snow >= 1 ? wet(sky1) : sky1.wind >= 45 ? `风 ${sky1.wind} 公里` : `最高只有 ${sky1.hi} 度`)
      continue
    }
    const tee = sky1?.sunset ? lastTee(sky1.sunset, holes) : null
    const earliest = isToday ? Math.max(8 * 60, toMinutes(c.now) + 45) : 8 * 60
    if (tee && toMinutes(tee) < earliest) {
      rule(id, 'golf_round', title, `${sky1!.sunset} 日落，${isToday ? '现在去' : ''}打不完`)
      continue
    }
    // 不知道日落时，下午两点以后就不再建议今天去打
    if (!tee && isToday && toMinutes(c.now) > (holes === 18 ? 11 : 13) * 60) {
      rule(id, 'golf_round', title, '没拿到日落时间，怕天黑前打不完')
      continue
    }
    let score = base('golf_round') + (weekend ? 8 : -6) + (grade === 2 ? 16 : grade === 1 ? -4 : -8) + (holes === 18 ? 2 : 0)
    if (p.golf.roundsPerWeek !== null && inWeek('golf_round') >= p.golf.roundsPerWeek) score -= 18
    if (p.outdoors === 'indoor') score -= 14
    if (isToday && c.body.legsTired) score -= holes === 18 ? 16 : 8
    if (tooDear) score -= 20
    // 时间宽裕才推 18 洞
    if (holes === 18 && usual !== null && usual < NEED.golf18 && !weekend) score -= 12
    const reasons = [skyText ? `${skyText}。` : '', c.golf.form ? `最近 ${c.golf.form.of} 场 ${c.golf.form.holes} 洞平均 ${c.golf.form.average} 杆。` : '', chance ? `这次留意${chance.title}：${chance.fact}` : ''].filter(Boolean)
    options.push(
      make({
        id,
        kind: 'golf_round',
        title,
        sub: [c.course?.name, tee ? `最晚 ${tee} 开球` : ''].filter(Boolean).join('，'),
        minutes: holes === 18 ? NEED.golf18 : NEED.golf9,
        window: tee ? { from: toTime(earliest), until: sky1!.sunset, label: `最晚 ${tee} 开球` } : null,
        reasons,
        unknown: [...(sky1 ? [] : ['天气没拿到，去之前看一眼。']), '有没有空的开球时间要自己订。', ...(tooDear ? [`${c.course!.name} 标价 ${money(cost!)}，比你填的预算高。`] : [])],
        course: c.course?.id ?? null,
        holes,
        focus: chance ? chance.title : '',
        focusId: chance?.id ?? null,
        score,
      })
    )
  }

  {
    const why = short(NEED.golf_practice)
    if (why) rule('practice', 'golf_practice', '练高尔夫', why)
    else {
      const wanted = p.golf.improve[0] ?? null
      const focusId: FocusId | null = wanted ?? chance?.id ?? (c.side ? 'driver' : null)
      const evidence = c.golf.chances.find((x) => x.id === focusId)
      const fresh = c.golf.last && daysBetween(c.golf.last.date, c.today) <= 21
      let score = base('golf_practice') + (evidence && fresh ? 12 : evidence || c.side ? 6 : 0)
      if (p.golf.practicePerWeek !== null) score += inWeek('golf_practice') >= p.golf.practicePerWeek ? -18 : 6
      if (grade === 0) score -= 6
      const rounds = evidence ? (evidence.rounds > 1 ? `最近 ${evidence.rounds} 场有记分卡的球里，${evidence.fact}` : `最近一场有记分卡的球，${evidence.fact.replace(/^这场 /, '有 ')}`) : ''
      options.push(
        make({
          id: 'practice',
          kind: 'golf_practice',
          title: focusId ? `练${FOCUS[focusId]}` : '去练习场',
          sub: p.golf.ranges,
          minutes: minutesOr(p.golf.practiceMinutes ?? usual ?? 45, free),
          reasons: [rounds, focusId === 'driver' && c.side ? c.side : '', wanted && !evidence ? '这是你自己填的想改进的地方。' : '', !focusId ? '还没有带记分卡的球，练完下场记一张，就能看出该练哪项。' : '', grade === 0 && !p.golf.indoor ? '外面天气不好，找有棚的练习场，或者在家练推杆。' : ''].filter(Boolean),
          focus: focusId ? FOCUS[focusId] : '',
          focusId,
          score,
        })
      )
    }
  }

  // ---- 滑雪 ----
  if (inSeason(date)) {
    const plan = planDay(date)
    const at = daysBetween(c.today, date)
    const ranked = at < 7 ? rankWeek(c.today, c.now, c.weather.snow ?? [], c.weather.newCm)[at] : null
    const why = short(NEED.ski)
    const road = isToday ? c.weather.road : null
    if (plan.status === 'closed') rule('ski', 'ski', '去滑雪', '哪个区都不开')
    else if (plan.status === 'nopass') rule('ski', 'ski', '去滑雪', '雪票这天用不上')
    else if (ranked && ranked.score < 0) rule('ski', 'ski', '去滑雪', ranked.reasons[0])
    else if (why) rule('ski', 'ski', '去滑雪', why)
    else if (road?.level === 'closed') rule('ski', 'ski', '去滑雪', `I-90 山口封路（WSDOT ${c.weather.roadAt ?? ''}）`)
    else {
      // 今天去的话，赶到以后还能滑满一小时的区才算；喜欢的区关得早，就换还开着的
      const arrive = isToday ? toMinutes(c.now) + DRIVE_SKI : 0
      const open = plan.areas.filter((a) => a.passOk)
      const inTime = open.filter((a) => toMinutes(a.until) - Math.max(arrive, toMinutes(a.passFrom)) >= 60)
      const usable = inTime.length ? inTime : open
      const likes = [...p.ski.areas, ...c.activities.filter((a) => a.sport === 'ski').map((a) => AREAS.find((x) => a.detail.startsWith(x.name))?.id)]
      const long = [...usable].sort((a, b) => toMinutes(b.until) - toMinutes(b.passFrom) - (toMinutes(a.until) - toMinutes(a.passFrom)))
      const area = usable.find((a) => a.area.id === likes.find((id) => usable.some((u) => u.area.id === id))) ?? long[0]
      const from = toTime(Math.max(toMinutes(area.passFrom), arrive))
      const hours = (toMinutes(area.until) - toMinutes(from)) / 60
      const snow = ranked?.freshCm ?? null
      const day = c.weather.snow?.find((d) => d.date === date) ?? null
      let score = base('ski') + (ranked ? ranked.score * 0.35 : 10)
      if (isToday && c.body.legsTired) score -= 30
      else if (isToday && c.body.legsUsed) score -= 8
      if (road?.myCar.level === 'chains') score -= 15
      if (p.outdoors === 'indoor') score -= 14
      if (hours < 1) rule('ski', 'ski', '去滑雪', `${area.area.name} ${area.until} 就关了，来不及`)
      else
        options.push(
          make({
            id: 'ski',
            kind: 'ski',
            title: toMinutes(from) >= 18 * 60 ? '晚上去滑雪' : toMinutes(from) >= 12 * 60 ? '下午去滑雪' : '去滑雪',
            sub: `${area.area.name}，${from} 到 ${area.until}`,
            minutes: Math.round(minutesOr(minutesOr(Math.round((hours * 60) / 15) * 15, p.ski.minutes ?? 300), free === null ? null : free - DRIVE_SKI)!),
            start: from,
            window: { from, until: area.until, label: toMinutes(from) > toMinutes(area.passFrom) ? `现在出发，${from} 到` : plan.peak ? '15:00 雪票可用' : '雪票可用' },
            reasons: [
              snow !== null && snow >= 1 ? `${isToday && c.weather.newCm !== null ? '新雪（测站实测加今天预报）' : '预报新雪'}约 ${Math.round(snow)} cm。` : day ? '没有什么新雪。' : '',
              plan.peak ? `今天是高峰日，雪票下午 3 点起能用，${area.area.short} 开到 ${area.until}。`.replace('今天', isToday ? '今天' : '这天') : `雪票全天能用，${area.area.short} 开到 ${area.until}。`,
              day?.maxC != null && day.maxC >= 3 ? `山口最高 ${day.maxC} 度，可能下雨或者雪湿重。` : '',
              road && !c.weather.roadOld ? `I-90（${c.weather.roadAt} 的路况）：${road.myCar.title}。` : '',
            ].filter(Boolean),
            unknown: [...(c.weather.snow ? [] : ['降雪预报没拿到。']), ...(isToday ? (road && !c.weather.roadOld ? ['出发前再看一次路况和雪场公告。'] : ['I-90 现在的路况没拿到，出发前一定先看。']) : ['当天的路况和开放区域要到时候再看。'])],
            area: area.area.id,
            score,
          })
        )
    }
  }

  // ---- 健身 ----
  {
    const why = short(NEED.gym)
    const skipLegs = (isToday && (c.body.legsTired || !!c.body.legsUsed)) || !!nextBig
    if (why) rule('gym', 'gym', '健身', why)
    else {
      const areas = isToday && c.gym?.moves.length ? c.gym.areas : []
      let score = base('gym') + 4
      if (p.gym.perWeek !== null) score += inWeek('gym') >= p.gym.perWeek ? -18 : 6
      if (isToday && c.body.armsTired) score -= 16
      const n = inWeek('gym')
      const thisWeek = weekStart(date) === weekStart(c.today)
      options.push(
        make({
          id: 'gym',
          kind: 'gym',
          title: areas.length ? `练${areas.map((a) => a.name).join('和')}` : '去健身',
          minutes: minutesOr(p.gym.minutes ?? usual ?? 60, free),
          reasons: [
            areas.length && thisWeek ? (areas.every((a) => a.sets === 0) ? `这周还没练过${areas.map((a) => a.name).join('和')}。` : `这周${areas.map((a) => `${a.name} ${a.sets} 组`).join('、')}，练得最少。`) : '',
            skipLegs ? (nextBig ? `${relativeDay(nextBig.date, c.today)}安排了${nextBig.title}，先不练腿。` : c.body.legsTired ? '你说腿累，先不练腿。' : `${c.body.legsUsed}，先不练腿。`) : '',
            p.gym.perWeek !== null ? `${thisWeek ? '这' : '那'}周健身 ${n} 次，目标 ${p.gym.perWeek} 次。` : '',
          ].filter(Boolean),
          score,
        })
      )
    }
  }

  // ---- 抱石 ---- 记过或者说看重才提
  if (c.activities.some((a) => a.sport === 'climbing') || p.priorities.includes('climb')) {
    const why = short(NEED.climbing)
    const last = c.activities.find((a) => a.sport === 'climbing' && a.date < date)
    if (why) rule('climb', 'climbing', '抱石', why)
    else
      options.push(
        make({
          id: 'climb',
          kind: 'climbing',
          title: '去抱石',
          minutes: minutesOr(usual ? Math.max(60, usual) : 90, free),
          reasons: last ? [`上次抱石是${relativeDay(last.date, c.today)}${last.detail ? `，${last.detail}` : ''}。`] : [],
          score: base('climbing') - (isToday && c.body.armsTired ? 20 : 0),
        })
      )
  }

  // ---- 轻松活动和休息 ----
  const load = isToday ? c.body.notes : []
  const heavy = isToday && c.body.tired
  options.push(
    make({ id: 'easy', kind: 'recovery', title: '轻松活动一下', sub: '散步、拉伸，或者骑一会儿车', minutes: minutesOr(30, free), reasons: load, score: 4 + (heavy ? 40 : 0) + (isToday && c.body.streak >= 4 ? 14 : 0) + (doneToday.length ? 12 : 0) + (free !== null && free < 20 ? 10 : 0) }),
    make({ id: 'rest', kind: 'rest', title: '今天休息'.replace('今天', isToday ? '今天' : '这天'), reasons: load, score: (heavy ? 30 : 0) + (isToday && c.body.streak >= 5 ? 18 : 0) + (offDay ? 26 : 0) + (doneToday.length ? 24 : 0) })
  )

  // ---- 说过不行的、疼的 ----
  let kept = options
  if (isToday) {
    if (c.body.pain) {
      // 疼就不排训练，也不教怎么练
      for (const o of kept) if (o.kind !== 'rest') rule(o.id, o.kind, o.title, '你填了有地方疼')
      kept = kept.filter((o) => o.kind === 'rest').map((o) => ({ ...o, reasons: ['你填了有地方疼，今天不安排训练。', '一直疼或者更疼的话，去看医生。'] }))
    }
    const no = new Map(c.feedback.filter((f) => f.date === date && f.action === 'dismiss').map((f) => [f.kind, f.reason]))
    for (const o of kept) if (no.has(o.kind) && o.kind !== 'rest') rule(o.id, o.kind, o.title, `你说过${no.get(o.kind) ? REASON_NAME[no.get(o.kind)!] : '今天不想'}`, true)
    kept = kept.filter((o) => !no.has(o.kind) || o.kind === 'rest')
  }
  return { date, options: kept.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id)), out }
}

export interface Today {
  date: string
  planned: LivePlan[] // 今天已经排好的
  done: Activity[] // 今天已经记下的
  finished: LivePlan[] // 自己点了完成、但没有对应记录的（比如拉伸）
  options: Option[]
  out: RuledOut[]
}

/** 今天的建议。已经有定好的计划时，页面先说计划，建议放在后面。 */
export function suggestToday(c: Context): Today {
  const { options, out } = dayOptions(c, c.today)
  const planned = c.plans.filter((p) => p.date === c.today && (p.status === 'planned' || p.status === 'in_progress'))
  const kinds = new Set(planned.map((p) => p.kind))
  return { date: c.today, planned, done: c.activities.filter((a) => a.date === c.today), finished: c.plans.filter((p) => p.date === c.today && p.status === 'completed' && !p.matched), options: options.filter((o) => !kinds.has(o.kind)), out }
}
