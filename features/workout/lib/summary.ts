import { getOpenAI } from '@/features/story/llm/client'
import { ANGLE_NAMES } from './constants'
import { bestLevel, findGym, problemLevel, type Level } from './climb'
import { addDays, formatDay } from './dates'
import { WORKOUT_MODEL } from './parse'
import { findRecords } from './records'
import type { Entry, Settings } from './schema'
import { estimate1rm } from './stats'
import { convertDistance, convertWeight, round } from './units'

// The weekly summary. All numbers are worked out here in code and handed to
// the AI as a fact sheet; the AI only puts them into a few plain sentences.

function mean(values: number[]): number | null {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null
}

function gymLines(entries: Entry[], settings: Settings): Map<string, { best: string; e1rm: number | null; sessions: number }> {
  const u = settings.weightUnit
  const out = new Map<string, { best: string; e1rm: number | null; sessions: number; top: number }>()
  for (const e of entries) {
    if (e.sport !== 'gym' || e.gym.session) continue
    const cur = out.get(e.gym.exercise) ?? { best: '', e1rm: null, sessions: 0, top: -1 }
    cur.sessions += 1
    for (const set of e.gym.sets) {
      const w = set.weight === null ? null : round(convertWeight(set.weight, e.gym.weightUnit, u))
      const score = (w ?? 0) * 1000 + (set.reps ?? 0)
      if (score > cur.top) {
        cur.top = score
        cur.best = `${w === null ? '自重' : `${w} ${u}`} × ${set.reps ?? '?'}`
      }
      if (w !== null && set.reps !== null) {
        const est = estimate1rm(w, set.reps)
        if (est !== null) cur.e1rm = Math.max(cur.e1rm ?? 0, round(est))
      }
    }
    out.set(e.gym.exercise, cur)
  }
  return out
}

function golfLines(entries: Entry[], settings: Settings): Map<string, { shots: number; avg: number | null }> {
  const u = settings.distanceUnit
  const carries = new Map<string, number[]>()
  for (const e of entries) {
    if (e.sport !== 'golf' || e.golf.mode !== 'range') continue
    const g = e.golf
    const list = carries.get(g.club) ?? []
    for (const s of g.shots) if (s.carry !== null) list.push(convertDistance(s.carry, g.distanceUnit, u))
    carries.set(g.club, list)
  }
  const out = new Map<string, { shots: number; avg: number | null }>()
  for (const [club, list] of carries) {
    const m = mean(list)
    out.set(club, { shots: list.length, avg: m === null ? null : round(m, 0) })
  }
  return out
}

// Simple records with no per-shot or per-set numbers, one line each.
function simpleLines(entries: Entry[]): string[] {
  const out: string[] = []
  for (const e of entries) {
    const time = e.minutes ? `${e.minutes} 分钟` : null
    if (e.sport === 'gym' && e.gym.session) {
      out.push(`健身（只记了练了什么，没有每组数据）：${formatDay(e.date, false)} 练了${e.gym.exercise}${time ? `，${time}` : ''}。`)
    } else if (e.sport === 'golf' && e.golf.mode === 'session') {
      const g = e.golf
      const parts = [g.place, g.balls !== null ? `${g.balls} 球` : null, g.clubs.length ? `用了 ${g.clubs.join('、')}` : null, time].filter(Boolean)
      out.push(`高尔夫练习（没有逐球数据）：${formatDay(e.date, false)} ${parts.join('，') || '没记细节'}。`)
    } else if (e.sport === 'climb' && e.climb.problems.length === 0) {
      out.push(`抱石（没记具体的线）：${formatDay(e.date, false)}${time ? ` 练了 ${time}` : ' 去了一次'}。`)
    }
  }
  return out
}

// Balls hit on the range, per day: a simple record's count stands for the
// whole day, so the detailed shots of that day are not added on top.
function ballsHit(entries: Entry[]): number {
  const days = new Map<string, { session: number; shots: number }>()
  for (const e of entries) {
    if (e.sport !== 'golf') continue
    const d = days.get(e.date) ?? { session: 0, shots: 0 }
    if (e.golf.mode === 'session') d.session += e.golf.balls ?? 0
    if (e.golf.mode === 'range') d.shots += e.golf.shots.length
    days.set(e.date, d)
  }
  let total = 0
  for (const d of days.values()) total += d.session > 0 ? d.session : d.shots
  return total
}

function climbLine(entries: Entry[], settings: Settings): { tried: number; sent: number; top: string | null; byAngle: string[]; byColor: string[] } {
  let tried = 0
  let sent = 0
  const sends: Level[] = []
  const angles = new Map<string, { tried: number; sent: number }>()
  const colors = new Map<string, { tried: number; sent: number }>()
  for (const e of entries) {
    if (e.sport !== 'climb') continue
    const gym = findGym(settings, e.climb.gym)
    for (const p of e.climb.problems) {
      tried += 1
      const a = p.angle ? ANGLE_NAMES[p.angle] : '没记角度'
      const cur = angles.get(a) ?? { tried: 0, sent: 0 }
      cur.tried += 1
      const level = problemLevel(p, gym)
      const lk = level?.label ?? (p.color ? `${p.color}色` : null)
      const lc = lk ? colors.get(lk) ?? { tried: 0, sent: 0 } : null
      if (lc) lc.tried += 1
      if (p.sent === true) {
        sent += 1
        cur.sent += 1
        if (lc) lc.sent += 1
        if (level) sends.push(level)
      }
      angles.set(a, cur)
      if (lk && lc) colors.set(lk, lc)
    }
  }
  return {
    tried,
    sent,
    top: bestLevel(sends)?.label ?? null,
    byAngle: [...angles.entries()].map(([a, c]) => `${a} ${c.sent}/${c.tried}`),
    byColor: [...colors.entries()].map(([k, c]) => `${k} ${c.sent}/${c.tried}`),
  }
}

// Fact sheet in Chinese for one week (Monday to Sunday), compared with the
// four weeks before it.
export function buildFacts(all: Entry[], settings: Settings, week: string): { facts: string; count: number } {
  const end = addDays(week, 6)
  const before = addDays(week, -28)
  const thisWeek = all.filter((e) => e.date >= week && e.date <= end)
  const earlier = all.filter((e) => e.date >= before && e.date < week)
  const lines: string[] = []
  const days = new Set(thisWeek.map((e) => e.date)).size
  const earlierDays = new Set(earlier.map((e) => e.date)).size
  lines.push(`这周（${formatDay(week, false)}到${formatDay(end, false)}）练了 ${days} 天，共 ${thisWeek.length} 条记录；之前四周平均每周练 ${round(earlierDays / 4, 1)} 天。`)

  const gymNow = gymLines(thisWeek, settings)
  const gymBefore = gymLines(earlier, settings)
  for (const [name, g] of gymNow) {
    const b = gymBefore.get(name)
    const cmp = b ? `；之前四周最好一组 ${b.best}${b.e1rm !== null ? `，估算 1RM ${b.e1rm} ${settings.weightUnit}` : ''}` : '；之前四周没练过'
    lines.push(`健身 ${name}：练了 ${g.sessions} 次，最好一组 ${g.best}${g.e1rm !== null ? `，估算 1RM ${g.e1rm} ${settings.weightUnit}` : ''}${cmp}。`)
  }

  const golfNow = golfLines(thisWeek, settings)
  const golfBefore = golfLines(earlier, settings)
  for (const [club, g] of golfNow) {
    const b = golfBefore.get(club)
    const cmp = b?.avg != null ? `；之前四周平均 carry ${b.avg} ${settings.distanceUnit}` : '；之前四周没打过这支杆'
    lines.push(`高尔夫 ${club}：打了 ${g.shots} 球，平均 carry ${g.avg ?? '没记'} ${settings.distanceUnit}${cmp}。`)
  }
  const balls = ballsHit(thisWeek)
  if (balls > 0) lines.push(`这周练习场一共打了大约 ${balls} 球；之前四周平均每周 ${round(ballsHit(earlier) / 4, 0)} 球。`)
  lines.push(...simpleLines(thisWeek))
  const minutes = thisWeek.reduce((a, e) => a + (e.minutes ?? 0), 0)
  if (minutes > 0) lines.push(`记了时长的训练这周一共 ${minutes} 分钟。`)
  for (const e of thisWeek) {
    if (e.sport === 'golf' && e.golf.mode === 'round' && e.golf.score !== null) {
      lines.push(`下场：${e.golf.holes ?? '?'} 洞 ${e.golf.score} 杆${e.golf.course ? `（${e.golf.course}）` : ''}。`)
    }
  }

  const climbNow = climbLine(thisWeek, settings)
  if (climbNow.tried > 0) {
    const b = climbLine(earlier, settings)
    lines.push(
      `抱石：尝试 ${climbNow.tried} 条，完成 ${climbNow.sent} 条，最高完成 ${climbNow.top ?? '没有'}；按难度（完成/尝试）：${climbNow.byColor.join('，') || '没记难度'}；按墙角度（完成/尝试）：${climbNow.byAngle.join('，')}。之前四周最高完成 ${b.top ?? '没有记录'}。`
    )
  }

  const records = findRecords(all.filter((e) => e.date <= end), settings)
  const hits = thisWeek.flatMap((e) => records[e.id] ?? [])
  if (hits.length > 0) lines.push(`这周的新纪录：${hits.map((h) => `${h.label} ${h.value}（之前 ${h.previous}）`).join('；')}。`)

  return { facts: lines.join('\n'), count: thisWeek.length }
}

const SYSTEM = [
  '你帮一个人回顾上周的训练（健身、高尔夫练习场、抱石）。',
  '抱石难度可能写成颜色加 V 级范围（比如 粉 V6–V8），这是馆里的颜色分级，照原样说，不要换成具体的 V 几。',
  '有些记录只有球数或时长，没有逐球或每组数据：可以提练得勤不勤，但不要猜它们的距离或重量。',
  '只根据给你的事实写，不要编数字，不要换算单位，不要提事实里没有的动作或杆。',
  '用中文写 3 到 5 句话，口语、简短，像朋友发微信：先说最值得高兴的进步或新纪录，再说一个停滞或退步的地方（没有就不说），最后给这周一个具体的小建议，建议里不要出现新的数字。',
  '不用标题、不用列表、不用 emoji、不加引号。',
].join('\n')

export async function writeSummary(facts: string): Promise<string> {
  const response = await getOpenAI().responses.create({
    model: WORKOUT_MODEL,
    instructions: SYSTEM,
    input: facts,
    reasoning: { effort: 'low' },
    max_output_tokens: 4000,
    store: false,
  })
  const text = response.output_text?.trim()
  if (!text) throw new Error('AI 没有写出小结')
  return text.slice(0, 1200)
}
