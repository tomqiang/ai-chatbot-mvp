import type { Session } from '@/features/swing/lib/storage'
import type { DistanceUnit, Entry } from '@/features/workout/lib/schema'
import { convertDistance } from '@/features/workout/lib/units'
import { compareSwing, METRICS, same, summary, change as swingChange, show } from '@/public/swing/compare.mjs'
import { clubInLog } from './activity'
import { clubFacts, type ClubFacts } from './golfAnalysis'

// 一支杆：每次练习球落在哪、同一天挥杆量到什么。摆在一起看，不下「所以」的结论。

export const isGolfEntry = (e: Entry | undefined | null): e is Extract<Entry, { sport: 'golf' }> => e?.sport === 'golf'

export interface ClubDay extends ClubFacts {
  date: string
  extra: { name: string; value: number; of: number; unit: string }[] // 球速、发射角、倒旋……有记才有
  swing: { id: string; of: number; tempo: number | null; rise: number | null } | null
}
export interface ClubView {
  club: string
  days: ClubDay[] // 新的在前，最多 3 次
  seen: string[] // 记下来的变化
  maybe: string[] // 同时变了的，不等于有因果
  tries: { goal: string; change: string }[] // 可以自己试的
}

type Shot = Extract<Extract<Entry, { sport: 'golf' }>['golf'], { mode: 'range' }>['shots'][number]
// 高度和弯曲在记录里是小单位：距离按码记的是英尺，按米记的是米
const small = (from: DistanceUnit, unit: DistanceUnit) => (from === unit ? 1 : from === 'yd' ? 0.3048 : 3.28084)
const EXTRA: { name: string; unit: (u: DistanceUnit) => string; get: (s: Shot, from: DistanceUnit, unit: DistanceUnit) => number | null | undefined }[] = [
  { name: '总距离', unit: (u) => u, get: (s, from, unit) => s.total && convertDistance(s.total, from, unit) },
  { name: '球速', unit: () => 'mph', get: (s) => s.ballSpeed },
  { name: '发射角', unit: () => '°', get: (s) => s.launch },
  { name: '倒旋', unit: () => 'rpm', get: (s) => s.spin },
  { name: '最高点', unit: (u) => (u === 'yd' ? 'ft' : 'm'), get: (s, from, unit) => s.height && s.height * small(from, unit) },
  { name: '弯曲', unit: (u) => (u === 'yd' ? 'ft' : 'm'), get: (s, from, unit) => (typeof s.curve === 'number' ? s.curve * small(from, unit) : null) },
  { name: '滞空', unit: () => '秒', get: (s) => s.hangTime },
]

const middle = (list: number[]) => {
  const s = [...list].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

export function clubView(entries: Entry[], swings: Session[], club: string, unit: DistanceUnit): ClubView {
  const mine = entries.filter((e) => e.sport === 'golf' && e.golf.mode === 'range' && e.golf.club === club)
  const dates = [...new Set(mine.map((e) => e.date))].sort().reverse().slice(0, 3)
  const days = dates.flatMap((date): ClubDay[] => {
    const that = mine.filter((e) => e.date === date)
    const f = clubFacts(that, club, unit, 200)
    if (!f) return []
    const extra = EXTRA.flatMap((x) => {
      const list = that.flatMap((e) => (e.sport === 'golf' && e.golf.mode === 'range' ? e.golf.shots.map((shot) => x.get(shot, (e.golf as { distanceUnit: DistanceUnit }).distanceUnit, unit)) : [])).filter((v): v is number => typeof v === 'number')
      return list.length >= 3 ? [{ name: x.name, value: Math.round(middle(list) * 10) / 10, of: list.length, unit: x.unit(unit) }] : []
    })
    const s = swings.find((x) => x.date === date && clubInLog(x.club).includes(club))
    const sum = s ? summary(s) : null
    return [{ ...f, date, extra, swing: s ? { id: s.id, of: s.swings.length, tempo: sum!.tempo?.value ?? null, rise: sum!.riseTop?.value ?? null } : null }]
  })
  return { club, days, ...read(days, swings, club) }
}

/** 最近一次和上一次比。球太少的不说。 */
function read(days: ClubDay[], swings: Session[], club: string): Pick<ClubView, 'seen' | 'maybe' | 'tries'> {
  const seen: string[] = []
  const maybe: string[] = []
  const tries: ClubView['tries'] = []
  const [now, was] = days
  if (!now) return { seen, maybe, tries }
  const few = (d: ClubDay) => d.shots < 5
  if (was && !few(now) && !few(was)) {
    const d = now.carry! - was.carry!
    seen.push(Math.abs(d) < 3 ? `落点距离和上次差不多，都在 ${now.carry} ${now.unit} 左右。` : `落点距离从 ${was.carry} 变成 ${now.carry} ${now.unit}。`)
    if (now.spread !== null && was.spread !== null) {
      const w = now.spread - was.spread
      seen.push(Math.abs(w) < 3 ? '前后差多少和上次差不多。' : `一半的球前后差 ${now.spread} ${now.unit} 以内，上次是 ${was.spread}。`)
    }
  } else if (few(now)) seen.push(`最近一次只有 ${now.shots} 球有距离，太少，先不比。`)
  const share = (d: ClubDay) => (d.sided >= 8 ? { right: d.right / d.sided, left: d.left / d.sided } : null)
  const [a, b] = [share(now), was ? share(was) : null]
  if (a) {
    const n = Math.max(now.right, now.left)
    seen.push(`${now.sided} 球里偏右 ${now.right}、偏左 ${now.left}（超过 ${now.wide} ${now.unit} 才算）。`)
    if (n / now.sided >= 0.4) tries.push({ goal: `少一点偏${now.right >= now.left ? '右' : '左'}`, change: '只改一处，比如瞄准或者站位' })
  }
  // 两次都量过挥杆、而且能比（同一支杆、同一个角度），才说两样东西一起变了
  const sw = swings.filter((s) => clubInLog(s.club).includes(club))
  const [s1, s2] = [now, was].map((d) => d?.swing && sw.find((s) => s.id === d.swing!.id))
  if (s1 && s2 && same(s1, s2)) {
    const rows = compareSwing(s1, [s2]).rows.filter((r) => r.was !== null && !swingChange(r).includes('差不多'))
    const ball = a && b && Math.abs(a.right - b.right) >= 0.15 ? `偏右的从 ${Math.round(b.right * 100)}% 变成 ${Math.round(a.right * 100)}%` : was && !few(now) && !few(was) && Math.abs(now.carry! - was.carry!) >= 5 ? `距离${now.carry! > was.carry! ? '远' : '近'}了 ${Math.abs(now.carry! - was.carry!)} ${now.unit}` : ''
    for (const r of rows.slice(0, 2)) {
      const m = METRICS.find((x) => x.key === r.key)!
      if (ball) maybe.push(`${ball}，同时${m.name}从 ${show(m, r.was)} 变成 ${show(m, r.now)}。两件事一起发生，不代表是它引起的。`)
      else seen.push(`${m.name}从 ${show(m, r.was)} 变成 ${show(m, r.now)}，球的方向和距离没有明显跟着变。`)
    }
    if (maybe.length) tries.push({ goal: `看${METRICS.find((x) => x.key === rows[0].key)!.name}和球有没有关系`, change: '只改这一处，前后各打 10 球' })
  }
  if (!tries.length && !few(now)) tries.push({ goal: '落点更集中', change: '比如力量收到八成' })
  return { seen, maybe, tries }
}

// ---- 小实验前后两组 ----
export interface GroupFacts {
  balls: number
  straight: number | null // 百分比
  carry: number | null
  spread: number | null
  carries: number
}
export function groupFacts(g: { left: number; straight: number; right: number; carry: number[] }): GroupFacts {
  const balls = g.left + g.straight + g.right
  const s = [...g.carry].sort((a, b) => a - b)
  const q = (p: number) => {
    const at = (s.length - 1) * p
    const lo = Math.floor(at)
    return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (at - lo)
  }
  return { balls, straight: balls ? Math.round((g.straight / balls) * 100) : null, carry: s.length ? Math.round(q(0.5)) : null, spread: s.length >= 5 ? Math.round(q(0.75) - q(0.25)) : null, carries: s.length }
}
