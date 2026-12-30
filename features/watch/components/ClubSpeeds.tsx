'use client'

import { useState } from 'react'
import type { ClubTrend } from '../details'
import { clubOf } from '../reading'
import s from './watch.module.css'

const kmh = (v: number) => (v * 3.6).toFixed(1)
const label = (d: string) => `${Number(d.slice(5, 7))} 月 ${Number(d.slice(8))} 日`

/** 同一支杆每场的平均手速。只比同一支杆，试挥和没读数的不算。 */
export function ClubSpeeds({ clubs }: { clubs: ClubTrend[] }) {
  const [picked, setPicked] = useState<string | null>(null)
  const [on, setOn] = useState<number | null>(null)
  const club = clubOf(clubs, picked)
  if (!club) return null
  const points = club.points.slice(-24)
  const at = points[on ?? points.length - 1] ?? points[points.length - 1]
  const w = 320, h = 104, side = 14
  const speeds = points.map((p) => p.hand * 3.6)
  // 只看相对变化，不从零开始；差得很小也至少留 2 公里/时的高度，免得把抖动放大。
  const middle = (Math.max(...speeds) + Math.min(...speeds)) / 2
  const half = Math.max(1, (Math.max(...speeds) - Math.min(...speeds)) / 2)
  const x = (i: number) => (points.length === 1 ? w / 2 : side + (i * (w - side * 2)) / (points.length - 1))
  const y = (v: number) => h / 2 - ((v - middle) / half) * (h / 2 - 14)
  const balls = points.reduce((n, p) => n + p.count, 0)
  return (
    <div className={s.trend}>
      {clubs.length > 1 && (
        <div className={s.clubs} role="group" aria-label="选球杆">
          {clubs.map((c) => (
            <button key={c.club} type="button" aria-pressed={c === club} onClick={() => { setPicked(c.club); setOn(null) }}>{c.club}</button>
          ))}
        </div>
      )}
      <h3>{club.club} · 平均手速（公里/时，估算）</h3>
      <svg viewBox={`0 0 ${w} ${h}`} role="img"
        aria-label={`${club.club}，${points.length} 场，从 ${label(points[0].day)}约 ${kmh(points[0].hand)} 到 ${label(points[points.length - 1].day)}约 ${kmh(points[points.length - 1].hand)} 公里/时`}>
        {points.length > 1 && <polyline points={points.map((p, i) => `${x(i)},${y(speeds[i])}`).join(' ')} />}
        {points.map((p, i) => (
          <g key={p.id} onMouseEnter={() => setOn(i)} onClick={() => setOn(i)}>
            <rect x={x(i) - Math.max(6, w / points.length / 2)} y={0} width={Math.max(12, w / points.length)} height={h} fill="transparent" />
            <circle cx={x(i)} cy={y(speeds[i])} r={p === at ? 6 : 4} />
          </g>
        ))}
      </svg>
      {points.length > 1 && <p className={s.ends} aria-hidden><span>{label(points[0].day)}</span><span>{label(points[points.length - 1].day)}</span></p>}
      <p className={s.read}>
        {label(at.day)}约 <b>{kmh(at.hand)}</b> 公里/时，{at.count} 球有读数。
        {points.length > 1 ? `共 ${points.length} 场 ${balls} 球。` : '再打一场满 10 球的，就能看走势。'}
      </p>
    </div>
  )
}
