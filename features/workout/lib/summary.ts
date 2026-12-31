import { ballsHit, totalMinutes } from './sessions'
import { getOpenAI } from '@/features/story/llm/client'
import { ANGLE_NAMES } from './constants'
import { bestLevel, findGym, problemLevel, type Level } from './climb'
import { addDays, daysBetween, formatDay } from './dates'
import { MUSCLE_AREAS, muscleName, muscleWeek } from './muscles'
import { findRecords } from './records'
import type { Entry, Settings } from './schema'
import { skiFacts, skiOfDay } from './ski'
import { estimate1rm } from './stats'
import { convertDistance, convertWeight, round } from './units'
import { recordAiUsage } from '@/shared/lib/aiUsage'
import { modelFromEnv, STRONG_MODEL } from '@/shared/lib/aiModel'

// The weekly summary. All numbers are worked out here in code and handed to
// the AI as a fact sheet; the AI only picks what matters and puts it into
// plain sentences. It runs once a week, so it gets more reasoning than the
// high-frequency parsing calls; WORKOUT_SUMMARY_MODEL overrides the model
// without touching the others.
export const WORKOUT_SUMMARY_MODEL = modelFromEnv('WORKOUT_SUMMARY_MODEL', STRONG_MODEL)

function mean(values: number[]): number | null {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null
}

interface GymLine { best: string; e1rm: number | null; sessions: number; sets: number; bestWeight: number | null; bestReps: number | null }

function gymLines(entries: Entry[], settings: Settings): Map<string, GymLine> {
  const u = settings.weightUnit
  const out = new Map<string, GymLine & { top: number }>()
  for (const e of entries) {
    if (e.sport !== 'gym' || e.gym.session) continue
    const cur = out.get(e.gym.exercise) ?? { best: '', e1rm: null, sessions: 0, sets: 0, bestWeight: null, bestReps: null, top: -1 }
    cur.sessions += 1
    cur.sets += e.gym.sets.length
    for (const set of e.gym.sets) {
      const w = set.weight === null ? null : round(convertWeight(set.weight, e.gym.weightUnit, u))
      const score = (w ?? 0) * 1000 + (set.reps ?? 0)
      if (score > cur.top) {
        cur.top = score
        cur.best = `${w === null ? '自重' : `${w} ${u}`} × ${set.reps ?? '?'}`
        cur.bestWeight = w
        cur.bestReps = set.reps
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

function golfLines(entries: Entry[], settings: Settings): Map<string, { shots: number; avg: number | null; spread: number | null }> {
  const u = settings.distanceUnit
  const carries = new Map<string, number[]>()
  for (const e of entries) {
    if (e.sport !== 'golf' || e.golf.mode !== 'range') continue
    const g = e.golf
    const list = carries.get(g.club) ?? []
    for (const s of g.shots) if (s.carry !== null) list.push(convertDistance(s.carry, g.distanceUnit, u))
    carries.set(g.club, list)
  }
  const out = new Map<string, { shots: number; avg: number | null; spread: number | null }>()
  for (const [club, list] of carries) {
    const m = mean(list)
    // Dispersion needs a handful of shots; with fewer it is noise.
    let spread: number | null = null
    if (m !== null && list.length >= 4) {
      spread = round(Math.sqrt(list.reduce((a, x) => a + (x - m) ** 2, 0) / list.length), 0)
    }
    out.set(club, { shots: list.length, avg: m === null ? null : round(m, 0), spread })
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
  for (const date of [...new Set(entries.flatMap((e) => (e.sport === 'ski' ? [e.date] : [])))]) {
    const e = skiOfDay(entries.filter((x) => x.date === date))!
    out.push(`滑雪（不算力量训练）：${[formatDay(date, false), e.minutes ? `${e.minutes} 分钟` : null, skiFacts(e.ski)].filter(Boolean).join('，')}。`)
  }
  return out
}

function climbLine(entries: Entry[], settings: Settings): { tried: number; sent: number; top: string | null; byAngle: string[]; byColor: string[]; grades: Map<string, { tried: number; sent: number }> } {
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
    grades: colors,
  }
}


// Best estimated 1RM per week for one exercise, oldest first, ending with
// the summary week. Null for a week it was not trained (or no weighted set).
function weeklyE1rm(all: Entry[], settings: Settings, exercise: string, week: string, weeks: number): (number | null)[] {
  const out: (number | null)[] = []
  for (let i = weeks - 1; i >= 0; i--) {
    const start = addDays(week, -7 * i)
    const end = addDays(start, 6)
    const entries = all.filter((e) => e.date >= start && e.date <= end)
    out.push(gymLines(entries, settings).get(exercise)?.e1rm ?? null)
  }
  return out
}

// Trained weeks since the best e1RM was last beaten, looking back 8 weeks.
// 0 means this week set the best; null means too little history to judge.
function plateauWeeks(series: (number | null)[]): number | null {
  const trained = series.filter((x): x is number => x !== null)
  if (trained.length < 3 || series[series.length - 1] === null) return null
  // Weeks since the last strict improvement; matching the best again
  // without beating it still counts as plateau time.
  let lastGain = 0
  for (let i = 1; i < trained.length; i++) {
    if (trained[i] > Math.max(...trained.slice(0, i))) lastGain = i
  }
  return trained.length - 1 - lastGain
}

function fmtSets(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1)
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
  const candidates: string[] = []
  const increment = settings.weightUnit === 'lb' ? 2.5 : 1.25
  for (const [name, g] of gymNow) {
    const b = gymBefore.get(name)
    const cmp = b ? `；之前四周最好一组 ${b.best}${b.e1rm !== null ? `，估算 1RM ${b.e1rm} ${settings.weightUnit}` : ''}` : '；之前四周没练过'
    lines.push(`健身 ${name}：练了 ${g.sessions} 次共 ${g.sets} 组，最好一组 ${g.best}${g.e1rm !== null ? `，估算 1RM ${g.e1rm} ${settings.weightUnit}` : ''}${cmp}。`)
    // 4-week e1RM trend (this week included) and plateau check over 8 weeks.
    const trend = weeklyE1rm(all, settings, name, week, 5)
    if (trend.some((x) => x !== null)) {
      lines.push(`健身 ${name} 最近五周每周最好估算 1RM（${settings.weightUnit}，没练写「—」）：${trend.map((x) => x ?? '—').join(' → ')}。`)
    }
    const plateau = plateauWeeks(weeklyE1rm(all, settings, name, week, 8))
    if (plateau === null) {
      lines.push(`健身 ${name}：历史数据不够，判断不了是不是平台期。`)
    } else if (plateau >= 2) {
      lines.push(`健身 ${name}：已经连续 ${plateau} 个训练周没超过之前的最好估算 1RM，可能到平台期。`)
    }
    // Candidate next steps, computed here so the AI never invents numbers.
    if (g.bestWeight !== null && g.bestReps !== null) {
      if (plateau !== null && plateau >= 3) {
        const deload = round(g.bestWeight * 0.9, settings.weightUnit === 'lb' ? 0 : 1)
        candidates.push(`${name} 平台期：下周降载到 ${deload} ${settings.weightUnit} 做 ${g.sets} 组、每组 ${g.bestReps + 2} 次左右，或者换一个变式动作练一周。`)
      } else if (g.bestReps >= 6) {
        const lo = Math.max(4, g.bestReps - 2)
        candidates.push(`${name} 下次试 ${round(g.bestWeight + increment, 2)} ${settings.weightUnit} × ${lo}–${g.bestReps} 次，能做到上限再继续加。`)
      } else {
        candidates.push(`${name} 先守住 ${g.bestWeight} ${settings.weightUnit}，把最好一组从 ${g.bestReps} 次做到 ${g.bestReps + 2} 次再加重量。`)
      }
    }
  }

  // Muscle volume: sets per muscle this week vs the previous four weeks'
  // weekly average. Bouldering/golf count as estimates, same as the diagram.
  const musclesNow = muscleWeek(thisWeek, settings)
  const musclesBefore = muscleWeek(earlier, settings)
  const trainedMuscles = Object.entries(musclesNow.sets)
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1])
  if (trainedMuscles.length > 0) {
    const parts = trainedMuscles.map(([id, n]) => {
      const avg = musclesBefore.sets[id as keyof typeof musclesBefore.sets] / 4
      return `${muscleName(id as never)} ${fmtSets(n)} 组（前四周周均 ${fmtSets(round(avg, 1))} 组）`
    })
    lines.push(`这周各肌群训练量（主练算 1 组、辅助算半组，抱石和高尔夫是估算）：${parts.join('，')}。`)
  }
  const missingAreas = MUSCLE_AREAS.filter((a) => a.ids.every((id) => musclesNow.sets[id] === 0)).map((a) => a.name)
  if (missingAreas.length > 0 && thisWeek.length > 0) {
    lines.push(`这周完全没练到的部位：${missingAreas.join('、')}。`)
    candidates.push(`下周补一次${missingAreas[0]}，先做 3 组基础动作就行。`)
  }
  if (musclesNow.unmapped.length > 0) {
    lines.push(`这些动作没算进肌群训练量（不知道练哪块）：${musclesNow.unmapped.join('、')}。`)
  }

  // Rest rhythm over the last five weeks.
  const trainDays = [...new Set(all.filter((e) => e.date >= before && e.date <= end).map((e) => e.date))].sort()
  if (trainDays.length >= 3) {
    const gaps = trainDays.slice(1).map((d, i) => daysBetween(trainDays[i], d))
    const longest = Math.max(...gaps)
    lines.push(`最近五周训练日之间平均隔 ${round(mean(gaps) ?? 0, 1)} 天，最长一次隔了 ${longest} 天。`)
    if (longest >= 5) candidates.push('下周先把训练日排固定，别再出现隔 5 天以上的情况。')
  } else {
    lines.push('最近五周训练日太少，判断不了休息节奏。')
  }

  const golfNow = golfLines(thisWeek, settings)
  const golfBefore = golfLines(earlier, settings)
  for (const [club, g] of golfNow) {
    const b = golfBefore.get(club)
    const cmp = b?.avg != null ? `；之前四周平均 carry ${b.avg} ${settings.distanceUnit}` : '；之前四周没打过这支杆'
    const spread = g.spread !== null ? `，carry 标准差 ${g.spread} ${settings.distanceUnit}` : '，球数太少算不了稳定性'
    lines.push(`高尔夫 ${club}：打了 ${g.shots} 球，平均 carry ${g.avg ?? '没记'} ${settings.distanceUnit}${spread}${cmp}。`)
    if (g.spread !== null && g.avg !== null && g.spread >= Math.max(8, g.avg * 0.08)) {
      candidates.push(`高尔夫 ${club} carry 波动偏大（标准差 ${g.spread} ${settings.distanceUnit}），下周先练稳定性，不追距离。`)
    }
  }
  const balls = ballsHit(thisWeek)
  if (balls > 0) lines.push(`这周练习场一共打了大约 ${balls} 球；之前四周平均每周 ${round(ballsHit(earlier) / 4, 0)} 球。`)
  lines.push(...simpleLines(thisWeek))
  const minutes = totalMinutes(thisWeek)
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
    const gradeChanges: string[] = []
    for (const [label, c] of climbNow.grades) {
      const prev = b.grades.get(label)
      if (c.tried >= 2 && prev && prev.tried >= 2) {
        gradeChanges.push(`${label} 完成率这周 ${Math.round((c.sent / c.tried) * 100)}%，之前四周 ${Math.round((prev.sent / prev.tried) * 100)}%`)
      }
    }
    lines.push(gradeChanges.length > 0 ? `抱石各难度完成率变化：${gradeChanges.join('；')}。` : '抱石各难度尝试太少，算不了完成率变化。')
  }

  const records = findRecords(all.filter((e) => e.date <= end), settings)
  const hits = thisWeek.flatMap((e) => records[e.id] ?? [])
  if (hits.length > 0) lines.push(`这周的新纪录：${hits.map((h) => `${h.label} ${h.value}（之前 ${h.previous}）`).join('；')}。`)

  if (candidates.length > 0) {
    lines.push(`候选建议（下周计划只能从这里挑，数字照抄，不要改）：\n${candidates.slice(0, 6).map((c) => `- ${c}`).join('\n')}`)
  }

  return { facts: lines.join('\n'), count: thisWeek.length }
}

const SYSTEM = [
  '你帮一个人回顾上周的训练（健身、高尔夫练习场、抱石、滑雪），像一个懂他的教练。',
  '抱石难度可能写成颜色加 V 级范围（比如 粉 V6–V8），这是馆里的颜色分级，照原样说，不要换成具体的 V 几。',
  '有些记录只有球数或时长，没有逐球或每组数据：可以提练得勤不勤，但不要猜它们的距离或重量。',
  '只根据给你的事实写，不要编数字，不要换算单位，不要提事实里没有的动作或杆。事实里写「数据不够」的，就老实说看不出来，不要硬下结论。',
  '用中文写三段，每段一行，以「进步：」「停滞或风险：」「下周计划：」开头。口语、简短，像朋友发微信，总共 150 到 300 字。',
  '进步段：挑最值得高兴的一两个点（新纪录、趋势在涨、训练量或完成率变好），带上事实里的数字。',
  '停滞或风险段：平台期、没练到的部位、休息间隔太长、carry 波动大，挑最要紧的一个说；实在没有就写这周没什么明显问题。',
  '下周计划段：从事实最后的「候选建议」里挑一到两条，数字照抄不许改，说清为什么挑它。没有候选建议就只给一句不带数字的建议。',
  '不用列表、不用 emoji、不加引号，三段之外不要再加开头或结尾。',
].join('\n')

export async function writeSummary(facts: string): Promise<string> {
  const response = await getOpenAI().responses.create({
    model: WORKOUT_SUMMARY_MODEL,
    instructions: SYSTEM,
    input: facts,
    reasoning: { effort: 'medium' },
    max_output_tokens: 8000, // reasoning counts toward this too
    store: false,
  }, { timeout: 50_000, maxRetries: 0 }) // a retry would not fit in the route's 60 seconds
  await recordAiUsage(WORKOUT_SUMMARY_MODEL, response.usage)
  const text = response.output_text?.trim()
  if (!text) throw new Error('AI 没有写出小结')
  return text.slice(0, 1200)
}

// Coach 每轮重发四周 facts。旧周的「候选建议」和五周趋势/平台期判断与最新一周
// 大量重复，只保留最新一周的；旧周保留当周核心行，问题问到上个月仍有据可依。
export function coachFacts(weeks: { facts: string; count: number }[]): string {
  return weeks
    .map((w, i) => {
      const lines = w.facts.replace(/^这周的新纪录.*$/gm, '').split('\n')
      if (i === weeks.length - 1) return lines.join('\n')
      const kept: string[] = []
      let inCandidates = false
      for (const line of lines) {
        if (line.startsWith('候选建议')) { inCandidates = true; continue }
        if (inCandidates && line.startsWith('- ')) continue
        inCandidates = false
        if (/最近五周每周最好估算|连续 \d+ 个训练周没超过|判断不了是不是平台期|最近五周训练日/.test(line)) continue
        kept.push(line)
      }
      return kept.join('\n')
    })
    .join('\n')
    .slice(0, 16000)
}
