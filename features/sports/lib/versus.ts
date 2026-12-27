import { golfGrade } from '@/features/golf/lib/weather'
import { inSeason, planDay } from '@/features/ski/lib/pass'
import { sky, wet } from '@/public/golf/format.mjs'
import { addDays, daysBetween, duration, relativeDay, weekday } from './dates'
import { FAMILY_NAME, type PlanKind } from './names'
import { dayOptions, type Context, type Option } from './recommendations'

// 这天滑雪还是打球。先看能不能去，再把两边的事实摆出来，最后说倾向哪边、为什么。选哪个由用户定。

export interface Side {
  kind: 'ski' | 'golf_round'
  can: boolean
  why: string // 去不了的原因
  facts: { name: string; value: string }[]
  confirm: string[] // 要自己确认的
  option: Option | null
}
export interface Versus {
  date: string
  ski: Side
  golf: Side
  pick: 'ski' | 'golf_round' | null // null = 差不多，或者两边都去不了
  verdict: string
  reasons: string[]
  planned: { id: string; kind: PlanKind; title: string }[]
  others: Option[]
}

export function versus(c: Context, date: string): Versus {
  const { options, out } = dayOptions(c, date)
  const best = (kind: PlanKind) => options.find((o) => o.kind === kind) ?? null
  const ruled = (kind: PlanKind) => out.find((o) => o.kind === kind)?.why ?? ''
  const w = c.weather
  const gone = date !== c.today && daysBetween(c.today, date) > 6

  const s = best('ski')
  const pass = inSeason(date) ? planDay(date) : null
  const snow = w.snow?.find((d) => d.date === date) ?? null
  const eve = w.snow?.find((d) => d.date === addDays(date, -1))?.snowCm ?? (date === c.today ? w.newCm : null)
  const fresh = snow ? Math.round((snow.snowCm + (eve ?? 0)) * 10) / 10 : null
  const ski: Side = {
    kind: 'ski',
    can: !!s,
    why: s ? '' : !pass ? '不在雪季里' : ruled('ski') || '这天去不了',
    facts: [
      { name: '新雪', value: fresh === null ? '预报没拿到' : fresh < 1 ? '基本没有' : `约 ${Math.round(fresh)} cm（预报）` },
      { name: '山口气温', value: snow?.maxC != null ? `${snow.minC ?? '没有'} 到 ${snow.maxC} 度` : '没拿到' },
      { name: '雪票', value: !pass || pass.status === 'closed' ? '不开门' : pass.status === 'nopass' ? '用不上' : pass.peak ? '15:00 起能用' : '全天能用' },
      ...(s ? [{ name: '能滑', value: `${s.window!.from} 到 ${s.window!.until}` }, { name: '大概滑', value: duration(s.minutes!) }] : []),
    ],
    confirm: s?.unknown ?? [],
    option: s,
  }

  const g = best('golf_round')
  const day = w.golf?.find((d) => d.date === date) ?? null
  const grade = day ? golfGrade(day) : null
  const fee = c.course?.fee ? ([0, 6].includes(weekday(date)) ? (c.course.fee.weekend ?? c.course.fee.weekday) : c.course.fee.weekday) : null
  const golf: Side = {
    kind: 'golf_round',
    can: !!g,
    why: g ? '' : ruled('golf_round') || '这天去不了',
    facts: [
      { name: '天气', value: day ? `${sky(day.code)[1]}，${wet(day, '基本不下雨')}` : '没拿到' },
      { name: '气温', value: day ? `${day.lo} 到 ${day.hi} 度` : '没拿到' },
      ...(day ? [{ name: '风', value: `${day.wind} 公里` }] : []),
      ...(day?.sunset ? [{ name: '日落', value: day.sunset }] : []),
      ...(g ? [{ name: '来得及打', value: `${g.holes} 洞` }, { name: '大概要', value: duration(g.minutes!) }] : []),
      ...(g && c.course && fee != null ? [{ name: c.course.name, value: `标价 $${fee}` }] : []),
    ],
    confirm: g?.unknown ?? [],
    option: g,
  }

  const reasons: string[] = []
  let pick: Versus['pick'] = null
  if (s && !g) {
    pick = 'ski'
    reasons.push(`打球不行：${golf.why}。`)
  } else if (g && !s) {
    pick = 'golf_round'
    reasons.push(`滑雪不行：${ski.why}。`)
  } else if (s && g && Math.abs(s.score - g.score) >= 5) pick = s.score > g.score ? 'ski' : 'golf_round'
  if (pick === 'ski') {
    if (fresh !== null && fresh >= 3) reasons.push(`预报新雪约 ${Math.round(fresh)} cm。`)
    if (grade === 1) reasons.push('打球的天气一般。')
    if (pass && !pass.peak) reasons.push('雪票全天能用。')
  }
  if (pick === 'golf_round') {
    if (grade === 2) reasons.push('打球的天气不错。')
    if (s && fresh !== null && fresh < 1) reasons.push('山上没有什么新雪。')
    if (s && snow?.maxC != null && snow.maxC >= 3) reasons.push(`山口最高 ${snow.maxC} 度，雪可能湿重。`)
    if (s && pass?.peak) reasons.push('那天是高峰日，雪票下午 3 点才能用。')
  }
  if (pick && s && g) {
    const [mine, other] = pick === 'ski' ? (['ski', 'golf'] as const) : (['golf', 'ski'] as const)
    const [a, b] = [c.profile.priorities.indexOf(mine), c.profile.priorities.indexOf(other)]
    if (a >= 0 && (b < 0 || a < b)) reasons.push(`你更看重${FAMILY_NAME[mine]}。`)
    const last = (kinds: string[]) => c.activities.find((x) => kinds.includes(x.sport) && x.date < date)
    const [x, y] = [last(pick === 'ski' ? ['ski'] : ['golf_round']), last(pick === 'ski' ? ['golf_round'] : ['ski'])]
    if (x && y && x.date < y.date) reasons.push(`上次${pick === 'ski' ? '滑雪' : '下场'}是${relativeDay(x.date, c.today)}，隔得更久。`)
    if (!reasons.length) reasons.push('两边条件接近，按你最近的记录稍微倾向这边。')
  }
  const verdict = pick === 'ski' ? '建议去滑雪' : pick ? '建议去打球' : !s && !g ? '这两样都不合适' : '两个都行，看你想去哪'
  return {
    date,
    ski,
    golf,
    pick,
    verdict: gone ? `${verdict}（还早，预报没出来）` : verdict,
    reasons: reasons.slice(0, 4),
    planned: c.plans.filter((p) => p.date === date && (p.status === 'planned' || p.status === 'in_progress')).map(({ id, kind, title }) => ({ id, kind, title })),
    others: options.filter((o) => o.kind !== 'ski' && o.kind !== 'golf_round').slice(0, 4),
  }
}
