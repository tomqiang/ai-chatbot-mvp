'use client'

import type { CSSProperties } from 'react'
import { ANGLE_NAMES, gradeValue, sportColor, sportName, type Sport } from '../lib/constants'
import type { Entry, Settings } from '../lib/schema'
import { SMALL_LABEL, convertDistance, convertWeight, round, toSmallUnit } from '../lib/units'
import s from './workout.module.css'

export function SportChip({ sport }: { sport: Sport }) {
  return (
    <span className={s.chip} style={{ '--c': sportColor(sport) } as CSSProperties}>
      {sportName(sport)}
    </span>
  )
}

const fmt = (v: number | null | undefined) => (v === null || v === undefined ? '?' : String(round(v)))

function mean(values: number[]): number | null {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null
}

// The saved entry, shown read-only, in the user's current units.
export function EntryView({ entry, settings }: { entry: Entry; settings: Settings }) {
  if (entry.sport === 'gym') {
    const { gym } = entry
    const w = (v: number | null) => (v === null ? null : convertWeight(v, gym.weightUnit, settings.weightUnit))
    return (
      <>
        <div className={s.entryTitle}>{gym.exercise}</div>
        <div className={s.pills}>
          {gym.sets.map((set, i) => (
            <span key={i} className={s.pill}>
              {set.weight === null ? '自重' : `${fmt(w(set.weight))} ${settings.weightUnit}`} × {fmt(set.reps)}
            </span>
          ))}
        </div>
      </>
    )
  }
  if (entry.sport === 'golf') {
    const { golf } = entry
    if (golf.mode === 'round') {
      return (
        <>
          <div className={s.entryTitle}>
            下场 {golf.holes ? `${golf.holes} 洞` : ''} · {fmt(golf.score)} 杆
          </div>
          {golf.course && <div className={s.entrySub}>{golf.course}</div>}
        </>
      )
    }
    const d = (v: number) => convertDistance(v, golf.distanceUnit, settings.distanceUnit)
    const carries = golf.shots.filter((x) => x.carry !== null).map((x) => d(x.carry!))
    const speeds = golf.shots.filter((x) => x.ballSpeed !== null).map((x) => x.ballSpeed!)
    const spins = golf.shots.filter((x) => x.spin !== null).map((x) => x.spin!)
    const heights = golf.shots
      .filter((x) => typeof x.height === 'number')
      .map((x) => toSmallUnit(x.height!, golf.distanceUnit === 'm' ? 'm' : 'ft', settings.distanceUnit))
    const parts = [
      mean(carries) !== null && `平均 carry ${round(mean(carries)!, 0)} ${settings.distanceUnit}`,
      carries.length > 0 && `最远 ${round(Math.max(...carries), 0)}`,
      mean(speeds) !== null && `球速 ${round(mean(speeds)!, 0)} mph`,
      mean(spins) !== null && `转速 ${Math.round(mean(spins)!).toLocaleString()}`,
      mean(heights) !== null && `高度 ${round(mean(heights)!, 0)} ${SMALL_LABEL[settings.distanceUnit]}`,
    ].filter(Boolean)
    return (
      <>
        <div className={s.entryTitle}>
          {golf.club} · {golf.shots.length} 球
        </div>
        {parts.length > 0 && <div className={s.entrySub}>{parts.join(' · ')}</div>}
      </>
    )
  }
  const { problems } = entry.climb
  const sent = problems.filter((p) => p.sent === true && p.grade)
  const top = sent.reduce<string | null>((t, p) => (t === null || gradeValue(p.grade!) > gradeValue(t) ? p.grade! : t), null)
  return (
    <>
      <div className={s.entryTitle}>
        {problems.length} 条 · 完成 {sent.length} 条{top ? ` · 最高 ${top}` : ''}
      </div>
      <div className={s.pills}>
        {problems.map((p, i) => (
          <span key={i} className={`${s.pill} ${p.sent ? s.pillSent : ''}`}>
            {p.grade ?? '?'}
            {p.angle ? ` ${ANGLE_NAMES[p.angle]}` : ''}
            {p.attempts !== null ? ` · ${p.attempts} 次` : ''}
            {p.sent === true ? ' ✓' : p.sent === false ? ' ✗' : ''}
          </span>
        ))}
      </div>
    </>
  )
}
