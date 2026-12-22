'use client'

import { useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import type { Hold } from '../lib/schema'
import s from './climb.module.css'

interface Box {
  x: number
  y: number
  k: number // 照片的 1 像素等于屏幕的几像素
}

// 把线放到画面中间：照片里只有一小块是这条线时，自动靠近。
function frame(w: number, h: number, cw: number, ch: number, holds: Hold[], whole: boolean, top: number): Box {
  const fit = Math.min(cw / w, ch / h)
  if (whole || holds.length < 2) return { k: fit, x: (cw - w * fit) / 2, y: (ch - h * fit) / 2 }
  const xs = holds.map((p) => p.x * w)
  const ys = holds.map((p) => p.y * h)
  const room = 44 // 圈和数字占的边
  const spanX = Math.max(1, Math.max(...xs) - Math.min(...xs))
  const spanY = Math.max(1, Math.max(...ys) - Math.min(...ys))
  const k = Math.max(fit, Math.min((cw - room * 2) / spanX, (ch - top - room * 2) / spanY, fit * 4))
  const place = (size: number, view: number, mid: number) => (size * k <= view ? (view - size * k) / 2 : Math.min(0, Math.max(view - size * k, mid)))
  return {
    k,
    x: place(w, cw, cw / 2 - ((Math.max(...xs) + Math.min(...xs)) / 2) * k),
    // 上面有标题挡着，允许整体往下让一点
    y: Math.min(top, Math.max(ch - h * k, (ch + top) / 2 - ((Math.max(...ys) + Math.min(...ys)) / 2) * k)),
  }
}

// 没有照片时画的一面仰角墙。
function Wall() {
  return (
    <svg viewBox="0 0 300 400" preserveAspectRatio="none" width="100%" height="100%" aria-hidden="true">
      <rect width="300" height="400" fill="#2b3140" />
      <path d="M0 0H300V60L80 110 0 80Z" fill="#424a5b" />
      <path d="M80 110 300 60V280L50 400H0V80Z" fill="#5d6575" />
      <path d="M0 80 80 110 50 400H0Z" fill="#363d4c" />
      <path d="M50 400 300 280V400Z" fill="#747d8e" />
    </svg>
  )
}

export function Stage({
  photo,
  w,
  h,
  holds,
  whole = false,
  top = 0,
  falls,
  crux,
  selected,
  range,
  numbersOnly = false,
  onPoint,
  onGrab,
  children,
}: {
  photo: string | null
  w: number
  h: number
  holds: Hold[]
  whole?: boolean
  top?: number
  falls?: number[]
  crux?: number | null
  selected?: string | null
  range?: [number, number]
  numbersOnly?: boolean
  // 点了一下：最近的岩点（够近才有）和照片上的位置
  onPoint?: (hold: Hold | null, x: number, y: number) => void
  onGrab?: (hold: Hold, x: number, y: number) => void
  children?: ReactNode
}) {
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState<[number, number] | null>(null)
  const [broken, setBroken] = useState<string | null>(null)
  const press = useRef<{ id: number; x: number; y: number; hold: Hold | null; moved: boolean } | null>(null)

  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const read = () => setSize([el.clientWidth, el.clientHeight])
    read()
    const watch = new ResizeObserver(read)
    watch.observe(el)
    return () => watch.disconnect()
  }, [])

  const [cw, ch] = size ?? [0, 0]
  const f = frame(w, h, cw || 1, ch || 1, holds, whole, top)
  const pos = holds.map((p) => ({ x: f.x + p.x * w * f.k, y: f.y + p.y * h * f.k }))
  let gap = 80
  pos.forEach((p, i) => pos.slice(i + 1).forEach((q) => (gap = Math.min(gap, Math.hypot(p.x - q.x, p.y - q.y)))))
  const r = Math.max(13, Math.min(28, gap * 0.44))

  const where = (e: PointerEvent) => {
    const rect = box.current!.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }
  const clamp = (n: number) => Math.min(1, Math.max(0, n))
  const near = (x: number, y: number, reach: number) => {
    let best = -1
    let dist = reach
    pos.forEach((p, i) => {
      const d = Math.hypot(p.x - x, p.y - y)
      if (d < dist) [best, dist] = [i, d]
    })
    return best < 0 ? null : holds[best]
  }

  return (
    <div
      ref={box}
      className={`${s.stage} ${onPoint ? s.tappable : ''}`}
      onPointerDown={(e) => {
        if (!onPoint || !e.isPrimary || (e.target as HTMLElement).closest('button, a')) return
        const p = where(e)
        if (onGrab) e.currentTarget.setPointerCapture(e.pointerId)
        press.current = { id: e.pointerId, ...p, hold: near(p.x, p.y, onGrab ? r + 8 : 70), moved: false }
      }}
      onPointerMove={(e) => {
        const at = press.current
        if (!at || at.id !== e.pointerId) return
        const p = where(e)
        if (Math.hypot(p.x - at.x, p.y - at.y) > 7) at.moved = true
        if (at.moved && at.hold && onGrab) onGrab(at.hold, clamp((p.x - f.x) / (w * f.k)), clamp((p.y - f.y) / (h * f.k)))
      }}
      onPointerUp={(e) => {
        const at = press.current
        press.current = null
        if (!at || at.id !== e.pointerId || at.moved) return
        const px = (at.x - f.x) / (w * f.k)
        const py = (at.y - f.y) / (h * f.k)
        if (at.hold || (px >= 0 && px <= 1 && py >= 0 && py <= 1)) onPoint?.(at.hold, px, py)
      }}
      onPointerCancel={() => (press.current = null)}
    >
      {size && (
        <>
          <div className={s.picture} style={{ left: f.x, top: f.y, width: w * f.k, height: h * f.k }}>
            {photo && broken !== photo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={photo} alt="" draggable={false} onError={() => setBroken(photo)} />
            ) : (
              <Wall />
            )}
          </div>
          <svg className={s.marks} width={cw} height={ch} aria-hidden="true">
            <polyline points={pos.map((p) => `${p.x},${p.y}`).join(' ')} className={s.path} />
            {pos.map((p, i) => {
              const n = falls?.[i] ?? 0
              const hot = crux === i + 1
              const off = range && (i + 1 < range[0] || i + 1 > range[1])
              return (
                <g key={holds[i].id} opacity={off ? 0.35 : 1}>
                  {n > 0 && <circle cx={p.x} cy={p.y} r={r + Math.min(n, 9) * 4} fill="#ff5a3c" opacity={Math.min(0.42, 0.12 + n * 0.05)} />}
                  <circle cx={p.x} cy={p.y} r={r} className={`${s.ring} ${hot ? s.hot : ''} ${i === holds.length - 1 && !hot ? s.topRing : ''} ${selected === holds[i].id ? s.picked : ''}`} />
                </g>
              )
            })}
          </svg>
          {pos.map((p, i) => (
            <span key={holds[i].id} aria-hidden="true" className={`${s.badge} ${crux === i + 1 ? s.badgeHot : ''} ${selected === holds[i].id ? s.badgePicked : ''}`} style={{ left: p.x + r * 0.72, top: p.y - r * 0.72 }}>
              {i === holds.length - 1 && !numbersOnly ? '顶' : i + 1}
            </span>
          ))}
        </>
      )}
      {children}
    </div>
  )
}
