'use client'

import { useEffect, useRef, useState } from 'react'
import { parseDay } from '../lib/dates'
import type { Point } from '../lib/stats'
import s from './workout.module.css'

// A small responsive line chart. X is real time, so gaps between sessions
// show as gaps. Tap or hover a point to read its value.
export function LineChart({
  points,
  color,
  height = 200,
  step = false,
  format = (v) => String(v),
  xLabel = (x) => {
    const d = parseDay(x)
    return `${d.getMonth() + 1}/${d.getDate()}`
  },
}: {
  points: Point[]
  color: string
  height?: number
  step?: boolean
  format?: (v: number) => string
  xLabel?: (x: string) => string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(340)
  const [active, setActive] = useState<number | null>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(200, Math.round(entry.contentRect.width))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  if (points.length === 0) return <div className={s.chartEmpty}>这段时间还没有数据</div>

  const padL = 40
  const padR = 14
  const padT = 16
  const padB = 26
  const xs = points.map((p) => parseDay(p.x).getTime())
  let x0 = Math.min(...xs)
  let x1 = Math.max(...xs)
  if (x0 === x1) {
    x0 -= 86400000 * 3
    x1 += 86400000 * 3
  }
  const ys = points.map((p) => p.y)
  let lo = Math.min(...ys)
  let hi = Math.max(...ys)
  const pad = (hi - lo) * 0.15 || Math.max(1, Math.abs(hi) * 0.1)
  lo -= pad
  hi += pad
  if (step) {
    lo = Math.floor(lo)
    hi = Math.ceil(hi)
  }
  const X = (t: number) => padL + ((width - padL - padR) * (t - x0)) / (x1 - x0)
  const Y = (v: number) => padT + ((height - padT - padB) * (hi - v)) / (hi - lo)
  let pts = points.map((p, i) => [X(xs[i]), Y(p.y)] as const)
  const dots = pts
  if (step) {
    const out: (readonly [number, number])[] = []
    pts.forEach((p, i) => {
      if (i) out.push([p[0], pts[i - 1][1]])
      out.push(p)
    })
    pts = out
  }
  const line = pts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')
  const bottom = height - padB
  const ticks = [0, 0.5, 1].map((t) => hi - (hi - lo) * t)
  const xTicks = points.length <= 2 ? points.map((p) => p.x) : [points[0].x, points[Math.floor(points.length / 2)].x, points[points.length - 1].x]
  const gid = `g${color.replace(/[^a-z0-9]/gi, '')}`
  const shown = active ?? points.length - 1
  const ap = dots[shown]

  return (
    <div ref={ref} className={s.chart} onMouseLeave={() => setActive(null)}>
      <svg width={width} height={height} role="img" aria-label="折线图">
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={color} stopOpacity="0.32" />
            <stop offset="1" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        {ticks.map((v, i) => (
          <g key={i}>
            <line x1={padL} x2={width - padR} y1={Y(v)} y2={Y(v)} stroke="rgba(255,255,255,0.07)" />
            <text x={padL - 8} y={Y(v) + 4} fontSize="11" textAnchor="end" fill="rgba(255,255,255,0.42)">
              {format(step ? Math.round(v) : Math.round(v * 10) / 10)}
            </text>
          </g>
        ))}
        {xTicks.map((x, i) => (
          <text
            key={x + i}
            x={X(parseDay(x).getTime())}
            y={height - 6}
            fontSize="11"
            textAnchor={i === 0 && xTicks.length > 1 ? 'start' : i === xTicks.length - 1 && xTicks.length > 1 ? 'end' : 'middle'}
            fill="rgba(255,255,255,0.42)"
          >
            {xLabel(x)}
          </text>
        ))}
        {pts.length > 1 && <polygon fill={`url(#${gid})`} points={`${pts[0][0]},${bottom} ${line} ${pts[pts.length - 1][0]},${bottom}`} />}
        <polyline fill="none" stroke={color} strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" points={line} />
        {dots.map((p, i) => (
          <circle key={i} cx={p[0]} cy={p[1]} r={i === shown ? 5 : 3} fill={i === shown ? color : '#07080c'} stroke={color} strokeWidth="2" />
        ))}
        {ap && (
          <g>
            <line x1={ap[0]} x2={ap[0]} y1={padT} y2={bottom} stroke="rgba(255,255,255,0.15)" strokeDasharray="3 4" />
          </g>
        )}
        {/* wide invisible targets so a finger can hit a point */}
        {dots.map((p, i) => {
          const prev = i > 0 ? (dots[i - 1][0] + p[0]) / 2 : padL
          const next = i < dots.length - 1 ? (dots[i + 1][0] + p[0]) / 2 : width - padR
          return (
            <rect
              key={`h${i}`}
              x={prev}
              y={0}
              width={Math.max(1, next - prev)}
              height={height}
              fill="transparent"
              onMouseEnter={() => setActive(i)}
              onClick={() => setActive(i)}
            />
          )
        })}
      </svg>
      {ap && (
        <div className={s.tip} style={{ left: Math.min(Math.max(ap[0], 50), width - 50), borderColor: color }}>
          <b>{format(points[shown].y)}</b> <span>{xLabel(points[shown].x)}</span>
        </div>
      )}
    </div>
  )
}

// Left/right spread of shots: each dot is one shot, x = left (-) / right (+), y = carry.
export function Scatter({ points, color, unit }: { points: { offline: number; carry: number }[]; color: string; unit: string }) {
  const size = 180
  const maxOff = Math.max(10, ...points.map((p) => Math.abs(p.offline)))
  const carries = points.map((p) => p.carry)
  const lo = Math.min(...carries) - 3
  const hi = Math.max(...carries) + 3
  const X = (v: number) => size / 2 + (v / maxOff) * (size / 2 - 14)
  const Y = (v: number) => 12 + ((size - 24) * (hi - v)) / (hi - lo || 1)
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label="落点散布">
      <rect x="0.5" y="0.5" width={size - 1} height={size - 1} rx="14" fill="rgba(255,255,255,0.03)" stroke="rgba(255,255,255,0.08)" />
      <line x1={size / 2} x2={size / 2} y1="8" y2={size - 8} stroke="rgba(255,255,255,0.14)" strokeDasharray="3 4" />
      <text x="8" y={size - 8} fontSize="10" fill="rgba(255,255,255,0.4)">
        左 {Math.round(maxOff)}
      </text>
      <text x={size - 8} y={size - 8} fontSize="10" textAnchor="end" fill="rgba(255,255,255,0.4)">
        右 {Math.round(maxOff)} {unit}
      </text>
      {points.map((p, i) => (
        <circle key={i} cx={X(p.offline)} cy={Y(p.carry)} r="4" fill={color} fillOpacity="0.75" />
      ))}
    </svg>
  )
}
