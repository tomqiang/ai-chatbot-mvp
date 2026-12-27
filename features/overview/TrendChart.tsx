'use client'

import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { daysBetween, formatDay, type Trend } from './resources'
import styles from './resources.module.css'

const W = 640
const H = 250
const LEFT = 14
const RIGHT = 14
const TOP = 36
const BOTTOM = 30

// 一条累计线、一条上限虚线、一段「照这个速度」的点线。点一下或按左右键看某一天。
export function TrendChart({
  trend,
  today,
  limit,
  limitLabel,
  title,
  format,
  flow,
}: {
  trend: Trend
  today: string
  limit: number | null
  limitLabel: string
  title: string
  format: (n: number) => string
  flow: boolean // true：每天在加，读数里带「当天多少」
}) {
  const box = useRef<SVGSVGElement>(null)
  const [picked, setPicked] = useState<number | null>(null)
  const { points, start, end, guess } = trend
  const last = points[points.length - 1]
  const span = Math.max(1, daysBetween(start, end))
  const top = Math.max(limit ?? 0, last.value, guess ?? 0) * (limit === null ? 1.15 : 1) || 1

  const x = (date: string) => LEFT + (daysBetween(start, date) / span) * (W - LEFT - RIGHT)
  const y = (value: number) => H - BOTTOM - (value / top) * (H - TOP - BOTTOM)
  const line = points.map((p) => `${x(p.date).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ')

  const pick = (event: PointerEvent) => {
    const rect = box.current?.getBoundingClientRect()
    if (!rect || rect.width === 0) return
    const at = ((event.clientX - rect.left) / rect.width) * W
    let best = 0
    points.forEach((p, i) => {
      if (Math.abs(x(p.date) - at) < Math.abs(x(points[best].date) - at)) best = i
    })
    setPicked(best)
  }
  const step = (event: KeyboardEvent) => {
    const move = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0
    if (!move) return
    event.preventDefault()
    setPicked((now) => Math.min(points.length - 1, Math.max(0, (now ?? points.length - 1) + move)))
  }

  const at = picked === null ? null : points[Math.min(picked, points.length - 1)]
  const before = picked ? points[Math.min(picked, points.length - 1) - 1]?.value ?? 0 : 0
  const reading = at
    ? flow
      ? `${formatDay(at.date)}：当天 ${format(at.value - before)}，累计 ${format(at.value)}`
      : `${formatDay(at.date)}：${format(at.value)}`
    : '点图上任意一天，看那天的数。'

  const todayX = x(today)
  return (
    <div className={styles.chart}>
      <svg
        ref={box}
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`${title}走势，到今天 ${format(last.value)}${limit === null ? '' : `，${limitLabel}`}。按左右键看每天。`}
        tabIndex={0}
        onKeyDown={step}
        onPointerDown={pick}
        onPointerMove={pick}
        onPointerLeave={(event) => event.pointerType === 'mouse' && setPicked(null)}
      >
        <line className={styles.axis} x1={LEFT} x2={W - RIGHT} y1={y(0)} y2={y(0)} />
        {limit !== null && (
          <>
            <line className={styles.limit} x1={LEFT} x2={W - RIGHT} y1={y(limit)} y2={y(limit)} />
            <text className={styles.limitText} x={LEFT} y={y(limit) - 10}>
              {limitLabel}
            </text>
          </>
        )}
        {points.length > 1 && (
          <>
            <polygon className={styles.area} points={`${x(points[0].date)},${y(0)} ${line} ${x(last.date)},${y(0)}`} />
            <polyline className={styles.line} points={line} />
          </>
        )}
        {guess !== null && daysBetween(last.date, end) > 0 && (
          <line className={styles.guess} x1={x(last.date)} y1={y(last.value)} x2={x(end)} y2={y(guess)} />
        )}
        {at && <line className={styles.cursor} x1={x(at.date)} x2={x(at.date)} y1={TOP} y2={y(0)} />}
        <circle className={styles.dot} cx={x((at ?? last).date)} cy={y((at ?? last).value)} r="8" />
        {todayX - LEFT > 165 && (
          <text className={styles.tick} x={LEFT} y={H - 6}>
            {formatDay(start)}
          </text>
        )}
        <text
          className={styles.tick}
          x={Math.min(W - RIGHT, Math.max(LEFT, todayX))}
          y={H - 6}
          textAnchor={todayX > W - 60 ? 'end' : todayX < 40 ? 'start' : 'middle'}
        >
          今天
        </text>
        {W - RIGHT - todayX > 165 && (
          <text className={styles.tick} x={W - RIGHT} y={H - 6} textAnchor="end">
            {formatDay(end)}
          </text>
        )}
      </svg>
      <p className={styles.reading} aria-live="polite">
        {reading}
      </p>
    </div>
  )
}
