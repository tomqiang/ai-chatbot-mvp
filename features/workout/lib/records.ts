import { bestLevel, findGym, problemLevel, type Level } from './climb'
import type { Entry, Settings } from './schema'
import { estimate1rm } from './stats'
import { convertDistance, convertWeight, round } from './units'

// Personal records, worked out in code. An entry holds a record when it beats
// everything logged before it (earlier day, or earlier the same day). The
// very first entry of an exercise or club is not counted as a record.

export interface RecordHit {
  label: string // e.g. 卧推 最大重量
  value: string // e.g. 185 lb
  previous: string // the best before this one
}

export type RecordMap = Record<string, RecordHit[]>

function byTime(a: Entry, b: Entry): number {
  return a.date === b.date ? a.createdAt.localeCompare(b.createdAt) : a.date.localeCompare(b.date)
}

export function findRecords(all: Entry[], settings: Settings): RecordMap {
  const wUnit = settings.weightUnit
  const dUnit = settings.distanceUnit
  const w = (kg: number) => `${round(convertWeight(kg, 'kg', wUnit))} ${wUnit}`
  const d = (yd: number) => `${round(convertDistance(yd, 'yd', dUnit), 0)} ${dUnit}`

  const bestWeight = new Map<string, number>() // kg
  const bestE1rm = new Map<string, number>() // kg
  const bestCarry = new Map<string, number>() // yd
  const bestRound = new Map<string, number>() // strokes, per 9 / 18 holes
  let bestGrade: Level | null = null

  const hits: RecordMap = {}
  const add = (id: string, hit: RecordHit) => {
    hits[id] = [...(hits[id] ?? []), hit]
  }

  for (const e of [...all].sort(byTime)) {
    if (e.sport === 'gym') {
      const name = e.gym.exercise
      let maxW: number | null = null
      let maxE: number | null = null
      for (const set of e.gym.sets) {
        if (set.weight === null || set.weight <= 0) continue
        const kg = convertWeight(set.weight, e.gym.weightUnit, 'kg')
        maxW = Math.max(maxW ?? 0, kg)
        if (set.reps !== null) {
          const est = estimate1rm(kg, set.reps)
          if (est !== null) maxE = Math.max(maxE ?? 0, est)
        }
      }
      const prevW = bestWeight.get(name)
      if (maxW !== null) {
        if (prevW !== undefined && maxW > prevW + 0.01) add(e.id, { label: `${name} 最大重量`, value: w(maxW), previous: w(prevW) })
        if (prevW === undefined || maxW > prevW) bestWeight.set(name, maxW)
      }
      const prevE = bestE1rm.get(name)
      if (maxE !== null) {
        // only mention 1RM when the top weight itself did not already go up
        const weightHit = maxW !== null && prevW !== undefined && maxW > prevW + 0.01
        if (prevE !== undefined && maxE > prevE + 0.01 && !weightHit) {
          add(e.id, { label: `${name} 估算 1RM`, value: w(maxE), previous: w(prevE) })
        }
        if (prevE === undefined || maxE > prevE) bestE1rm.set(name, maxE)
      }
    } else if (e.sport === 'golf') {
      const golf = e.golf
      if (golf.mode === 'range') {
        const carries = golf.shots.filter((s) => s.carry !== null && s.carry > 0).map((s) => convertDistance(s.carry!, golf.distanceUnit, 'yd'))
        if (carries.length === 0) continue
        const top = Math.max(...carries)
        const prev = bestCarry.get(golf.club)
        if (prev !== undefined && top > prev + 0.5) add(e.id, { label: `${golf.club} 最远 carry`, value: d(top), previous: d(prev) })
        if (prev === undefined || top > prev) bestCarry.set(golf.club, top)
      } else if (golf.mode === 'round' && golf.score !== null && golf.score > 0 && golf.holes !== null) {
        const key = golf.holes === 9 ? '9 洞' : '18 洞'
        const prev = bestRound.get(key)
        if (prev !== undefined && golf.score < prev) add(e.id, { label: `${key}最好成绩`, value: `${golf.score} 杆`, previous: `${prev} 杆` })
        if (prev === undefined || golf.score < prev) bestRound.set(key, golf.score)
      }
    } else if (e.sport === 'climb') {
      const gym = findGym(settings, e.climb.gym)
      const top = bestLevel(e.climb.problems.map((p) => (p.sent === true ? problemLevel(p, gym) : null)))
      if (top === null) continue
      if (bestGrade !== null && top.value > bestGrade.value) add(e.id, { label: '抱石最高完成', value: top.label, previous: bestGrade.label })
      if (bestGrade === null || top.value > bestGrade.value) bestGrade = top
    }
  }
  return hits
}

// Only the records of the given entries.
export function pickRecords(map: RecordMap, ids: string[]): RecordMap {
  const out: RecordMap = {}
  for (const id of ids) if (map[id]) out[id] = map[id]
  return out
}
