'use client'

import { useState, type CSSProperties } from 'react'
import { ANGLE_NAMES, sportColor, sportName, type Sport } from '../lib/constants'
import { bestLevel, findGym, holdColor, problemLabel, problemLevel } from '../lib/climb'
import { areaName } from '../lib/ski'
import type { Entry, GolfShot, Settings } from '../lib/schema'
import { SMALL_LABEL, convertDistance, convertWeight, round, toSmallUnit } from '../lib/units'
import { formatMinutes } from './format'
import { LevelBar, skiTitle } from './SkiEditor'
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
  const time = formatMinutes(entry.minutes)
  if (entry.sport === 'gym') {
    const { gym } = entry
    if (gym.session) {
      return (
        <>
          <div className={s.entryTitle}>{[gym.exercise, time].filter(Boolean).join(' · ')}</div>
          <div className={s.entrySub}>只记了练了什么，没有每组数据</div>
        </>
      )
    }
    const w = (v: number | null) => (v === null ? null : convertWeight(v, gym.weightUnit, settings.weightUnit))
    return (
      <>
        <div className={s.entryTitle}>{gym.exercise}</div>
        <div className={s.pills}>
          {gym.sets.map((set, i) => {
            const same = (x: typeof set) => x.weight === set.weight && x.reps === set.reps
            if (i && same(gym.sets[i-1])) return null
            let count = 1
            while (gym.sets[i+count] && same(gym.sets[i+count])) count++
            return (
            <span key={i} className={s.pill}>
              {set.weight === null ? '自重' : `${fmt(w(set.weight))} ${settings.weightUnit}`} × {fmt(set.reps)}{count>1?' · '+count+' 组':''}
            </span>
          )})}
        </div>
        {time && <div className={s.entrySub}>{time}</div>}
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
          {(golf.course || time) && <div className={s.entrySub}>{[golf.course, time].filter(Boolean).join(' · ')}</div>}
        </>
      )
    }
    if (golf.mode === 'session') {
      const title = [golf.place, golf.balls !== null ? `${golf.balls} 球` : null, time].filter(Boolean).join(' · ')
      return (
        <>
          <div className={s.entryTitle}>{title || '练习'}</div>
          <div className={s.entrySub}>{golf.clubs.length ? `用了 ${golf.clubs.join('、')}` : '没有逐球数据'}</div>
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
      time,
    ].filter(Boolean)
    return <RangeView club={golf.club} shots={golf.shots} parts={parts as string[]} toDistance={d} fromUnit={golf.distanceUnit} settings={settings} />
  }
  if (entry.sport === 'ski') {
    const { ski } = entry
    const sub = [areaName(ski.area), ski.vertical !== null && `落差 ${ski.vertical.toLocaleString('en-US')} 英尺`, ski.runs === null && '没记趟数'].filter(Boolean).join(' · ')
    return (
      <>
        <div className={s.entryTitle}>{skiTitle(ski, entry.minutes)}</div>
        {sub && <div className={s.entrySub}>{sub}</div>}
        <LevelBar ski={ski} />
      </>
    )
  }
  const { problems } = entry.climb
  const gym = findGym(settings, entry.climb.gym)
  const where = entry.climb.gym || null
  if (problems.length === 0) {
    return (
      <>
        <div className={s.entryTitle}>{time ? `抱石 · ${time}` : '抱石'}</div>
        <div className={s.entrySub}>{where ? `${where} · 没记具体的线` : '没记具体的线'}</div>
      </>
    )
  }
  const sent = problems.filter((p) => p.sent === true)
  const top = bestLevel(sent.map((p) => problemLevel(p, gym)))
  return (
    <>
      <div className={s.entryTitle}>
        {problems.length} 条 · 完成 {sent.length} 条{top ? ` · 最高 ${top.label}` : ''}
      </div>
      {where && <div className={s.entrySub}>{where}</div>}
      <div className={s.pills}>
        {problems.map((p, i) => (
          <span key={i} className={`${s.pill} ${p.sent ? s.pillSent : ''}`}>
            {p.color && <i className={s.holdDot} style={{ background: holdColor(p.color) }} />}
            {p.project && p.project+' · '}{problemLabel(p, gym) === '?' ? '难度未记' : problemLabel(p, gym)}
            {p.angle ? ` ${ANGLE_NAMES[p.angle]}` : ''}
            {p.attempts !== null ? ` · ${p.attempts} 次` : ''}
            {p.sent === true ? ' ✓' : p.sent === false ? ' ✗' : ''}
          </span>
        ))}
      </div>
      {time && <div className={s.entrySub}>{time}</div>}
    </>
  )
}

// A range session: the averages, and tap to see every shot.
function RangeView({
  club,
  shots,
  parts,
  toDistance,
  fromUnit,
  settings,
}: {
  club: string
  shots: GolfShot[]
  parts: string[]
  toDistance: (v: number) => number
  fromUnit: Settings['distanceUnit']
  settings: Settings
}) {
  const [open, setOpen] = useState(false)
  const small = (v: number) => toSmallUnit(v, fromUnit === 'm' ? 'm' : 'ft', settings.distanceUnit)
  const cols: Array<{ label: string; get: (x: GolfShot) => number | null | undefined; digits?: number }> = [
    { label: 'Carry', get: (x) => (x.carry === null ? null : toDistance(x.carry)) },
    { label: 'Total', get: (x) => (x.total === null ? null : toDistance(x.total)) },
    { label: '球速', get: (x) => x.ballSpeed },
    { label: '起飞角', get: (x) => x.launch },
    { label: '转速', get: (x) => x.spin, digits: 0 },
    { label: '偏左右', get: (x) => (x.offline === null ? null : toDistance(x.offline)) },
    { label: '高度', get: (x) => (typeof x.height === 'number' ? small(x.height) : null) },
    { label: '滞空', get: (x) => x.hangTime },
    { label: '弯曲', get: (x) => (typeof x.curve === 'number' ? small(x.curve) : null) },
  ]
  const shown = cols.filter((c) => shots.some((x) => typeof c.get(x) === 'number'))
  const carries = shots.map((x) => (x.carry === null ? null : toDistance(x.carry)))
  const known = carries.filter((v): v is number => v !== null)
  const best = known.length ? Math.max(...known) : null
  const worst = known.length > 1 ? Math.min(...known) : null
  return (
    <>
      <button type="button" className={s.rangeToggle} onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className={s.entryTitle}>
          {club} · {shots.length} 球
        </span>
        {parts.length > 0 && <span className={s.entrySub}>{parts.join(' · ')}</span>}
        <span className={s.rangeMore}>{open ? '收起每一球 ▴' : '看每一球 ▾'}</span>
      </button>
      {open && (
        <div className={s.shotList}>
          <table>
            <thead>
              <tr>
                <th>#</th>
                {shown.map((c) => (
                  <th key={c.label}>{c.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shots.map((x, i) => (
                <tr key={i}>
                  <td className={s.muted}>{i + 1}</td>
                  {shown.map((c) => {
                    const v = c.get(x)
                    const mark = c.label === 'Carry' && v != null && (v === best ? s.shotBest : v === worst ? s.shotWorst : '')
                    return (
                      <td key={c.label} className={mark || undefined}>
                        {typeof v === 'number' ? (c.digits === 0 ? Math.round(v).toLocaleString() : round(v)) : '–'}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <p className={s.hint}>
            距离 {settings.distanceUnit} · 球速 mph · 高度和弯曲 {SMALL_LABEL[settings.distanceUnit]} · 偏左为负 · 绿色最远，红色最近
          </p>
        </div>
      )}
    </>
  )
}
