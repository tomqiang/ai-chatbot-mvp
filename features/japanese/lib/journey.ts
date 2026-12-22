import { ALL_KANA, ROWS, sameSound, kanaText, progressKey, shuffle, type Script } from './kana'
import { dayKey, emptyRewards, reward, type Rewards } from './rewards'
import { words } from './words'

export type Memory = { score: number; at: number; stage?: number; due?: number; seen?: boolean }
export type Deck = Record<string, Memory>
export type Kind = 'review' | 'learn' | 'read' | 'listen' | 'retry'
export type Exercise = { key: string; kind: Kind }
export type Session = {
  day: string
  number: number
  steps: Exercise[]
  cursor: number
  right: number
  earned: number
  previous: string[]
}
export interface Study {
  kana: Deck
  rewards?: Rewards
  journey?: Session
}

export const course = (['basic', 'voiced', 'combo'] as const).flatMap((group) =>
  (['hira', 'kata'] as Script[]).flatMap((script) =>
    ROWS.filter((r) => r.group === group).flatMap((r) =>
      r.cells.flatMap((k) => (k ? [{ key: progressKey(k, script), k, script, glyph: kanaText(k, script), group }] : [])),
    ),
  ),
)
export const cards = new Map(course.map((c) => [c.key, c]))
export const memoryLabels = ['未学习', '初次接触', '正在记忆', '已掌握', '长期记忆']
export function level(item?: Memory) {
  if (!item) return 0
  if ((item.stage ?? 0) >= 6 && item.score >= 3) return 4
  if (item.score >= 3) return 3
  return item.score > 0 ? 2 : 1
}
export function dueTime(m: Memory) {
  return m.due ?? m.at + (m.score >= 3 ? 3 * 86400000 : m.score > 0 ? 86400000 : 600000)
}

// An early repetition can reinforce the quiz score but cannot skip a spaced review.
export function mark(old: Memory | undefined, correct: boolean, now: number): Memory {
  const score = correct ? Math.min(5, (old?.score ?? 0) + 1) : Math.max(0, (old?.score ?? 0) - 2)
  const prior = old?.stage ?? (old && old.score >= 3 ? 3 : 0)
  if (correct && old && prior > 0 && now < dueTime(old)) return { ...old, seen: true, score, at: now, due: dueTime(old) }
  let stage = correct ? Math.min(7, prior + 1) : 1
  let due = now + 600000
  if (stage > 1) {
    const next = new Date(now)
    if (stage === 2 && next.getHours() < 18) next.setHours(19, 0, 0, 0)
    else {
      stage = Math.max(3, stage)
      next.setDate(next.getDate() + [0, 0, 0, 1, 2, 3, 7, 14][stage])
      next.setHours(0, 0, 0, 0)
    }
    due = next.getTime()
  }
  return { score, at: now, stage, due, seen: correct || !!old?.seen || (old?.score ?? 0) > 0 }
}
export function scoreAnswer<T extends Study>(p: T, key: string, correct: boolean, now: number): T {
  return {
    ...p,
    rewards: reward(p.rewards ?? emptyRewards, correct ? 'correct' : 'attempt', new Date(now)),
    kana: { ...p.kana, [key]: mark(p.kana[key], correct, now) },
  }
}

const keysByGlyph = new Map(course.map((c) => [c.glyph, c.key]))
export function spell(text: string) {
  const keys: string[] = []
  for (let i = 0; i < text.length; ) {
    const glyph = keysByGlyph.has(text.slice(i, i + 2)) ? text.slice(i, i + 2) : text[i]
    const key = keysByGlyph.get(glyph)
    if (!key) throw new Error('Unknown kana in ' + text)
    keys.push(key)
    i += glyph.length
  }
  return keys
}
const requirements = words.map(([, text]) => spell(text))
export function available(deck: Deck) {
  return words.filter((_, i) => requirements[i].every((key) => deck[key]?.seen || (deck[key]?.score ?? 0) > 0))
}
export function dueKeys(deck: Deck, now: number) {
  return course
    .map((c) => c.key)
    .filter((k) => deck[k] && dueTime(deck[k]) <= now)
    .sort((a, b) => dueTime(deck[a]) - dueTime(deck[b]) || deck[a].score - deck[b].score)
}
export function buildSession(p: Study, now: number): Session {
  const day = dayKey(new Date(now))
  const last = p.journey
  if (last?.day === day) return last
  const due = dueKeys(p.kana, now)
  const steps: Exercise[] = due.slice(0, 12).map((key) => ({ kind: 'review', key }))
  const unseen = course.filter((c) => !p.kana[c.key])
  const first = unseen[0]
  // 全部学完后 unseen 为空：只复习，不再有新字。
  const fresh = (first ? unseen.filter((c) => c.group === first.group && c.script === first.script) : [])
    .slice(0, due.length > 12 ? 5 : 10)
    .map((c) => c.key)
  for (let start = 0; start < fresh.length; start += 5) {
    const batch = fresh.slice(start, start + 5)
    for (const key of batch) steps.push({ kind: 'learn', key })
    for (const key of shuffle(batch)) steps.push({ kind: 'read', key })
  }
  const focus = [...fresh, ...due.slice(0, 12)]
  if (focus.length) {
    const pool = [...new Set([...focus, ...shuffle(Object.keys(p.kana).filter((k) => cards.has(k)))])].slice(0, 10)
    for (const key of shuffle(pool)) steps.push({ kind: 'listen', key })
  }
  return { day, steps, number: (last?.number ?? 0) + 1, cursor: 0, right: 0, earned: 0, previous: available(p.kana).map((w) => w[0]) }
}
export function extraReview(session: Session, deck: Deck, now: number): Session {
  const more = dueKeys(deck, now)
    .slice(0, 12)
    .map((key) => ({ key, kind: 'review' as const }))
  return { ...session, steps: [...session.steps, ...more] }
}

export function advance<T extends Study>(p: T, session: Session, correct: boolean, now: number): T {
  const { steps, cursor } = session
  const item = steps[cursor]
  if (!item) return p
  const isIntro = item.kind === 'learn'
  const next = isIntro
    ? p.kana[item.key]
      ? p
      : { ...p, kana: { ...p.kana, [item.key]: { score: 0, stage: 0, at: now, due: now + 600000 } } }
    : scoreAnswer(p, item.key, correct, now)
  const retry = !isIntro && !correct && !steps.some((s) => s.kind === 'retry' && s.key === item.key)
  const journey: Session = {
    ...session,
    cursor: cursor + 1,
    steps: retry ? [...steps, { kind: 'retry', key: item.key }] : steps,
    right: session.right + Number(!isIntro && correct),
    earned: session.earned + (next.rewards?.xp ?? 0) - (p.rewards?.xp ?? 0),
  }
  return { ...next, journey }
}
export function optionsFor(step: Exercise, deck: Deck, plan: Session) {
  const target = cards.get(step.key)!
  const studied = new Set([...Object.keys(deck), ...plan.steps.slice(0, plan.cursor).map((s) => s.key)])
  const pool = ALL_KANA.filter((k) => studied.has(progressKey(k, target.script)))
  const options = [target.k]
  for (const k of [...shuffle(pool), ...shuffle(ALL_KANA)]) {
    if (options.length === 4) break
    if (!options.some((o) => sameSound(o, k))) options.push(k)
  }
  return shuffle(options)
}
