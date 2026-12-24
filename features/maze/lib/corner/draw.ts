// 《拐角有人》的画面。小偷看得见整栋房子，看得见手电的光从拐角扫过来；
// 守卫眼前一片黑，只有手电照到的地方是亮的。都是现场画的。

import { rng } from '../types'
import { makeCanvas, round, type Ctx, type Rect } from '../shell/ui'
import type { House } from './map'
import { BEAM, GRAB, seen, SMOKE, where, type Mover, type Smoke } from './rules'
import type { CornerSession } from './session'

export interface CornerTheme {
  id: string
  name: string
  floor: [string, string]
  line: string // 地砖缝
  wall: string
  face: string
  rim: string
  night: string // 小偷那边整个暗一点
  dark: string // 守卫没照到的地方
  beam: [string, string]
  back: string
  rug: string
}

export const CORNER_THEMES: CornerTheme[] = [
  { id: 'plan', name: '蓝图夜', floor: ['#1c4a78', '#1a446f'], line: 'rgba(150,205,255,0.16)', wall: '#4f8fd0', face: '#2b5f9b', rim: 'rgba(215,240,255,0.75)', night: 'rgba(8,18,46,0.16)', dark: '6,12,28', beam: ['rgba(255,238,170,0.75)', 'rgba(255,205,90,0.32)'], back: '#0d1a30', rug: 'rgba(120,190,255,0.12)' },
  { id: 'museum', name: '夜里的博物馆', floor: ['#b98b5a', '#b08250'], line: 'rgba(80,45,20,0.28)', wall: '#6b2f3c', face: '#43202b', rim: 'rgba(255,214,140,0.7)', night: 'rgba(24,14,60,0.42)', dark: '14,8,18', beam: ['rgba(255,240,190,0.7)', 'rgba(255,214,120,0.3)'], back: '#1a1016', rug: 'rgba(170,40,60,0.5)' },
  { id: 'castle', name: '月光古堡', floor: ['#7f86a8', '#777ea1'], line: 'rgba(30,30,60,0.3)', wall: '#4a4470', face: '#2f2b4e', rim: 'rgba(200,200,255,0.55)', night: 'rgba(18,20,70,0.4)', dark: '9,9,22', beam: ['rgba(255,236,175,0.75)', 'rgba(255,200,95,0.3)'], back: '#14132a', rug: 'rgba(90,60,150,0.45)' },
]

const TAU = Math.PI * 2
const THIEF = '#ff6b5e'
const GUARD = '#ffd86a'
export const ROLE_COLOR = { thief: THIEF, guard: GUARD }

export interface CornerView {
  floor: { key: string; img: HTMLCanvasElement } | null
  dim: { key: string; img: HTMLCanvasElement; c: Ctx } | null
  known: { house: House | null; seen: Float32Array } // 守卫照到过的格子
  x: number // 搭档画在哪：慢慢滑过去
  y: number
  look: number
  show: number // 搭档现身多少
  cam: [number, number] | null
  time: number
}

export function newCornerView(): CornerView {
  return { floor: null, dim: null, known: { house: null, seen: new Float32Array(0) }, x: -1, y: -1, look: 0, show: 0, cam: null, time: 0 }
}

function floorImage(m: House, T: number, scale: number, th: CornerTheme): HTMLCanvasElement {
  const { w, h, wall } = m
  const [img, c] = makeCanvas(w * T * scale, h * T * scale)
  c.scale(scale, scale)
  const r = rng(w * 77 + m.doors[0] * 5 + m.post)
  c.fillStyle = th.wall
  c.fillRect(0, 0, w * T, h * T)
  for (let i = 0; i < w * h; i++) {
    if (wall[i]) continue
    const [x, y] = [i % w, Math.floor(i / w)]
    c.fillStyle = th.floor[(x + y) % 2]
    c.fillRect(x * T, y * T, T + 0.5, T + 0.5)
    c.strokeStyle = th.line
    c.lineWidth = Math.max(0.6, T * 0.025)
    c.strokeRect(x * T, y * T, T, T)
    if (r() > 0.75) {
      c.beginPath()
      c.moveTo(x * T + T * r(), y * T + T * 0.2)
      c.lineTo(x * T + T * r(), y * T + T * 0.8)
      c.stroke()
    }
  }
  // 小屋里铺块地毯
  const laid = new Set<number>()
  for (let y = 1; y < h - 2; y++) {
    for (let x = 1; x < w - 2; x++) {
      const cells = [0, 1, 2].flatMap((b) => [0, 1, 2].map((k) => (y + b) * w + x + k))
      if (cells.some((i) => wall[i] || laid.has(i))) continue
      cells.forEach((i) => laid.add(i))
      c.fillStyle = th.rug
      round(c, x * T + T * 0.35, y * T + T * 0.35, T * 2.3, T * 2.3, T * 0.3)
      c.fill()
      c.strokeStyle = th.rim
      c.globalAlpha = 0.35
      c.lineWidth = T * 0.05
      round(c, x * T + T * 0.55, y * T + T * 0.55, T * 1.9, T * 1.9, T * 0.2)
      c.stroke()
      c.globalAlpha = 1
    }
  }
  const is = (x: number, y: number) => x < 0 || y < 0 || x >= w || y >= h || wall[y * w + x]
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!is(x, y)) continue
      if (y + 1 < h && !is(x, y + 1)) {
        c.fillStyle = th.face
        c.fillRect(x * T, y * T + T * 0.7, T + 0.5, T * 0.3)
        c.fillStyle = 'rgba(0,0,10,0.3)'
        c.fillRect(x * T, y * T + T, T + 0.5, T * 0.14)
      }
      c.strokeStyle = th.rim
      c.lineWidth = Math.max(1, T * 0.045)
      c.beginPath()
      const low = y + 1 < h && !is(x, y + 1) ? 0.7 : 1
      if (!is(x, y - 1)) {
        c.moveTo(x * T, y * T)
        c.lineTo(x * T + T, y * T)
      }
      if (!is(x, y + 1)) {
        c.moveTo(x * T, y * T + T * low)
        c.lineTo(x * T + T, y * T + T * low)
      }
      if (!is(x - 1, y)) {
        c.moveTo(x * T, y * T)
        c.lineTo(x * T, y * T + T)
      }
      if (!is(x + 1, y)) {
        c.moveTo(x * T + T, y * T)
        c.lineTo(x * T + T, y * T + T)
      }
      c.stroke()
    }
  }
  return img
}

// 从一点往外看，碰到墙就停。a0 到 a1 是角度范围。
export function fan(m: House, x: number, y: number, a0: number, a1: number, reach: number, smoke: Smoke | null, deep = 0.32): [number, number][] {
  const out: [number, number][] = []
  const n = Math.max(24, Math.ceil(((a1 - a0) / TAU) * 420))
  const outside = smoke && Math.hypot(x - smoke.x, y - smoke.y) > SMOKE.r * 0.8
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n
    const [dx, dy] = [Math.cos(a), Math.sin(a)]
    let cx = Math.floor(x)
    let cy = Math.floor(y)
    const tx = Math.abs(1 / (dx || 1e-9))
    const ty = Math.abs(1 / (dy || 1e-9))
    let mx = (dx > 0 ? cx + 1 - x : x - cx) * tx
    let my = (dy > 0 ? cy + 1 - y : y - cy) * ty
    let d = 0
    while (d < reach) {
      if (mx < my) {
        d = mx
        mx += tx
        cx += dx > 0 ? 1 : -1
      } else {
        d = my
        my += ty
        cy += dy > 0 ? 1 : -1
      }
      if (cx < 0 || cy < 0 || cx >= m.w || cy >= m.h || m.wall[cy * m.w + cx]) break
    }
    d = Math.min(d + deep, reach)
    if (outside) {
      // 烟雾挡光
      const b = (smoke.x - x) * dx + (smoke.y - y) * dy
      const off = (smoke.x - x) ** 2 + (smoke.y - y) ** 2 - b * b
      const R = SMOKE.r * 0.8
      if (b > 0 && off < R * R) d = Math.min(d, b - Math.sqrt(R * R - off) + 0.35)
    }
    out.push([x + dx * d, y + dy * d])
  }
  return out
}

function trace(c: Ctx, pts: [number, number][], T: number, from?: [number, number]) {
  c.beginPath()
  if (from) c.moveTo(from[0] * T, from[1] * T)
  pts.forEach(([x, y], i) => (i || from ? c.lineTo(x * T, y * T) : c.moveTo(x * T, y * T)))
  c.closePath()
}

export function thiefArt(c: Ctx, x: number, y: number, s: number, look: number, step: number, bag: number) {
  c.save()
  c.translate(x, y)
  c.scale(s, s)
  c.fillStyle = 'rgba(0,0,10,0.35)'
  c.beginPath()
  c.ellipse(0, 19, 16, 5, 0, 0, TAU)
  c.fill()
  const hop = Math.abs(Math.sin(step)) * 3
  c.strokeStyle = '#1c1022'
  c.lineWidth = 2.4
  c.lineCap = 'round'
  for (const k of [-1, 1]) {
    c.beginPath()
    c.moveTo(k * 6, 12)
    c.lineTo(k * 6 + Math.sin(step) * k * 4, 18)
    c.stroke()
  }
  c.translate(0, -hop)
  if (bag) {
    // 背着的口袋，越拿越鼓
    const b = 7 + bag * 1.6
    c.fillStyle = '#b98a57'
    c.beginPath()
    c.arc(-Math.cos(look) * 13, 1, b, 0, TAU)
    c.fill()
    c.stroke()
  }
  // 条纹衣服
  c.fillStyle = '#f2ece4'
  round(c, -11, -2, 22, 18, 8)
  c.fill()
  c.save()
  c.clip()
  c.fillStyle = '#2c2740'
  for (let i = 0; i < 3; i++) c.fillRect(-12, 1 + i * 6, 24, 3)
  c.restore()
  round(c, -11, -2, 22, 18, 8)
  c.stroke()
  // 兜帽和眼罩
  c.fillStyle = THIEF
  c.beginPath()
  c.moveTo(-14, -4)
  c.quadraticCurveTo(-15, -24, 2, -26)
  c.quadraticCurveTo(16, -24, 14, -4)
  c.quadraticCurveTo(0, 3, -14, -4)
  c.fill()
  c.stroke()
  const lx = Math.cos(look) * 3.5
  c.fillStyle = '#ffe3cc'
  round(c, -10 + lx, -16, 20, 10, 5)
  c.fill()
  c.fillStyle = '#241a30'
  round(c, -10 + lx, -15, 20, 7, 3.5)
  c.fill()
  c.fillStyle = '#fff'
  for (const k of [-4.5, 4.5]) {
    c.beginPath()
    c.ellipse(k + lx * 1.4, -11.5 + Math.sin(look), 2.6, 2.2, 0, 0, TAU)
    c.fill()
  }
  c.restore()
}

export function guardArt(c: Ctx, x: number, y: number, s: number, look: number, step: number) {
  c.save()
  c.translate(x, y)
  c.scale(s, s)
  c.fillStyle = 'rgba(0,0,10,0.35)'
  c.beginPath()
  c.ellipse(0, 19, 17, 5, 0, 0, TAU)
  c.fill()
  c.strokeStyle = '#10142c'
  c.lineWidth = 2.4
  c.lineCap = 'round'
  for (const k of [-1, 1]) {
    c.beginPath()
    c.moveTo(k * 6, 12)
    c.lineTo(k * 6 + Math.sin(step) * k * 4, 18)
    c.stroke()
  }
  c.translate(0, -Math.abs(Math.sin(step)) * 3)
  // 手电
  c.save()
  c.translate(Math.cos(look) * 13, 5 + Math.sin(look) * 7)
  c.rotate(look)
  c.fillStyle = '#5b6379'
  c.fillRect(-7, -3, 11, 6)
  c.fillStyle = '#fff3c0'
  c.fillRect(4, -4.5, 4, 9)
  c.restore()
  c.fillStyle = '#3f63c4'
  round(c, -12, -3, 24, 19, 8)
  c.fill()
  c.stroke()
  c.fillStyle = GUARD
  c.beginPath()
  c.arc(5, 5, 2.6, 0, TAU)
  c.fill()
  c.fillStyle = '#ffdfc2'
  c.beginPath()
  c.arc(0, -11, 11.5, 0, TAU)
  c.fill()
  c.stroke()
  const lx = Math.cos(look) * 4
  c.fillStyle = '#10142c'
  for (const k of [-4, 4]) {
    c.beginPath()
    c.arc(k + lx, -10 + Math.sin(look) * 1.6, 1.9, 0, TAU)
    c.fill()
  }
  c.beginPath()
  c.moveTo(-4 + lx, -5)
  c.quadraticCurveTo(lx, -7.5, 4 + lx, -5)
  c.stroke()
  c.fillStyle = '#2b4796'
  c.beginPath()
  c.moveTo(-13, -15)
  c.quadraticCurveTo(-13, -27, 0, -27)
  c.quadraticCurveTo(13, -27, 13, -15)
  c.closePath()
  c.fill()
  c.stroke()
  c.fillStyle = '#10142c'
  c.beginPath()
  c.ellipse(lx * 1.3, -15, 12, 3.4, 0, 0, TAU)
  c.fill()
  c.fillStyle = GUARD
  c.beginPath()
  c.arc(lx, -21, 2.8, 0, TAU)
  c.fill()
  c.restore()
}

function gemArt(c: Ctx, x: number, y: number, T: number, time: number, i: number) {
  const s = T / 40
  c.save()
  c.translate(x, y + Math.sin(time * 2.6 + i) * T * 0.05)
  c.scale(s, s)
  const g = c.createRadialGradient(0, 0, 2, 0, 0, 20)
  g.addColorStop(0, 'rgba(255,240,150,0.6)')
  g.addColorStop(1, 'rgba(255,240,150,0)')
  c.fillStyle = g
  c.beginPath()
  c.arc(0, 0, 20, 0, TAU)
  c.fill()
  c.fillStyle = ['#7fe6ff', '#ff9ad5', '#ffe066', '#9dffb0', '#c6a6ff'][i % 5]
  c.strokeStyle = '#20264a'
  c.lineWidth = 2
  c.lineJoin = 'round'
  c.beginPath()
  c.moveTo(-6, -8)
  c.lineTo(6, -8)
  c.lineTo(11, -2)
  c.lineTo(0, 10)
  c.lineTo(-11, -2)
  c.closePath()
  c.fill()
  c.stroke()
  c.fillStyle = 'rgba(255,255,255,0.65)'
  c.beginPath()
  c.moveTo(-6, -8)
  c.lineTo(0, -8)
  c.lineTo(-4, -2)
  c.lineTo(-11, -2)
  c.fill()
  c.restore()
}

export interface CornerDraw {
  scale: number
  dt: number
  theme: CornerTheme
  small: boolean
}

export function drawCorner(c: Ctx, s: CornerSession, v: CornerView, box: Rect, o: CornerDraw) {
  const { house: m, role } = s
  const th = o.theme
  v.time += o.dt
  const t = v.time
  const fit = Math.min(box.w / m.w, box.h / m.h)
  const zoom = fit < 25 // 屏幕小：镜头跟着人走，角落放一张小地图
  const T = zoom ? Math.max(30, Math.min(40, Math.min(box.w, box.h) / 8)) : fit
  const W = m.w * T
  const H = m.h * T
  const key = `${th.id}:${m.doors.join()}:${m.gems.join()}:${T.toFixed(2)}:${o.scale}`
  if (v.floor?.key !== key) v.floor = { key, img: floorImage(m, T, o.scale, th) }
  const q = Math.max(0.5, o.scale * 0.5)
  if (v.dim?.key !== key) {
    const [img, dc] = makeCanvas(W * q, H * q)
    v.dim = { key, img, c: dc }
  }
  if (v.known.house !== m) v.known = { house: m, seen: new Float32Array(m.w * m.h) }

  // 搭档：按最新的位置慢慢滑过去
  const [mx, my] = where(m, s.mate)
  if (v.x < 0 || Math.hypot(mx - v.x, my - v.y) > 2.5) [v.x, v.y] = [mx, my]
  const k = Math.min(1, o.dt * 14)
  v.x += (mx - v.x) * k
  v.y += (my - v.y) * k
  const want = Math.atan2(Math.sin(s.mate.look - v.look), Math.cos(s.mate.look - v.look))
  v.look += want * k
  const [px, py] = where(m, s.me)

  c.save()
  c.beginPath()
  c.rect(box.x, box.y, box.w, box.h)
  c.clip()
  let ox = box.x + (box.w - W) / 2
  let oy = box.y + (box.h - H) / 2
  if (zoom) {
    const hold = (at: number, view: number, all: number) => (all <= view ? (view - all) / 2 : Math.min(0, Math.max(view - all, view / 2 - at)))
    const tx = hold(px * T, box.w, W)
    const ty = hold(py * T, box.h, H)
    v.cam ??= [tx, ty]
    v.cam[0] += (tx - v.cam[0]) * Math.min(1, o.dt * 8)
    v.cam[1] += (ty - v.cam[1]) * Math.min(1, o.dt * 8)
    ox = box.x + v.cam[0]
    oy = box.y + v.cam[1]
  }
  c.translate(ox, oy)
  c.drawImage(v.floor.img, 0, 0, W, H)

  const doors = (glow: boolean) => {
    m.doors.forEach((d) => {
      const x = ((d % m.w) + 0.5) * T
      const y = (Math.floor(d / m.w) + 0.5) * T
      const a = glow ? 0.55 + 0.3 * Math.sin(t * 5) : 0.25
      c.fillStyle = `rgba(110,255,160,${a})`
      round(c, x - T * 0.42, y - T * 0.42, T * 0.84, T * 0.84, T * 0.14)
      c.fill()
      c.strokeStyle = '#eafff0'
      c.lineWidth = T * 0.06
      const side = d % m.w ? 1 : -1
      c.beginPath()
      c.moveTo(x - side * T * 0.2, y)
      c.lineTo(x + side * T * 0.2, y)
      c.moveTo(x + side * T * 0.04, y - T * 0.15)
      c.lineTo(x + side * T * 0.2, y)
      c.lineTo(x + side * T * 0.04, y + T * 0.15)
      c.stroke()
    })
  }
  const gems = () => m.gems.forEach((g, i) => s.gems & (1 << i) || gemArt(c, ((g % m.w) + 0.5) * T, (Math.floor(g / m.w) + 0.5) * T, T, t, i))
  const cone = (x: number, y: number, p: Mover, look: number) => fan(m, x, y, look - BEAM.half, look + BEAM.half, p.running ? BEAM.run : BEAM.walk, s.smoke)
  const beam = (x: number, y: number, pts: [number, number][], reach: number) => {
    trace(c, pts, T, [x, y])
    const g = c.createRadialGradient(x * T, y * T, 0, x * T, y * T, reach * T)
    g.addColorStop(0, th.beam[0])
    g.addColorStop(0.65, th.beam[1])
    g.addColorStop(1, 'rgba(255,205,90,0)')
    c.fillStyle = g
    c.fill()
  }
  const step = (p: Mover) => (p.moving ? t * (p.running ? 17 : 10) : 0)
  const S = T / 44
  const mate = (alpha: number) => {
    if (alpha < 0.02) return
    c.globalAlpha = alpha
    if (role === 'thief') guardArt(c, v.x * T, v.y * T - T * 0.05, S, v.look, step(s.mate))
    else thiefArt(c, v.x * T, v.y * T - T * 0.05, S, v.look, step(s.mate), s.bag)
    c.globalAlpha = 1
  }
  const ending = s.phase === 'end'

  if (role === 'thief') {
    c.fillStyle = th.night
    c.fillRect(0, 0, W, H)
    doors(s.bag > 0)
    gems()
    // 手电的光只看得见没被墙挡住的那部分：人还没出现，光先从拐角扫过来
    c.save()
    trace(c, fan(m, px, py, 0, TAU, 30, null, 0.4), T)
    c.clip()
    beam(v.x, v.y, cone(v.x, v.y, s.guard, v.look), s.guard.running ? BEAM.run : BEAM.walk)
    c.restore()
    const vis = ending || seen(m, s.thief, s.guard)
    v.show += ((vis ? 1 : 0) - v.show) * Math.min(1, o.dt * 12)
    mate(v.show)
    thiefArt(c, px * T, py * T - T * 0.05, S, s.me.look, step(s.me), s.bag)
  } else {
    const pts = cone(px, py, s.me, s.me.look)
    const near = fan(m, px, py, 0, TAU, 1.7, s.smoke)
    for (const [a, b] of [...pts, ...near]) {
      for (const f of [0.35, 0.65, 0.97]) {
        const i = Math.floor(py + (b - py) * f) * m.w + Math.floor(px + (a - px) * f)
        if (v.known.seen[i] !== undefined) v.known.seen[i] = 1
      }
    }
    // 空掉的宝石台只有照到才知道，所以先画在光里，再盖上黑
    doors(false)
    gems()
    v.show += ((s.lit || ending ? 1 : 0) - v.show) * Math.min(1, o.dt * (s.lit ? 16 : 5))
    mate(v.show)
    const d = v.dim.c
    d.setTransform(1, 0, 0, 1, 0, 0)
    d.globalCompositeOperation = 'source-over'
    d.clearRect(0, 0, v.dim.img.width, v.dim.img.height)
    d.fillStyle = `rgba(${th.dark},${ending ? 0.5 : 0.93})`
    d.fillRect(0, 0, v.dim.img.width, v.dim.img.height)
    d.setTransform(q, 0, 0, q, 0, 0)
    d.globalCompositeOperation = 'destination-out'
    d.fillStyle = 'rgba(0,0,0,0.12)'
    v.known.seen.forEach((on, i) => on && d.fillRect((i % m.w) * T - 0.5, Math.floor(i / m.w) * T - 0.5, T + 1, T + 1))
    const hole = (list: [number, number][], reach: number, full: number, from?: [number, number]) => {
      trace(d, list, T, from)
      const g = d.createRadialGradient(px * T, py * T, 0, px * T, py * T, reach * T)
      g.addColorStop(0, `rgba(0,0,0,${full})`)
      g.addColorStop(0.72, `rgba(0,0,0,${full * 0.85})`)
      g.addColorStop(1, 'rgba(0,0,0,0)')
      d.fillStyle = g
      d.fill()
    }
    hole(near, 1.7, 0.75)
    hole(pts, s.me.running ? BEAM.run : BEAM.walk, 1, [px, py])
    c.drawImage(v.dim.img, 0, 0, W, H)
    c.globalAlpha = 0.5
    beam(px, py, pts, s.me.running ? BEAM.run : BEAM.walk)
    c.globalAlpha = 1
    guardArt(c, px * T, py * T - T * 0.05, S, s.me.look, step(s.me))
  }

  // 烟雾
  if (s.smoke) {
    const a = Math.min(1, s.smoke.left * 1.4)
    const grow = Math.min(1, (SMOKE.time - s.smoke.left) * 4 + 0.3)
    for (let i = 0; i < 16; i++) {
      const w = (i * TAU * 0.618) % TAU
      const d = SMOKE.r * Math.sqrt((i + 0.5) / 16) * 0.86 * grow
      c.fillStyle = `rgba(${205 - (i % 4) * 14},${208 - (i % 4) * 14},${222 - (i % 4) * 12},${0.42 * a})`
      c.beginPath()
      c.arc((s.smoke.x + Math.cos(w + t * 0.25) * d) * T, (s.smoke.y + Math.sin(w + t * 0.25) * d) * T, T * (0.75 + (i % 3) * 0.16) * grow, 0, TAU)
      c.fill()
    }
  }

  // 声音的圈
  for (const n of s.noises) {
    const alarm = n.kind === 'alarm'
    if (alarm && role === 'thief') continue
    const age = n.age / (alarm ? 3 : 1.3)
    c.strokeStyle = alarm ? `rgba(255,90,90,${1 - age})` : `rgba(${role === 'guard' ? '255,130,110' : '255,226,130'},${(1 - age) * 0.95})`
    c.lineWidth = T * (alarm ? 0.11 : 0.07)
    for (const w of alarm ? [0, 0.33, 0.66] : [0]) {
      const f = alarm ? (age * 3 + w) % 1 : age
      c.beginPath()
      c.arc(n.x * T, n.y * T, T * (0.2 + f * (alarm ? 1.7 : 0.9)), 0, TAU)
      c.stroke()
    }
  }

  // 正在拿宝石：头上一个圈
  if (role === 'thief' && s.grab > 0) {
    c.strokeStyle = 'rgba(0,0,0,0.4)'
    c.lineWidth = T * 0.16
    c.beginPath()
    c.arc(px * T, py * T - T * 0.95, T * 0.24, 0, TAU)
    c.stroke()
    c.strokeStyle = '#ffe066'
    c.lineWidth = T * 0.1
    c.beginPath()
    c.arc(px * T, py * T - T * 0.95, T * 0.24, -Math.PI / 2, -Math.PI / 2 + (s.grab / GRAB) * TAU)
    c.stroke()
  }
  c.restore()

  // 被照到：屏幕四边发红
  if (role === 'thief' && s.lit && s.phase === 'run') {
    const g = c.createLinearGradient(0, box.y, 0, box.y + box.h)
    const a = 0.3 + 0.12 * Math.sin(t * 12)
    g.addColorStop(0, `rgba(255,60,50,${a})`)
    g.addColorStop(0.12, 'rgba(255,60,50,0)')
    g.addColorStop(0.88, 'rgba(255,60,50,0)')
    g.addColorStop(1, `rgba(255,60,50,${a})`)
    c.fillStyle = g
    c.fillRect(box.x, box.y, box.w, box.h)
  }
  if (zoom) miniMap(c, s, box, th, t, [ox + (px + 0.5) * T, oy + (py + 0.5) * T, T])
}

function miniMap(c: Ctx, s: CornerSession, box: Rect, th: CornerTheme, t: number, me: [number, number, number]) {
  const m = s.house
  const k = Math.min(5, (box.w * 0.34) / m.w)
  const y0 = box.y + 6
  // 自己正好走到左上角时，小地图让到右边，别把人盖住。
  const under = me[0] < box.x + 6 + m.w * k + me[2] && me[1] < y0 + m.h * k + me[2]
  const x0 = under ? box.x + box.w - 6 - m.w * k : box.x + 6
  c.fillStyle = 'rgba(5,8,20,0.75)'
  round(c, x0 - 4, y0 - 4, m.w * k + 8, m.h * k + 8, 6)
  c.fill()
  c.fillStyle = th.wall
  m.wall.forEach((w, i) => w && c.fillRect(x0 + (i % m.w) * k, y0 + Math.floor(i / m.w) * k, k + 0.3, k + 0.3))
  const dot = (x: number, y: number, color: string, r: number) => {
    c.fillStyle = color
    c.beginPath()
    c.arc(x0 + x * k, y0 + y * k, r, 0, TAU)
    c.fill()
  }
  const at = (i: number): [number, number] => [(i % m.w) + 0.5, Math.floor(i / m.w) + 0.5]
  m.doors.forEach((d) => dot(...at(d), '#6effa0', 2.6))
  if (s.role === 'thief') m.gems.forEach((g, i) => s.gems & (1 << i) || dot(...at(g), '#ffe066', 2.4))
  for (const n of s.noises) if (n.kind !== 'alarm' || s.role === 'guard') dot(n.x, n.y, n.kind === 'alarm' ? '#ff5a5a' : '#ffb39a', 2.6)
  dot(...where(m, s.me), Math.sin(t * 8) > -0.4 ? '#fff' : ROLE_COLOR[s.role], 3)
}
