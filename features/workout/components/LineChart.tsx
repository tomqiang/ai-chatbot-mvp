'use client'

import { useEffect, useState } from 'react'
import { parseDay } from '../lib/dates'
import type { DispersionClub, DispersionShot, Point } from '../lib/stats'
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
  // The chart box is only there once there is data, so follow the element, not the first render.
  const [box, setBox] = useState<HTMLDivElement | null>(null)
  const [width, setWidth] = useState(340)
  const [active, setActive] = useState<number | null>(null)

  useEffect(() => {
    if (!box) return
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(200, Math.round(entry.contentRect.width))))
    ro.observe(box)
    return () => ro.disconnect()
  }, [box])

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
  const shown = Math.min(active ?? points.length - 1, points.length - 1)
  const ap = dots[shown]

  return (
    <div ref={setBox} className={s.chart} onMouseLeave={() => setActive(null)}>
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

const CLUB_COLORS = ['#5aa9e6', '#e0567f', '#7ee0a1', '#f2b84b', '#b58cf2', '#5fd3d3', '#f28c5a', '#9fb4c7', '#e6e65a', '#d98ad9']

// A ring holding about 68% of a club's shots, tilted along how they spread
// (from the covariance of the points on screen; k = 1.51 for two dimensions).
function ringOf(pts: { x: number; y: number }[]) {
  if (pts.length < 3) return null
  const n = pts.length
  const mx = pts.reduce((a, p) => a + p.x, 0) / n
  const my = pts.reduce((a, p) => a + p.y, 0) / n
  let vx = 0
  let vy = 0
  let c = 0
  for (const p of pts) {
    vx += (p.x - mx) ** 2
    vy += (p.y - my) ** 2
    c += (p.x - mx) * (p.y - my)
  }
  vx /= n - 1
  vy /= n - 1
  c /= n - 1
  const half = (vx + vy) / 2
  const d = Math.sqrt(((vx - vy) / 2) ** 2 + c ** 2)
  const k = 1.51
  return {
    cx: mx,
    cy: my,
    rx: Math.max(4, k * Math.sqrt(Math.max(half + d, 0))),
    ry: Math.max(4, k * Math.sqrt(Math.max(half - d, 0))),
    angle: (Math.atan2(2 * c, vx - vy) / 2) * (180 / Math.PI),
  }
}

// Where the shots landed, drawn to scale from the tee: x = left / right,
// y = distance. Each club has its own colour and a ring around about two
// thirds of its shots: the smaller the ring, the tighter the group.
export function Dispersion({ clubs, unit, initial }: { clubs: DispersionClub[]; unit: string; initial: string | null }) {
  const [hidden, setHidden] = useState<Set<string>>(() => new Set(initial && clubs.length > 3 ? clubs.map((c) => c.club).filter((c) => c !== initial) : []))
  const hasTotal = clubs.some((c) => c.shots.some((x) => x.total !== null))
  const [useTotal, setUseTotal] = useState(false)
  const W = 340
  const H = 340
  const left = 18
  const bottom = 26
  const shown = clubs
    .map((c, i) => ({ ...c, color: CLUB_COLORS[i % CLUB_COLORS.length] }))
    .filter((c) => !hidden.has(c.club))
  const dist = (x: DispersionShot) => (useTotal ? x.total : x.carry)
  const all = shown.flatMap((c) => c.shots.flatMap((x) => (dist(x) === null ? [] : [{ d: dist(x)!, s: x.side ?? 0 }])))
  const step = 50
  const maxD = Math.max(100, Math.ceil((Math.max(0, ...all.map((p) => p.d)) * 1.05) / step) * step)
  const maxS = Math.max(step, Math.ceil(Math.max(0, ...all.map((p) => Math.abs(p.s))) / step) * step)
  const scale = Math.min((H - bottom - 12) / maxD, (W - 2 * left) / (2 * maxS))
  const ox = W / 2
  const oy = H - bottom
  const X = (v: number) => ox + v * scale
  const Y = (v: number) => oy - v * scale
  const rings: number[] = []
  for (let r = step; r <= maxD; r += step) rings.push(r)
  const sideLines: number[] = []
  for (let v = -Math.floor((W / 2 - left) / scale / step) * step; v <= (W / 2 - left) / scale; v += step) sideLines.push(v)
  const latest = clubs.reduce((d, c) => c.shots.reduce((dd, x) => (x.date > dd ? x.date : dd), d), '')
  const anyCurve = shown.some((c) => c.sideFrom === 'curve' && c.shots.some((x) => x.side !== null))
  const noSide = shown.filter((c) => c.shots.every((x) => x.side === null)).map((c) => c.club)
  const toggle = (club: string) =>
    setHidden((old) => {
      const next = new Set(old)
      if (next.has(club)) next.delete(club)
      else next.add(club)
      return next
    })
  return (
    <div>
      {hasTotal && (
        <div className={s.metricTabs}>
          <button type="button" className={!useTotal ? s.metricOn : ''} onClick={() => setUseTotal(false)}>
            Carry
          </button>
          <button type="button" className={useTotal ? s.metricOn : ''} onClick={() => setUseTotal(true)}>
            Total
          </button>
        </div>
      )}
      <svg width="100%" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="落点分布" style={{ display: 'block', maxWidth: 480, margin: '0 auto' }}>
        <defs>
          <clipPath id="disp-clip">
            <rect x="0" y="0" width={W} height={oy} />
          </clipPath>
        </defs>
        {sideLines.map((v) => (
          <g key={`s${v}`}>
            <line x1={X(v)} x2={X(v)} y1="8" y2={oy} stroke={v === 0 ? 'rgba(255,255,255,0.35)' : 'rgba(255,255,255,0.08)'} strokeDasharray={v === 0 ? undefined : '3 4'} />
            <text x={X(v)} y={H - 8} fontSize="10" textAnchor="middle" fill="rgba(255,255,255,0.45)">
              {v === 0 ? '0' : `${v < 0 ? 'L' : 'R'}${Math.abs(v)}`}
            </text>
          </g>
        ))}
        <g clipPath="url(#disp-clip)">
          {rings.map((r) => (
            <path key={r} d={`M ${X(-r)} ${oy} A ${r * scale} ${r * scale} 0 0 1 ${X(r)} ${oy}`} fill="none" stroke="rgba(255,255,255,0.1)" strokeDasharray="5 5" />
          ))}
        </g>
        <line x1="8" x2={W - 8} y1={oy} y2={oy} stroke="rgba(255,255,255,0.15)" />
        {rings.map((r) => (
          <text key={`t${r}`} x={ox - 4} y={Y(r) - 3} fontSize="10" textAnchor="end" fill="rgba(255,255,255,0.45)">
            {r}
          </text>
        ))}
        {shown.map((c) => {
          const pts = c.shots.flatMap((x) => (dist(x) === null || x.side === null ? [] : [{ x: X(x.side), y: Y(dist(x)!) }]))
          const ring = ringOf(pts)
          return ring ? (
            <ellipse
              key={`r${c.club}`}
              cx={ring.cx}
              cy={ring.cy}
              rx={ring.rx}
              ry={ring.ry}
              transform={`rotate(${ring.angle} ${ring.cx} ${ring.cy})`}
              fill={c.color}
              fillOpacity="0.1"
              stroke={c.color}
              strokeOpacity="0.8"
              strokeWidth="1.5"
            />
          ) : null
        })}
        {shown.map((c) =>
          c.shots.map((x, i) =>
            dist(x) === null ? null : (
              <circle
                key={`${c.club}-${i}`}
                cx={X(x.side ?? 0)}
                cy={Y(dist(x)!)}
                r={x.date === latest ? 4.5 : 3.8}
                fill={c.color}
                fillOpacity={x.date === latest ? 0.95 : 0.55}
                stroke="rgba(0,0,0,0.35)"
                strokeWidth="0.8"
              />
            )
          )
        )}
      </svg>
      <div className={s.clubLegend}>
        {clubs.map((c, i) => {
          const ds = c.shots.map(dist).filter((v): v is number => v !== null)
          const avg = ds.length ? Math.round(ds.reduce((a, b) => a + b, 0) / ds.length) : null
          const sides = c.shots.map((x) => x.side).filter((v): v is number => v !== null)
          const sd = (v: number[]) => (v.length < 2 ? null : Math.sqrt(v.reduce((a, x) => a + (x - v.reduce((p, q) => p + q, 0) / v.length) ** 2, 0) / (v.length - 1)))
          const spreadD = sd(ds)
          const spreadS = sd(sides)
          const off = hidden.has(c.club)
          return (
            <button key={c.club} type="button" className={`${s.clubRow} ${off ? s.clubOff : ''}`} onClick={() => toggle(c.club)} aria-pressed={!off}>
              <span className={s.clubDot} style={{ background: CLUB_COLORS[i % CLUB_COLORS.length] }} />
              <span className={s.clubName}>{c.club}</span>
              <span className={s.clubNums}>
                {ds.length} 球 · 平均 {avg ?? '–'} {unit}
                {spreadD !== null ? ` · 远近 ±${Math.round(spreadD)}` : ''}
                {spreadS !== null ? ` · 左右 ±${Math.round(spreadS)}` : ''}
              </span>
            </button>
          )
        })}
      </div>
      <p className={s.hint}>
        圈里大约是三分之二的球，圈越小越集中。亮点是最近一天的球。点上面的球杆可以隐藏或显示。
        {anyCurve ? '没记偏左右的球杆，左右用弯曲来画。' : ''}
        {noSide.length ? `${noSide.join('、')}没有左右数据，画在中线上。` : ''}
      </p>
    </div>
  )
}
