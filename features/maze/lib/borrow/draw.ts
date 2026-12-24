// 《借光》的画面：夜里的石头庭院，两盏会走路的灯。全部现场画出来，没有图片素材。

import { DX, DY, rng, type Pair } from '../types'
import { AMBER, FONT, JADE, LAMP, makeCanvas, round, star, type Ctx, type Rect } from '../shell/ui'
import { gateOpen, LIGHT, lit, type Level, type Who } from './level'
import type { Borrow } from './rules'
import type { Theme } from './themes'

const MIST = ['255,196,110', '110,240,212'] as const
const DEEP = ['#9a4a12', '#0f6b62'] as const

// 画面自己的状态：慢慢散开的雾、火花、记得走过的地方。规则那边不知道这些。
export interface BorrowView {
  level: Level | null
  mist: Float32Array // 1 浓，0 散开
  known: Float32Array // 联机时：自己照到过的格子
  sparks: { x: number; y: number; vx: number; vy: number; life: number; color: string }[]
  floor: { key: string; img: HTMLCanvasElement } | null
  dim: { key: string; img: HTMLCanvasElement; c: Ctx } | null
  puffs: HTMLCanvasElement[] | null
}

export function newView(): BorrowView {
  return { level: null, mist: new Float32Array(0), known: new Float32Array(0), sparks: [], floor: null, dim: null, puffs: null }
}

export function burst(v: BorrowView, x: number, y: number, color: string, n = 14) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + Math.random() * 0.4
    const s = 1.4 + Math.random() * 2.2
    v.sparks.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 1, life: 1, color })
  }
}

// 灯现在画在哪里（格子坐标，走路时在两格中间）。
export function lampAt(g: Borrow, who: Who): [number, number] {
  const w = g.level.w
  const a = g.from[who]
  const b = g.pos[who]
  const t = g.t[who]
  const x = (a % w) + ((b % w) - (a % w)) * t
  const y = ((a / w) | 0) + (((b / w) | 0) - ((a / w) | 0)) * t
  return [x, y]
}

// 从灯的位置往四周射线，碰到石墙就停（再往墙里亮一点点，看得见墙面）。
export function lightShape(l: Level, x: number, y: number, reach: number): [number, number][] {
  const out: [number, number][] = []
  const px = x + 0.5
  const py = y + 0.5
  const N = 540
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2
    const dx = Math.cos(a)
    const dy = Math.sin(a)
    let cx = Math.floor(px)
    let cy = Math.floor(py)
    const sx = dx > 0 ? 1 : -1
    const sy = dy > 0 ? 1 : -1
    const tx = Math.abs(1 / (dx || 1e-9))
    const ty = Math.abs(1 / (dy || 1e-9))
    let mx = (dx > 0 ? cx + 1 - px : px - cx) * tx
    let my = (dy > 0 ? cy + 1 - py : py - cy) * ty
    let d = 0
    while (d < reach) {
      if (mx < my) {
        d = mx
        mx += tx
        cx += sx
      } else {
        d = my
        my += ty
        cy += sy
      }
      if (cx < 0 || cy < 0 || cx >= l.w || cy >= l.h || l.cells[cy * l.w + cx] === '#') break
    }
    d = Math.min(d + 0.42, reach)
    out.push([px + dx * d, py + dy * d])
  }
  return out
}

function path(c: Ctx, pts: [number, number][], T: number) {
  c.beginPath()
  pts.forEach(([x, y], i) => (i ? c.lineTo(x * T, y * T) : c.moveTo(x * T, y * T)))
  c.closePath()
}

function floorImage(l: Level, T: number, scale: number, th: Theme): HTMLCanvasElement {
  const { w, h, cells } = l
  const [img, c] = makeCanvas(w * T * scale, h * T * scale)
  c.scale(scale, scale)
  const r = rng(w * 131 + l.start[0] + cells.join('').length + l.par * 7)
  const wall = (x: number, y: number) => x < 0 || y < 0 || x >= w || y >= h || cells[y * w + x] === '#'
  c.fillStyle = th.base
  c.fillRect(0, 0, w * T, h * T)
  const open: [number, number][] = []
  for (let i = 0; i < cells.length; i++) if (cells[i] !== '#') open.push([i % w, (i / w) | 0])
  const vs = open.map(() => r())
  open.forEach(([x, y], i) => {
    c.fillStyle = th.floor(vs[i])
    if (th.gap) round(c, x * T + th.gap, y * T + th.gap, T - th.gap * 2, T - th.gap * 2, T * 0.09)
    else {
      c.beginPath()
      c.rect(x * T - 0.5, y * T - 0.5, T + 1, T + 1)
    }
    c.fill()
  })
  open.forEach(([x, y], i) => {
    c.save()
    c.beginPath()
    c.rect(x * T, y * T, T, T)
    c.clip()
    th.floorArt?.(c, x * T, y * T, T, vs[i], r, cells[y * w + x] === '.')
    c.restore()
  })
  const face = T * 0.3
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!wall(x, y)) continue
      const X = x * T
      const Y = y * T
      const front = y + 1 < h && !wall(x, y + 1)
      if (front) {
        c.fillStyle = th.drop
        c.fillRect(X, Y + T - 1, T + 0.5, T * 0.15)
        c.fillStyle = th.face
        c.fillRect(X, Y + T - face - 3, T + 0.5, face + 3)
        c.save()
        c.beginPath()
        c.rect(X, Y + T - face - 3, T + 0.5, face + 3)
        c.clip()
        th.faceArt?.(c, X, Y + T - face - 3, T, face + 3, (x + y) % 2 === 1, r)
        c.restore()
      }
      const top = T - (front ? face : 0)
      c.fillStyle = th.top
      c.fillRect(X, Y - 3, T + 0.5, top + (front ? 0 : 3.5))
      th.topArt?.(c, X, Y - 3, T, top, r(), r)
      if (y && !wall(x, y - 1)) {
        c.fillStyle = th.rim
        c.fillRect(X, Y - 4, T + 0.5, 2)
      }
    }
  }
  return img
}

// 几团不一样的雾，画一次，之后只贴图。
function puffImages(T: number, scale: number, th: Theme): HTMLCanvasElement[] {
  const out: HTMLCanvasElement[] = []
  for (let k = 0; k < 9; k++) {
    const col = k % 3 === 0 ? th.fog : MIST[(k % 3) - 1]
    const [img, c] = makeCanvas(T * 1.5 * scale, T * 1.5 * scale)
    c.scale(scale, scale)
    const r = rng(k * 77 + 5)
    for (let i = 0; i < 26; i++) {
      const x = T * (0.75 + (r() - 0.5) * 0.82)
      const y = T * (0.72 + (r() - 0.5) * 0.82)
      const R = T * (0.16 + r() * 0.17)
      const g = c.createRadialGradient(x, y, 0, x, y, R)
      g.addColorStop(0, `rgba(${col},${k % 3 === 0 ? 0.32 : 0.1})`)
      g.addColorStop(1, `rgba(${col},0)`)
      c.fillStyle = g
      c.beginPath()
      c.arc(x, y, R, 0, 7)
      c.fill()
    }
    if (k % 3 === 0) {
      c.strokeStyle = th.fogLine
      c.lineWidth = T * 0.036
      c.lineCap = 'round'
      for (let i = 0; i < 3; i++) {
        const x = T * (0.75 + (r() - 0.5) * 0.36)
        const y = T * (0.72 + (i - 1) * 0.24)
        c.beginPath()
        c.moveTo(x - T * 0.2, y)
        c.bezierCurveTo(x - T * 0.06, y - T * 0.14, x + T * 0.06, y + T * 0.14, x + T * 0.2, y - T * 0.03)
        c.stroke()
      }
    }
    out.push(img)
  }
  return out
}

export function drawLamp(c: Ctx, x: number, y: number, s: number, who: Who, look: [number, number], bob = 0, flame = 1) {
  const col = LAMP[who]
  const dark = DEEP[who]
  c.save()
  c.translate(x, y)
  c.scale(s, s)
  c.fillStyle = 'rgba(0,0,0,0.42)'
  c.beginPath()
  c.ellipse(0, 23, 18 - bob * 0.4, 6.5, 0, 0, 7)
  c.fill()
  c.translate(0, -bob)
  c.fillStyle = who ? '#23365f' : '#5b2b3c'
  c.beginPath()
  c.moveTo(-10, 0)
  c.quadraticCurveTo(-19, 16, -17, 24)
  c.quadraticCurveTo(-9, 20, -5, 25)
  c.quadraticCurveTo(0, 20, 6, 25)
  c.quadraticCurveTo(10, 20, 17, 24)
  c.quadraticCurveTo(19, 14, 10, 0)
  c.fill()
  c.strokeStyle = col
  c.lineWidth = 2
  c.beginPath()
  c.moveTo(-9, 5)
  c.quadraticCurveTo(0, 10, 9, 5)
  c.stroke()
  const g = c.createRadialGradient(0, -13, 2, 0, -13, 22)
  g.addColorStop(0, who ? '#e2fff6' : '#fff0c9')
  g.addColorStop(0.55, col)
  g.addColorStop(1, dark)
  const halo = c.createRadialGradient(0, -13, 8, 0, -13, 40)
  halo.addColorStop(0, `rgba(${MIST[who]},${0.55 * flame})`)
  halo.addColorStop(1, `rgba(${MIST[who]},0)`)
  c.fillStyle = halo
  c.beginPath()
  c.arc(0, -13, 40, 0, 7)
  c.fill()
  c.fillStyle = g
  c.beginPath()
  if (who === 0) c.ellipse(0, -13, 20, 16.5, 0, 0, 7)
  else {
    c.moveTo(-10, -33)
    c.lineTo(10, -33)
    c.lineTo(16, -14)
    c.lineTo(11, 3)
    c.lineTo(-11, 3)
    c.lineTo(-16, -14)
    c.closePath()
  }
  c.fill()
  c.strokeStyle = dark
  c.globalAlpha = 0.45
  c.lineWidth = 1.3
  for (const e of [0.42, 0.8]) {
    c.beginPath()
    if (who === 0) c.ellipse(0, -13, 20 * e, 16.5, 0, 0, 7)
    else {
      c.moveTo(-10 * e, -33)
      c.lineTo(-16 * e, -14)
      c.lineTo(-11 * e, 3)
      c.moveTo(10 * e, -33)
      c.lineTo(16 * e, -14)
      c.lineTo(11 * e, 3)
    }
    c.stroke()
  }
  c.globalAlpha = 1
  c.fillStyle = dark
  const top = who ? -36 : -31
  round(c, -8, top, 16, 5, 2)
  c.fill()
  round(c, -7, 2, 14, 4, 2)
  c.fill()
  c.lineWidth = 2.4
  c.beginPath()
  c.arc(0, top - 2, 4, Math.PI, 0)
  c.stroke()
  const ex = look[0] * 3.4
  const ey = look[1] * 2.6
  c.fillStyle = '#2a1420'
  for (const e of [-6, 6]) {
    c.beginPath()
    c.ellipse(e + ex, -13 + ey, 2.3, 3.4, 0, 0, 7)
    c.fill()
  }
  c.fillStyle = 'rgba(255,122,92,0.5)'
  for (const e of [-11, 11]) {
    c.beginPath()
    c.ellipse(e + ex, -8 + ey, 2.6, 1.6, 0, 0, 7)
    c.fill()
  }
  c.restore()
}

export interface DrawOptions {
  scale: number // 画布一个 CSS 像素对应几个真像素
  time: number
  dt: number
  own: Who | null // 联机并且只看自己的灯光时，是谁的屏幕
  say: Pair<{ i: number; until: number } | null>
  words: readonly string[]
  theme: Theme
}

export function drawBorrow(c: Ctx, g: Borrow, v: BorrowView, box: Rect, o: DrawOptions) {
  const l = g.level
  const th = o.theme
  const T = Math.min(box.w / l.w, box.h / l.h)
  const W = l.w * T
  const H = l.h * T
  const n = l.cells.length
  if (v.level !== l) {
    v.level = l
    v.mist = new Float32Array(n).fill(1)
    v.known = new Float32Array(n)
    v.sparks = []
  }
  const key = `${th.id}:${l.name}:${T.toFixed(2)}:${o.scale}:${l.cells.join('')}`
  if (v.floor?.key !== key) {
    v.floor = { key, img: floorImage(l, T, o.scale, th) }
    v.puffs = puffImages(T, o.scale, th)
  }
  // 灯光层用一半的清晰度，省一半多的力气，边缘还更柔。
  const q = Math.max(0.5, o.scale * 0.5)
  if (v.dim?.key !== key) {
    const [img, dc] = makeCanvas(W * q, H * q)
    v.dim = { key, img, c: dc }
  }
  const map = lit(l)
  const lamps: Pair<[number, number]> = [lampAt(g, 0), lampAt(g, 1)]
  const flick = [0, 1].map((i) => 1 + Math.sin(o.time * 7 + i * 2.3) * 0.012 + Math.sin(o.time * 17 + i) * 0.008)
  const shapes = lamps.map(([x, y], i) => lightShape(l, x, y, (LIGHT + 0.9) * flick[i]))

  c.save()
  c.translate(box.x + (box.w - W) / 2, box.y + (box.h - H) / 2)
  c.drawImage(v.floor.img, 0, 0, W, H)

  // 石板和石门
  for (const p of l.plates) {
    const down = g.pos[0] === p.at || g.pos[1] === p.at
    plate(c, p.at % l.w, (p.at / l.w) | 0, T, p.gate, down)
  }
  for (const p of l.gates) gateArt(c, p.at % l.w, (p.at / l.w) | 0, T, p.gate, gateOpen(l, p.gate, g.pos))

  // 雾：谁能进，就用谁的颜色画框。
  const fogs: { i: number; x: number; y: number; pass: [boolean, boolean] }[] = []
  l.cells.forEach((ch, i) => {
    if (ch !== '~') return
    const pass: [boolean, boolean] = [map[g.pos[1]][i] === 1, map[g.pos[0]][i] === 1]
    const goal = pass[0] || pass[1] ? 0 : 1
    v.mist[i] += (goal - v.mist[i]) * Math.min(1, o.dt * 9)
    fogs.push({ i, x: i % l.w, y: (i / l.w) | 0, pass })
  })
  const puff = (f: (typeof fogs)[number], k: number, a: number) => {
    const sway = Math.sin(o.time * 0.9 + f.i) * T * 0.03
    c.globalAlpha = a
    c.drawImage(v.puffs![k], (f.x - 0.25) * T + sway, (f.y - 0.25) * T, T * 1.5, T * 1.5)
    c.globalAlpha = 1
  }
  for (const f of fogs) puff(f, (f.i % 3) * 3, v.mist[f.i])

  // 灯光：先铺一层夜色，两盏灯各照亮一片，再乘到画面上。
  const d = v.dim.c
  d.setTransform(1, 0, 0, 1, 0, 0)
  d.globalCompositeOperation = 'source-over'
  d.fillStyle = th.night
  d.fillRect(0, 0, v.dim.img.width, v.dim.img.height)
  d.setTransform(q, 0, 0, q, 0, 0)
  // 先把灯照到的地方的夜色抹掉一些，再加上灯光，不然蓝色的夜和橙色的灯加起来是灰的。
  for (const add of [false, true]) {
    d.globalCompositeOperation = add ? 'lighter' : 'source-over'
    for (let i = 0; i < 2; i++) {
      const [x, y] = [(lamps[i][0] + 0.5) * T, (lamps[i][1] + 0.5) * T]
      const R = (LIGHT + 0.9) * T * flick[i]
      d.save()
      path(d, shapes[i], T)
      d.clip()
      const grad = d.createRadialGradient(x, y, 0, x, y, R)
      const [near, far] = add ? th.light[i] : ['rgba(0,0,0,0.8)', 'rgba(0,0,0,0.7)']
      grad.addColorStop(0, near)
      grad.addColorStop(0.6, far)
      grad.addColorStop(1, far.replace(/[\d.]+\)$/, '0)'))
      d.fillStyle = grad
      d.fillRect(x - R, y - R, R * 2, R * 2)
      d.restore()
    }
  }
  c.globalCompositeOperation = 'multiply'
  c.drawImage(v.dim.img, 0, 0, W, H)
  c.globalCompositeOperation = 'source-over'

  // 夜色压暗以后，把雾再描一遍，暗处也看得清。
  for (const f of fogs) {
    if (v.mist[f.i] > 0.02) puff(f, (f.i % 3) * 3, th.fogAgain * v.mist[f.i])
    const thin = 1 - v.mist[f.i]
    if (thin < 0.05) continue
    const x = (f.x + 0.1) * T
    const y = (f.y + 0.08) * T
    c.globalAlpha = thin
    for (const who of [0, 1] as Who[]) {
      if (!f.pass[who]) continue
      puff(f, (f.i % 3) * 3 + 1 + who, thin * 0.9)
      c.globalAlpha = thin
      c.strokeStyle = th.mark[who]
      c.lineWidth = Math.max(2, T * 0.055)
      const dash = T * 0.11
      c.setLineDash([dash, dash])
      c.lineDashOffset = who * dash + (f.pass[0] && f.pass[1] ? 0 : o.time * T * 0.12)
      round(c, x, y, T * 0.8, T * 0.8, T * 0.16)
      c.stroke()
    }
    c.setLineDash([])
    c.globalAlpha = 1
  }

  // 石板和石门上的花纹会微微发亮，暗处也分得清是哪一种
  for (const p of [...l.plates, ...l.gates]) {
    if (l.gates.includes(p) && gateOpen(l, p.gate, g.pos)) continue
    const isGate = l.gates.includes(p)
    c.globalAlpha = 0.85
    c.fillStyle = RUNE[p.gate]
    rune(c, ((p.at % l.w) + 0.5) * T, (((p.at / l.w) | 0) + (isGate ? 0.3 : g.pos[0] === p.at || g.pos[1] === p.at ? 0.52 : 0.45)) * T, T * 0.15, p.gate)
    c.globalAlpha = 1
  }

  // 出口、星星自己会发光
  for (const who of [0, 1] as Who[]) {
    const e = l.exit[who]
    exitArt(c, ((e % l.w) + 0.5) * T, (((e / l.w) | 0) + 0.5) * T, T, th.mark[who], g.pos[who] === e, o.time)
  }
  l.stars.forEach((s, k) => {
    if (g.got & (1 << k)) return
    const x = ((s.at % l.w) + 0.5) * T
    const y = (((s.at / l.w) | 0) + 0.5) * T + Math.sin(o.time * 2.4 + k) * T * 0.05
    const halo = c.createRadialGradient(x, y, 0, x, y, T * 0.42)
    halo.addColorStop(0, `rgba(${MIST[s.who]},0.5)`)
    halo.addColorStop(1, `rgba(${MIST[s.who]},0)`)
    c.fillStyle = halo
    c.fillRect(x - T / 2, y - T / 2, T, T)
    star(c, x, y, T * 0.21, th.edge ? th.mark[s.who] : LAMP[s.who])
    if (th.edge) {
      c.strokeStyle = th.edge
      c.lineWidth = Math.max(1.4, T * 0.03)
      c.stroke()
    }
    c.fillStyle = 'rgba(255,255,255,0.75)'
    c.beginPath()
    c.arc(x - T * 0.04, y - T * 0.04, T * 0.04, 0, 7)
    c.fill()
  })

  // 点出来的路：一串小点，终点一个圈
  for (const who of [0, 1] as Who[]) {
    const r = g.route[who]
    if (!r.length) continue
    c.fillStyle = c.strokeStyle = LAMP[who]
    r.forEach((at, k) => {
      const x = ((at % l.w) + 0.5) * T
      const y = (((at / l.w) | 0) + 0.5) * T
      c.globalAlpha = 0.9
      c.beginPath()
      if (k < r.length - 1) {
        c.arc(x, y, T * 0.08, 0, 7)
        c.fill()
      } else {
        c.lineWidth = Math.max(2, T * 0.07)
        c.arc(x, y, T * 0.28, 0, 7)
        c.stroke()
      }
    })
    c.globalAlpha = 1
  }

  // 提示的脚印
  const at: Pair<number> = [g.pos[0], g.pos[1]]
  g.hint.forEach((m, k) => {
    at[m.who] += DX[m.dir] + DY[m.dir] * l.w
    const x = ((at[m.who] % l.w) + 0.5) * T
    const y = (((at[m.who] / l.w) | 0) + 0.5) * T
    c.globalAlpha = 0.95 - k * 0.1
    c.fillStyle = LAMP[m.who]
    c.beginPath()
    c.arc(x, y, T * 0.17, 0, 7)
    c.fill()
    c.fillStyle = '#12152a'
    c.font = `800 ${T * 0.22}px ${FONT}`
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillText(String(k + 1), x, y + T * 0.01)
    c.globalAlpha = 1
  })

  // 两盏灯，靠下的后画
  const order = ([0, 1] as Who[]).sort((a, b) => lamps[a][1] - lamps[b][1])
  const both = Math.hypot(lamps[0][0] - lamps[1][0], lamps[0][1] - lamps[1][1]) < 0.35
  const drawOne = (who: Who) => {
    let [x, y] = lamps[who]
    const bump = g.bump[who]
    if (bump) {
      const k = Math.max(0, 1 - (g.time - bump.at) / 0.22)
      x += DX[bump.dir] * Math.sin(k * Math.PI) * 0.12
      y += DY[bump.dir] * Math.sin(k * Math.PI) * 0.12
    }
    const walk = g.t[who] < 1 ? Math.abs(Math.sin(g.t[who] * Math.PI)) * 4 : Math.sin(o.time * 2.2 + who) * 0.8 + 0.8
    const off = both ? (who ? 0.2 : -0.2) : 0
    drawLamp(c, (x + 0.5 + off) * T, (y + 0.5) * T - T * 0.03, T / 64, who, [DX[g.face[who]], DY[g.face[who]]], walk, flick[who])
  }
  order.forEach(drawOne)

  // 只看得清自己灯照到的地方：没照到过的全黑，照到过的留个影子。
  if (o.own !== null) {
    const me = o.own
    const near = map[g.pos[me]]
    for (let i = 0; i < n; i++) {
      const x = i % l.w
      const y = (i / l.w) | 0
      let see = near[i]
      if (!see && l.cells[i] === '#') {
        for (let k = 0; k < 8 && !see; k++) {
          const a = x + [1, -1, 0, 0, 1, 1, -1, -1][k]
          const b = y + [0, 0, 1, -1, 1, -1, 1, -1][k]
          if (a >= 0 && b >= 0 && a < l.w && b < l.h && near[b * l.w + a]) see = 1
        }
      }
      if (see) v.known[i] = 1
    }
    shade(c, l, v, T, shapes[me], lamps[me], q, th.unseen)
    // 自己的出口在哪个方向，一直知道。
    const door = l.exit[me]
    c.globalAlpha = 0.6
    exitArt(c, ((door % l.w) + 0.5) * T, (((door / l.w) | 0) + 0.5) * T, T, LAMP[me], g.pos[me] === door, o.time)
    c.globalAlpha = 1
    // 搭档在哪里永远看得到，只是看不清周围。
    const mate = (1 - me) as Who
    const mx = lamps[mate][0] - lamps[me][0]
    const my = lamps[mate][1] - lamps[me][1]
    if (Math.hypot(mx, my) > 1.5) {
      const x = (lamps[mate][0] + 0.5) * T
      const y = (lamps[mate][1] + 0.5) * T
      const halo = c.createRadialGradient(x, y, 0, x, y, T * 1.2)
      halo.addColorStop(0, `rgba(${MIST[mate]},0.34)`)
      halo.addColorStop(1, `rgba(${MIST[mate]},0)`)
      c.fillStyle = halo
      c.fillRect(x - T * 1.2, y - T * 1.2, T * 2.4, T * 2.4)
      drawOne(mate)
    }
  }

  // 「照这里」的圈，暗处也看得见
  for (const who of [0, 1] as Who[]) {
    const p = g.ping[who]
    if (!p) continue
    const x = ((p.at % l.w) + 0.5) * T
    const y = (((p.at / l.w) | 0) + 0.5) * T
    const k = (o.time * 1.3) % 1
    for (const s of [k, (k + 0.5) % 1]) {
      c.globalAlpha = 1 - s
      c.strokeStyle = LAMP[who]
      c.lineWidth = T * 0.06
      c.beginPath()
      c.arc(x, y, T * (0.4 + s * 0.9), 0, 7)
      c.stroke()
    }
    c.globalAlpha = 1
    // 顺便把旁边走不进去的雾墙圈出来，搭档就知道要照哪一面。
    for (let dir = 0; dir < 4; dir++) {
      const i = p.at + DX[dir] + DY[dir] * l.w
      if (l.cells[i] !== '~' || map[g.pos[1 - who]][i]) continue
      const fx = (i % l.w) * T
      const fy = ((i / l.w) | 0) * T
      c.strokeStyle = LAMP[who]
      c.lineWidth = T * 0.07
      c.globalAlpha = 0.6 + Math.sin(o.time * 9) * 0.4
      round(c, fx + T * 0.05, fy + T * 0.05, T * 0.9, T * 0.9, T * 0.18)
      c.stroke()
      c.globalAlpha = 1
    }
  }
  for (const who of [0, 1] as Who[]) {
    const s = o.say[who]
    if (s) bubble(c, (lamps[who][0] + 0.5) * T, lamps[who][1] * T - T * 0.32, T, o.words[s.i], LAMP[who], W)
  }

  // 火花
  for (const s of v.sparks) {
    s.x += s.vx * o.dt
    s.y += s.vy * o.dt
    s.vy += 5 * o.dt
    s.life -= o.dt * 1.5
    if (s.life <= 0) continue
    c.globalAlpha = s.life
    c.fillStyle = s.color
    c.beginPath()
    c.arc(s.x * T, s.y * T, T * 0.06 * s.life + 1, 0, 7)
    c.fill()
  }
  c.globalAlpha = 1
  v.sparks = v.sparks.filter((s) => s.life > 0)
  c.restore()
}

let shadeCanvas: { key: string; img: HTMLCanvasElement; c: Ctx } | null = null

function shade(c: Ctx, l: Level, v: BorrowView, T: number, shape: [number, number][], me: [number, number], q: number, unseen: string) {
  const key = `${l.w}x${l.h}:${T.toFixed(2)}:${q}`
  if (shadeCanvas?.key !== key) {
    const [img, sc] = makeCanvas(l.w * T * q, l.h * T * q)
    shadeCanvas = { key, img, c: sc }
  }
  const s = shadeCanvas.c
  s.setTransform(1, 0, 0, 1, 0, 0)
  s.globalCompositeOperation = 'source-over'
  s.clearRect(0, 0, shadeCanvas.img.width, shadeCanvas.img.height)
  s.setTransform(q, 0, 0, q, 0, 0)
  s.fillStyle = unseen
  s.fillRect(0, 0, l.w * T, l.h * T)
  s.globalCompositeOperation = 'destination-out'
  s.fillStyle = 'rgba(0,0,0,0.42)'
  for (let i = 0; i < l.cells.length; i++) if (v.known[i]) s.fillRect((i % l.w) * T - 0.5, ((i / l.w) | 0) * T - 0.5, T + 1, T + 1)
  const x = (me[0] + 0.5) * T
  const y = (me[1] + 0.5) * T
  const R = (LIGHT + 0.9) * T
  s.save()
  path(s, shape, T)
  s.clip()
  const g = s.createRadialGradient(x, y, R * 0.6, x, y, R)
  g.addColorStop(0, 'rgba(0,0,0,1)')
  g.addColorStop(1, 'rgba(0,0,0,0)')
  s.fillStyle = g
  s.fillRect(x - R, y - R, R * 2, R * 2)
  s.restore()
  c.drawImage(shadeCanvas.img, 0, 0, l.w * T, l.h * T)
}

function bubble(c: Ctx, x: number, y: number, T: number, s: string, color: string, W: number) {
  const size = Math.max(13, T * 0.3)
  c.font = `800 ${size}px ${FONT}`
  const w = c.measureText(s).width + size * 1.2
  const h = size * 1.75
  const left = Math.max(2, Math.min(W - w - 2, x - w / 2))
  const top = Math.max(2, y - h)
  c.fillStyle = 'rgba(10,12,28,0.88)'
  round(c, left, top, w, h, h / 2)
  c.fill()
  c.strokeStyle = color
  c.lineWidth = 2
  c.stroke()
  c.fillStyle = color
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.fillText(s, left + w / 2, top + h / 2 + 1)
}

function exitArt(c: Ctx, x: number, y: number, T: number, color: string, home: boolean, time: number) {
  c.save()
  c.translate(x, y)
  c.strokeStyle = color
  c.lineWidth = Math.max(2, T * 0.06)
  c.globalAlpha = home ? 1 : 0.85
  c.fillStyle = color
  c.globalAlpha *= 0.16 + (home ? 0.25 : 0.05 * Math.sin(time * 2.5))
  c.beginPath()
  c.arc(0, 0, T * 0.38, 0, 7)
  c.fill()
  c.globalAlpha = home ? 1 : 0.85
  c.beginPath()
  c.arc(0, 0, T * 0.38, 0, 7)
  c.stroke()
  c.rotate(time * (home ? 1.4 : 0.25))
  c.lineWidth = Math.max(1.4, T * 0.035)
  c.beginPath()
  c.arc(0, 0, T * 0.24, 0, 7)
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3
    c.moveTo(Math.cos(a) * T * 0.24, Math.sin(a) * T * 0.24)
    c.lineTo(Math.cos(a) * T * 0.38, Math.sin(a) * T * 0.38)
  }
  c.stroke()
  c.restore()
}

const RUNE = ['#f0a6d8', '#c5e86c']

// 两种花纹：圆点和菱形，不只靠颜色分。
function rune(c: Ctx, x: number, y: number, r: number, k: number) {
  c.beginPath()
  if (k === 0) c.arc(x, y, r, 0, 7)
  else {
    c.moveTo(x, y - r * 1.2)
    c.lineTo(x + r * 1.2, y)
    c.lineTo(x, y + r * 1.2)
    c.lineTo(x - r * 1.2, y)
    c.closePath()
  }
  c.fill()
}

function plate(c: Ctx, x: number, y: number, T: number, k: number, down: boolean) {
  const X = x * T
  const Y = y * T
  c.fillStyle = 'rgba(10,12,34,0.55)'
  round(c, X + T * 0.12, Y + T * 0.16, T * 0.76, T * 0.76, T * 0.1)
  c.fill()
  c.fillStyle = down ? '#a5a9c6' : '#d9dbea'
  round(c, X + T * 0.12, Y + T * (down ? 0.15 : 0.08), T * 0.76, T * 0.74, T * 0.1)
  c.fill()
  c.fillStyle = RUNE[k]
  c.strokeStyle = 'rgba(30,30,60,0.7)'
  c.lineWidth = T * 0.03
  rune(c, X + T * 0.5, Y + T * (down ? 0.52 : 0.45), T * 0.17, k)
  c.stroke()
}

function gateArt(c: Ctx, x: number, y: number, T: number, k: number, open: boolean) {
  const X = x * T
  const Y = y * T
  if (open) {
    c.strokeStyle = RUNE[k]
    c.globalAlpha = 0.75
    c.lineWidth = T * 0.05
    c.setLineDash([T * 0.12, T * 0.1])
    round(c, X + T * 0.08, Y + T * 0.08, T * 0.84, T * 0.84, T * 0.08)
    c.stroke()
    c.setLineDash([])
    c.globalAlpha = 1
    return
  }
  c.fillStyle = '#5a5f86'
  round(c, X + T * 0.03, Y - T * 0.08, T * 0.94, T * 1.04, T * 0.08)
  c.fill()
  c.fillStyle = '#c9cce2'
  round(c, X + T * 0.03, Y - T * 0.12, T * 0.94, T * 0.84, T * 0.08)
  c.fill()
  c.strokeStyle = 'rgba(40,42,80,0.55)'
  c.lineWidth = T * 0.03
  c.beginPath()
  for (const a of [0.27, 0.73]) {
    c.moveTo(X + T * a, Y - T * 0.1)
    c.lineTo(X + T * a, Y + T * 0.7)
  }
  c.stroke()
  c.fillStyle = RUNE[k]
  rune(c, X + T * 0.5, Y + T * 0.3, T * 0.17, k)
  c.stroke()
}

export { AMBER, JADE }
