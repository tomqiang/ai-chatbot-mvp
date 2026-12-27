import type { Activity, LivePlan } from './activity'
import { duration, toMinutes, toTime } from './dates'
import type { Overview } from './load'
import type { Option } from './recommendations'
import { KIND_NAME, type PlanKind, type SportType } from './names'

// 首页那一小块和教练页的上半屏说同一件事，都从这里来。
// 先看今天定好的计划，再看今天做过的，都没有才给建议。

export interface Hero {
  mode: 'plan' | 'done' | 'suggest'
  kind: PlanKind | SportType
  title: string
  sub: string
  note: string // 标题上面那句小字
  plan: LivePlan | null
  option: Option | null
  done: Activity[]
}

const DID: Record<PlanKind | SportType, string> = {
  gym: '今天健过身了',
  golf_round: '今天打过球了',
  golf_range: '今天练过高尔夫了',
  golf_practice: '今天练过高尔夫了',
  swing_analysis: '今天分析过挥杆了',
  ski: '今天滑过雪了',
  climbing: '今天抱过石了',
  recovery: '今天活动过了',
  rest: '今天休息',
  custom: '今天动过了',
}

const when = (start: string | null, minutes: number | null) =>
  start && minutes ? `${start} 到 ${toTime(Math.min(24 * 60 - 1, toMinutes(start) + minutes))}` : start ? `${start} 开始` : minutes ? `大约 ${duration(minutes)}` : ''

export function heroOf(o: Overview, picked = 0): Hero {
  const { planned, done, options } = o.today
  const real = done.filter((a) => a.sport !== 'swing_analysis')
  if (planned.length) {
    const p = planned.find((x) => x.status === 'in_progress') ?? planned[0]
    return { mode: 'plan', kind: p.kind, title: p.title, sub: when(p.start, p.minutes), note: p.status === 'in_progress' ? '正在进行' : '今天的计划', plan: p, option: null, done: real }
  }
  const option = options[Math.min(picked, options.length - 1)] ?? null
  const did = real.length + o.today.finished.length
  if (did && picked === 0) {
    const kind = real[0]?.sport ?? o.today.finished[0].kind
    const sub = [
      ...real.map((a) => [did > 1 || a.title !== KIND_NAME[a.sport] ? a.title : '', a.minutes ? duration(a.minutes) : ''].filter(Boolean).join(' ')),
      ...o.today.finished.map((p) => (did > 1 ? p.title : p.minutes ? duration(p.minutes) : '')),
    ]
    return { mode: 'done', kind, title: did > 1 ? `今天动了 ${did} 次` : DID[kind], sub: sub.filter(Boolean).join('，'), note: '', plan: null, option, done: real }
  }
  if (!option) return { mode: 'suggest', kind: 'rest', title: '今天休息', sub: '', note: '', plan: null, option: null, done: real }
  // 有固定时段的（雪票、日落）说时段，别的说大约多久
  return { mode: 'suggest', kind: option.kind, title: option.title, sub: option.sub || when(option.start, option.minutes), note: '', plan: null, option, done: real }
}
