'use client'

import { addDays, localDay } from '../lib/dates'
import { burn, MET, weightOn } from '../lib/calories'
import { guessKg, type MeasureText } from '../lib/measureText'
import type { Entry, WeightUnit } from '../lib/schema'
import type { Measurement } from '../lib/training'
import { convertWeight, round } from '../lib/units'
import { get } from './client'
import { LineChart } from './LineChart'
import { useSettings } from './SettingsContext'
import { edit, useView } from './Tools'
import s from './workout.module.css'

const measuresUrl = () => '/api/workout/training?view=measurements&today=' + localDay()

// Save measurements typed into the log box, keeping whatever else that day
// already has. Returns one line saying what was kept.
export async function saveTypedMeasures(m: MeasureText, unit: WeightUnit): Promise<string> {
  const date = addDays(localDay(), m.dayOffset)
  const rows = await get<Measurement[]>(measuresUrl())
  const old = rows.find((r) => r.date === date)
  const kg = m.bare === null ? m.kg : guessKg(m.bare, unit, weightOn(rows, date))
  const row: Measurement = {
    date,
    kg: kg ?? old?.kg ?? null,
    fat: m.fat ?? old?.fat ?? null,
    waist: m.waist ?? old?.waist ?? null,
    chest: m.chest ?? old?.chest ?? null,
    arm: m.arm ?? old?.arm ?? null,
  }
  await edit<Measurement>('measurements', row)
  const parts: string[] = []
  if (kg !== null) {
    const typed = m.bare === null ? unit : Math.abs(m.bare - kg) < 0.01 ? 'kg' : 'lb'
    const guessed = m.bare === null ? '' : `（没写单位，按${typed === 'kg' ? '公斤' : '磅'}记的；不对就带上单位再写一次）`
    parts.push(`体重 ${round(convertWeight(kg, 'kg', typed), 1)} ${typed}${guessed}`)
  }
  if (m.fat !== null) parts.push(`体脂 ${m.fat}%`)
  if (m.waist !== null) parts.push(`腰围 ${m.waist} cm`)
  if (m.chest !== null) parts.push(`胸围 ${m.chest} cm`)
  if (m.arm !== null) parts.push(`臂围 ${m.arm} cm`)
  return `记下了${m.dayOffset ? (m.dayOffset === -1 ? '昨天的' : '前天的') : ''}${parts.join('、')}，「进度」页的体重图会更新。`
}

// The latest body weight in kg on or before a day; undefined while loading.
export function useWeightKg(day: string): number | null | undefined {
  const { data } = useView<Measurement[]>('measurements')
  return data === undefined ? undefined : weightOn(data, day)
}

const fmt = (n: number) => n.toLocaleString('en-US')

// "消耗约 1,850 千卡" for a set of records, from the latest body weight.
export function BurnLine({ entries, day, label }: { entries: Entry[]; day: string; label: string }) {
  const kg = useWeightKg(day)
  if (kg === undefined || entries.length === 0) return null
  if (kg === null)
    return <p className={s.burnLine}>记一次体重就能算{label}消耗的热量，比如在下面输入“体重 70kg”。</p>
  const b = burn(entries, kg)
  if (!b.total) return null
  const parts = (
    [
      ['健身', b.bySport.gym],
      ['抱石', b.bySport.climb],
      ['高尔夫', b.bySport.golf],
      ['滑雪', b.bySport.ski],
    ] as const
  ).filter(([, n]) => n > 0)
  return (
    <p className={s.burnLine} title={`估算：MET × 体重 × 小时。健身 ${MET.gym}，抱石 ${MET.climb}，高尔夫下场 ${MET.golfCourse}、练习场 ${MET.golfRange}，滑雪 ${MET.ski}（含坐缆车）。没写时长的抱石、高尔夫和滑雪按 1 小时，健身按每组 3 分钟。`}>
      {label}消耗约 <b>{fmt(b.total)}</b> 千卡
      {parts.length > 1 && <span className={s.muted}> · {parts.map(([n, v]) => `${n} ${fmt(v)}`).join(' · ')}</span>}
      <span className={s.muted}>（估算）</span>
    </p>
  )
}

// Body weight over time on the progress page, from the body measurements
// (typed in the log box, or entered under 回顾 › 体测与成就).
export function WeightCard() {
  const { settings } = useSettings()
  const unit = settings.weightUnit
  const { data } = useView<Measurement[]>('measurements')
  if (data === undefined) return null
  const points = data
    .filter((r) => r.kg !== null)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((r) => ({ x: r.date, y: round(convertWeight(r.kg!, 'kg', unit), 1) }))
  return (
    <section className={s.card}>
      <div className={s.cardHead}>
        <h2 className={s.cardTitle} style={{ margin: 0 }}>
          体重
        </h2>
        {points.length > 0 && (
          <span className={s.muted}>
            {points.at(-1)!.y} {unit}
            {points.length > 1 && ` · 比 ${formatShort(points[0].x)} ${signed(round(points.at(-1)!.y - points[0].y, 1))} ${unit}`}
          </span>
        )}
      </div>
      {points.length === 0 ? (
        <p className={s.muted}>还没有体重记录。在「记录」页输入“体重 70kg”就能记一次。</p>
      ) : points.length === 1 ? (
        <p className={s.muted}>
          {formatShort(points[0].x)} 记了 {points[0].y} {unit}，再记一次就能画出变化。
        </p>
      ) : (
        <LineChart points={points} height={170} color="#7ee0c8" format={(v) => `${v} ${unit}`} />
      )}
    </section>
  )
}

function formatShort(day: string) {
  const [, m, d] = day.split('-').map(Number)
  return `${m}/${d}`
}
const signed = (n: number) => (n > 0 ? `+${n}` : String(n))
