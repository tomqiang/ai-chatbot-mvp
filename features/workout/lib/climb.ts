import { gradeValue, type Circuit, type ClimbGym } from './constants'
import type { ClimbProblem, Settings } from './schema'

// How hard a problem is. A V grade the user gave wins; otherwise the colour is
// looked up in that gym's circuits, and the middle of its range is used to
// compare and to chart. A colour at a gym without circuits is only a label.

export interface Level {
  label: string // "V4", or "粉 V6–V8"
  value: number // V number to compare and chart (VB = -1)
}

// The gym an entry was climbed at; an entry without a gym is at the home gym.
export function findGym(settings: Settings, name: string | null | undefined): ClimbGym | null {
  const gyms = settings.gyms ?? []
  if (!name?.trim()) return gyms[0] ?? null
  const n = name.trim().toLowerCase()
  return gyms.find((g) => g.name.trim().toLowerCase() === n) ?? null
}

export function findCircuit(gym: ClimbGym | null, color: string | null | undefined): Circuit | null {
  if (!gym || !color?.trim()) return null
  const c = color.trim().replace(/色$/, '')
  return gym.circuits.find((x) => x.color === c) ?? null
}

export function circuitLabel(c: Circuit): string {
  return c.min === c.max ? `${c.color} ${c.min}` : `${c.color} ${c.min}–${c.max}`
}

export function problemLevel(p: ClimbProblem, gym: ClimbGym | null): Level | null {
  if (p.grade) return { label: p.grade, value: gradeValue(p.grade) }
  const c = findCircuit(gym, p.color)
  if (c) return { label: circuitLabel(c), value: (gradeValue(c.min) + gradeValue(c.max)) / 2 }
  return null
}

// What a card shows: the level, with the colour as a tag when both are known.
export function problemLabel(p: ClimbProblem, gym: ClimbGym | null): string {
  const level = problemLevel(p, gym)
  const color = p.color?.trim()
  if (level && p.grade && color) return `${color} ${p.grade}`
  if (level) return level.label
  return color ? `${color}色` : '?'
}

export function bestLevel(levels: Array<Level | null>): Level | null {
  return levels.reduce<Level | null>((top, l) => (l && (top === null || l.value > top.value) ? l : top), null)
}

// A charted level value as text.
export function levelText(v: number): string {
  if (v < 0) return 'VB'
  return Number.isInteger(v) ? `V${v}` : `V${v.toFixed(1)}`
}

// A dot colour to draw next to a hold colour name.
const SWATCH: Record<string, string> = {
  黄: '#f5d90a',
  红: '#e5484d',
  绿: '#30a46c',
  紫: '#8e4ec6',
  橙: '#f76b15',
  黑: '#2b2b2b',
  蓝: '#3e8ef7',
  粉: '#e93d82',
  白: '#f4f4f4',
  灰: '#8b8d98',
  棕: '#a0714f',
  青: '#12a594',
}
export function holdColor(color: string): string {
  return SWATCH[color.trim().replace(/色$/, '')] ?? '#888'
}
