'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import { BACK_LINES, BACK_SHAPES, BODY_BASE, BODY_NECK, BODY_ROUND, FRONT_LINES, FRONT_SHAPES, type MuscleShape } from '../lib/bodyShapes'
import { MUSCLE_IDS, MUSCLES, type MuscleId } from '../lib/constants'
import { MUSCLE_AREAS, muscleLevel, muscleName, muscleWeek, type MuscleItem } from '../lib/muscles'
import type { Entry, Settings } from '../lib/schema'
import s from './workout.module.css'

// Body diagram for a week or a month: every muscle shaded by how many sets it
// got. Over a month the shade goes by the average per week.
// Tap a muscle (or its name below) to see which exercises made up its sets.

// Cool to warm, darker to brighter, so the steps stay apart on a phone.
const RAMP = ['#2a2f3a', '#3554a5', '#2fa38a', '#ff9f5a', '#ffe066']
const LEVEL_LABELS = ['没练', '1–2', '3–5', '6–8', '9+']
const BASE = '#111419'

function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1)
}

function itemNote(it: MuscleItem): string {
  if (it.role === 'secondary') return `${fmt(it.rawSets ?? it.sets * 2)} 组算 ${fmt(it.sets)}`
  if (it.role === 'estimate') return `约 ${fmt(it.sets)} 组`
  return `${fmt(it.sets)} 组`
}

const ROLE_LABEL: Record<MuscleItem['role'], string> = { primary: '主练', secondary: '辅助', estimate: '估算' }

function Figure({
  shapes,
  lines,
  label,
  sets,
  weeks,
  selected,
  onPick,
}: {
  shapes: MuscleShape[]
  lines: string[]
  label: string
  sets: Record<MuscleId, number>
  weeks: number
  selected: MuscleId | null
  onPick: (id: MuscleId) => void
}) {
  return (
    <figure className={s.bodyFigure}>
      <svg viewBox="0 0 200 430" className={s.bodySvg} role="img" aria-label={`${label}肌群`}>
        {BODY_BASE.map((d, i) => (
          <path key={`b${i}`} d={d} fill={BASE} />
        ))}
        <path d={BODY_NECK} fill={BASE} />
        {BODY_ROUND.map(([cx, cy, rx, ry], i) => (
          <ellipse key={`r${i}`} cx={cx} cy={cy} rx={rx} ry={ry} fill={BASE} />
        ))}
        {shapes.map((sh, i) => (
          <path
            key={`m${i}`}
            d={sh.d}
            fill={RAMP[muscleLevel(sets[sh.m] / weeks)]}
            stroke={sh.m === selected ? '#ffffff' : '#07080c'}
            strokeWidth={sh.m === selected ? 2.2 : 0.8}
            className={s.bodyMuscle}
            onClick={() => onPick(sh.m)}
          >
            <title>{`${muscleName(sh.m)} ${fmt(sets[sh.m])} 组`}</title>
          </path>
        ))}
        {lines.map((d, i) => (
          <path key={`l${i}`} d={d} fill="none" stroke="#07080c" strokeWidth={0.8} strokeOpacity={0.7} pointerEvents="none" />
        ))}
      </svg>
      <figcaption className={s.muted}>{label}</figcaption>
    </figure>
  )
}

export function MuscleMap({
  entries,
  settings,
  weeks = 1,
  title = '练到的肌肉',
  period = '这周',
}: {
  entries: Entry[]
  settings: Settings
  weeks?: number // how many weeks the entries cover; above 1, shade by the weekly average
  title?: string
  period?: string // how the hints name the time span: 这周, 上周, 这个月
}) {
  const week = useMemo(() => muscleWeek(entries, settings), [entries, settings])
  const top = useMemo(() => [...MUSCLE_IDS].sort((a, b) => week.sets[b] - week.sets[a])[0], [week])
  const [picked, setPicked] = useState<MuscleId | null>(null)
  const selected = picked ?? (week.sets[top] > 0 ? top : null)

  if (week.trained === 0 && week.unmapped.length === 0) return null

  const missedAreas = MUSCLE_AREAS.filter((a) => a.ids.every((id) => week.sets[id] === 0)).map((a) => a.name)
  const missed = MUSCLES.filter((m) => week.sets[m.id] === 0)
  const items = selected ? week.items[selected] : []

  return (
    <div className={s.muscleMap}>
      <div className={s.muscleHead}>
        <span>{title}</span>
        <span className={s.muted}>
          {week.trained} / {MUSCLES.length} 块
        </span>
      </div>
      <div className={s.bodyPair}>
        <Figure shapes={FRONT_SHAPES} lines={FRONT_LINES} label="正面" sets={week.sets} weeks={weeks} selected={selected} onPick={setPicked} />
        <Figure shapes={BACK_SHAPES} lines={BACK_LINES} label="背面" sets={week.sets} weeks={weeks} selected={selected} onPick={setPicked} />
      </div>
      <div className={s.muscleLegend}>
        {RAMP.map((c, i) => (
          <span key={c}>
            <i style={{ background: c }} />
            {LEVEL_LABELS[i]}
          </span>
        ))}
        {weeks > 1 && <span>按每周平均组数</span>}
      </div>

      {selected && (
        <div className={s.muscleDetail}>
          <div className={s.muscleDetailHead}>
            <b>{muscleName(selected)}</b>
            <b className={s.muscleSets}>{fmt(week.sets[selected])} 组</b>
          </div>
          {weeks > 1 && week.sets[selected] > 0 && <p className={s.muted}>平均每周 {fmt(Math.round((week.sets[selected] / weeks) * 10) / 10)} 组</p>}
          {items.length === 0 && <p className={s.muted}>{period}没练到。</p>}
          {items.map((it) => (
            <div key={`${it.label}-${it.role}`} className={s.muscleItem}>
              <span>{it.label}</span>
              <span className={it.role === 'primary' ? s.roleMain : s.roleOther}>{ROLE_LABEL[it.role]}</span>
              <span className={s.muscleNote}>{itemNote(it)}</span>
            </div>
          ))}
        </div>
      )}
      <p className={s.hint}>点一块肌肉看是哪些动作。辅助肌算半组，抱石和高尔夫没有组数，按天估算。</p>

      {missed.length > 0 && (
        <div className={s.muscleMissed}>
          {missedAreas.length > 0 && <p>{period}{missedAreas.join('、')}没练。</p>}
          <div className={s.pills}>
            {missed.map((m) => (
              <button key={m.id} type="button" className={s.missedChip} onClick={() => setPicked(m.id)}>
                {m.name}
              </button>
            ))}
          </div>
        </div>
      )}
      {week.unmapped.length > 0 && (
        <p className={s.hint}>
          {week.unmapped.join('、')}还不知道练哪块肌肉，没算进图里。可以在<Link href="/apps/workout/settings">设置</Link>里勾上。
        </p>
      )}
    </div>
  )
}
