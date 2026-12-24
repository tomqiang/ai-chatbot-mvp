// 《一人一半》的画面：软糖一样的墙、奶油色的路，和一只一半橙一半绿的小鸟。都是现场画的。

import { DX, DY, type Dir } from '../types'
import { AMBER, JADE, makeCanvas, round, type Ctx, type Rect } from '../shell/ui'
import { open, type HalfLevel } from './level'
import { birdAt, owns, rockAt, type HalfState } from './rules'

export interface HalfTheme {
  id: string
  name: string
  back: string
  path: string
  dot: string // 路上的小圆点
  wall: string
  side: string // 墙的侧面
  shine: string // 墙顶的亮边
  bump: string // 墙上的小圆钮
  ink: string // 描边
}

export const HALF_THEMES: HalfTheme[] = [
  { id: 'candy', name: '软糖', back: '#ffe7d1', path: '#fff8ec', dot: '#f6dfc4', wall: '#ff7f9e', side: '#c94a6b', shine: 'rgba(255,255,255,0.55)', bump: 'rgba(255,255,255,0.22)', ink: '#3b2440' },
  { id: 'toy', name: '木头玩具', back: '#e8d3b0', path: '#fbf1da', dot: '#ead6af', wall: '#c98d52', side: '#8a5528', shine: 'rgba(255,240,205,0.6)', bump: 'rgba(90,50,15,0.2)', ink: '#3a2414' },
  { id: 'sea', name: '海边', back: '#bfe6ef', path: '#fdf0cf', dot: '#efdcae', wall: '#2f9fc0', side: '#1c6b8c', shine: 'rgba(255,255,255,0.6)', bump: 'rgba(255,255,255,0.2)', ink: '#15364a' },
]

const TAU = Math.PI * 2
export const HANDS = [AMBER, JADE] as const
const DEEP = ['#e07a12', '#0b9a83'] as const

export interface HalfView {
  level: HalfLevel | null
  floor: { key: string; img: HTMLCanvasElement } | null
  x: number // 画出来的位置：联机改了主意时慢慢滑过去
  y: number
  puffs: { x: number; y: number; vx: number; vy: number; life: number; color: string }[]
  roll: number
}

export function newHalfView(): HalfView {
  return { level: null, floor: null, x: -1, y: -1, puffs: [], roll: 0 }
}

export function puff(v: HalfView, x: number, y: number, color: string, n = 12) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + Math.random() * 0.5
    const s = 1.2 + Math.random() * 2
    v.puffs.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 0.8, life: 1, color })
  }
}

function floorImage(l: HalfLevel, T: number, scale: number, th: HalfTheme): HTMLCanvasElement {
  const { w, h, wall } = l
  const low = T * 0.2 // 墙有多厚
  const [img, c] = makeCanvas(w * T * scale, (h * T + low) * scale)
  c.scale(scale, scale)
  c.fillStyle = th.path
  round(c, T * 0.2, T * 0.2, w * T - T * 0.4, h * T - T * 0.4, T * 0.4)
  c.fill()
  c.fillStyle = th.dot
  for (let i = 0; i < w * h; i++) {
    if (wall[i]) continue
    c.beginPath()
    c.arc(((i % w) + 0.5) * T, (((i / w) | 0) + 0.5) * T, T * 0.06, 0, TAU)
    c.fill()
  }
  const is = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && wall[y * w + x]
  // 每块墙是一个圆角方块，和旁边的墙连起来
  const blocks = (dy: number, inset: number) => {
    c.beginPath()
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (!is(x, y)) continue
        const r = T * 0.32
        const X = x * T + inset
        const Y = y * T + dy + inset
        const S = T - inset * 2
        const up = is(x, y - 1)
        const right = is(x + 1, y)
        const down = is(x, y + 1)
        const left = is(x - 1, y)
        const corner = (a: boolean, b: boolean) => (a || b ? 0 : r)
        const [tl, tr, br, bl] = [corner(up, left), corner(up, right), corner(down, right), corner(down, left)]
        c.moveTo(X + tl, Y)
        c.lineTo(X + S - tr, Y)
        c.arcTo(X + S, Y, X + S, Y + tr, tr)
        c.lineTo(X + S, Y + S - br)
        c.arcTo(X + S, Y + S, X + S - br, Y + S, br)
        c.lineTo(X + bl, Y + S)
        c.arcTo(X, Y + S, X, Y + S - bl, bl)
        c.lineTo(X, Y + tl)
        c.arcTo(X, Y, X + tl, Y, tl)
        // 补上两块墙之间的缝
        if (right) c.rect(X + S - 1, Y, inset * 2 + 2, S)
        if (down) c.rect(X, Y + S - 1, S, inset * 2 + 2)
      }
    }
  }
  c.fillStyle = 'rgba(90,40,30,0.13)'
  blocks(low * 1.7, 0)
  c.fill()
  c.fillStyle = th.side
  blocks(low, 0)
  c.fill()
  c.fillStyle = th.wall
  blocks(0, 0)
  c.fill()
  c.lineCap = 'round'
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!is(x, y)) continue
      if (!is(x, y - 1)) {
        c.strokeStyle = th.shine
        c.lineWidth = T * 0.07
        c.beginPath()
        c.moveTo((x + (is(x - 1, y) ? 0.16 : 0.34)) * T, (y + 0.15) * T)
        c.lineTo((x + (is(x + 1, y) ? 0.84 : 0.66)) * T, (y + 0.15) * T)
        c.stroke()
      }
      if ((x * 7 + y * 5) % 4 === 0) {
        c.fillStyle = th.bump
        c.beginPath()
        c.arc((x + 0.5) * T, (y + 0.52) * T, T * 0.13, 0, TAU)
        c.fill()
      }
    }
  }
  return img
}

function arrow(c: Ctx, x: number, y: number, d: Dir, r: number) {
  // 指向 d 的圆角三角
  c.beginPath()
  c.moveTo(x + DX[d] * r, y + DY[d] * r)
  c.lineTo(x - DX[d] * r * 0.6 + DY[d] * r * 0.9, y - DY[d] * r * 0.6 + DX[d] * r * 0.9)
  c.lineTo(x - DX[d] * r * 0.6 - DY[d] * r * 0.9, y - DY[d] * r * 0.6 - DX[d] * r * 0.9)
  c.closePath()
}

export function drawBird(c: Ctx, x: number, y: number, s: number, dir: Dir, step: number, hurt: number, ink = '#3b2440') {
  c.save()
  c.translate(x, y)
  c.scale(s, s)
  c.fillStyle = 'rgba(60,30,40,0.2)'
  c.beginPath()
  c.ellipse(0, 21, 17, 5, 0, 0, TAU)
  c.fill()
  if (hurt > 0) {
    c.rotate(Math.sin(hurt * 14) * 0.25)
    c.scale(1.18, 0.72)
    c.translate(0, 6)
  }
  const hop = Math.abs(Math.sin(step * Math.PI)) * 3.5
  // 脚
  c.strokeStyle = ink
  c.lineWidth = 3
  c.lineCap = 'round'
  const kick = Math.sin(step * TAU) * 5
  for (const [a, k] of [[-6, kick], [6, -kick]]) {
    c.beginPath()
    c.moveTo(a, 12 - hop)
    c.lineTo(a + k * 0.6, 20 - Math.max(0, k) * 0.5)
    c.stroke()
  }
  c.translate(0, -hop)
  // 头顶两根羽毛
  for (const [who, a] of [[0, -0.5], [1, 0.45]] as const) {
    c.save()
    c.translate(who ? 3 : -3, -15)
    c.rotate(a)
    c.fillStyle = DEEP[who]
    c.strokeStyle = ink
    c.lineWidth = 2.2
    c.beginPath()
    c.ellipse(0, -8, 4.6, 9.5, 0, 0, TAU)
    c.fill()
    c.stroke()
    c.restore()
  }
  // 身体：左半边一个人的颜色，右半边另一个人的
  c.save()
  c.beginPath()
  c.ellipse(0, 0, 19, 17.5, 0, 0, TAU)
  c.clip()
  c.fillStyle = HANDS[0]
  c.fillRect(-20, -20, 20, 40)
  c.fillStyle = HANDS[1]
  c.fillRect(0, -20, 20, 40)
  c.fillStyle = 'rgba(255,255,255,0.28)'
  c.beginPath()
  c.ellipse(-2, 12, 12, 9, 0, 0, TAU)
  c.fill()
  c.restore()
  c.strokeStyle = ink
  c.lineWidth = 2.8
  c.beginPath()
  c.ellipse(0, 0, 19, 17.5, 0, 0, TAU)
  c.stroke()
  const lx = DX[dir] * 5
  const ly = DY[dir] * 4 - 2
  if (hurt > 0) {
    c.lineWidth = 2.4
    for (const e of [-7, 7]) {
      c.beginPath()
      c.moveTo(e - 3, -6)
      c.lineTo(e + 3, 0)
      c.moveTo(e + 3, -6)
      c.lineTo(e - 3, 0)
      c.stroke()
    }
  } else {
    for (const e of [-7, 7]) {
      c.fillStyle = '#fff'
      c.beginPath()
      c.ellipse(e + lx * 0.6, ly, 5.2, 6, 0, 0, TAU)
      c.fill()
      c.lineWidth = 1.8
      c.stroke()
      c.fillStyle = ink
      c.beginPath()
      c.arc(e + lx, ly + DY[dir] * 1.4, 2.7, 0, TAU)
      c.fill()
    }
  }
  c.fillStyle = '#ffd34d'
  c.strokeStyle = ink
  c.lineWidth = 2
  c.beginPath()
  c.moveTo(-4.5 + lx * 0.9, 5)
  c.lineTo(4.5 + lx * 0.9, 5)
  c.lineTo(lx * 1.5, 11)
  c.closePath()
  c.fill()
  c.stroke()
  c.restore()
}

function flag(c: Ctx, x: number, y: number, T: number, color: string, up: boolean, time: number, big: boolean, ink: string) {
  const s = big ? 1.25 : 1
  c.save()
  c.translate(x, y + T * 0.32)
  c.scale(s, s)
  c.fillStyle = 'rgba(60,30,40,0.16)'
  c.beginPath()
  c.ellipse(0, 0, T * 0.2, T * 0.07, 0, 0, TAU)
  c.fill()
  c.strokeStyle = ink
  c.lineWidth = T * 0.06
  c.lineCap = 'round'
  c.beginPath()
  c.moveTo(-T * 0.12, 0)
  c.lineTo(-T * 0.12, -T * 0.66)
  c.stroke()
  const wave = Math.sin(time * 5 + x) * T * 0.04
  const y0 = up ? -T * 0.64 : -T * 0.36
  c.fillStyle = color
  c.beginPath()
  c.moveTo(-T * 0.12, y0)
  c.quadraticCurveTo(T * 0.1, y0 - T * 0.02 + wave, T * 0.3, y0 + T * 0.15)
  c.quadraticCurveTo(T * 0.08, y0 + T * 0.26 - wave, -T * 0.12, y0 + T * 0.3)
  c.closePath()
  c.fill()
  c.lineWidth = T * 0.035
  c.stroke()
  c.restore()
}

function rockArt(c: Ctx, x: number, y: number, r: number, turn: number, ink: string) {
  c.save()
  c.translate(x, y)
  c.fillStyle = 'rgba(60,30,40,0.22)'
  c.beginPath()
  c.ellipse(0, r * 0.95, r * 0.95, r * 0.28, 0, 0, TAU)
  c.fill()
  const g = c.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r * 1.1)
  g.addColorStop(0, '#c9c3d6')
  g.addColorStop(1, '#6e6785')
  c.fillStyle = g
  c.strokeStyle = ink
  c.lineWidth = r * 0.13
  c.beginPath()
  c.arc(0, 0, r, 0, TAU)
  c.fill()
  c.stroke()
  c.rotate(turn)
  c.lineWidth = r * 0.1
  c.strokeStyle = 'rgba(40,30,60,0.65)'
  c.beginPath()
  c.moveTo(-r * 0.5, -r * 0.4)
  c.lineTo(-r * 0.1, -r * 0.1)
  c.lineTo(-r * 0.25, r * 0.4)
  c.moveTo(r * 0.2, -r * 0.65)
  c.lineTo(r * 0.45, -r * 0.2)
  c.moveTo(r * 0.3, r * 0.3)
  c.lineTo(r * 0.6, r * 0.45)
  c.stroke()
  c.restore()
}

export interface HalfDraw {
  scale: number
  time: number
  dt: number
  theme: HalfTheme
}

export function drawHalf(c: Ctx, l: HalfLevel, s: HalfState, v: HalfView, box: Rect, o: HalfDraw) {
  const th = o.theme
  const T = Math.min(box.w / l.w, box.h / (l.h + 0.2))
  const W = l.w * T
  const H = (l.h + 0.2) * T
  const key = `${th.id}:${l.name}:${l.route.length}:${l.start}:${l.exit}:${T.toFixed(2)}:${o.scale}`
  if (v.level !== l) {
    v.level = l
    v.x = -1
    v.puffs = []
  }
  if (v.floor?.key !== key) v.floor = { key, img: floorImage(l, T, o.scale, th) }
  const mid = (cell: number): [number, number] => [((cell % l.w) + 0.5) * T, (((cell / l.w) | 0) + 0.5) * T]

  c.save()
  c.translate(box.x + (box.w - W) / 2, box.y + (box.h - H) / 2)
  c.drawImage(v.floor.img, 0, 0, W, H)

  // 交换格
  for (const at of l.swaps) {
    const [x, y] = mid(at)
    const hot = s.hold > 0 && s.at === at
    const r = T * (hot ? 0.42 + Math.sin(o.time * 20) * 0.03 : 0.36)
    c.fillStyle = 'rgba(60,30,90,0.18)'
    round(c, x - r, y - r + T * 0.07, r * 2, r * 2, T * 0.14)
    c.fill()
    c.fillStyle = '#7a63f1'
    round(c, x - r, y - r, r * 2, r * 2, T * 0.14)
    c.fill()
    c.strokeStyle = '#fff'
    c.fillStyle = '#fff'
    c.lineWidth = T * 0.07
    c.lineCap = 'round'
    for (const k of [-1, 1]) {
      const Y = y + k * T * 0.12
      c.beginPath()
      c.moveTo(x + k * T * 0.2, Y)
      c.lineTo(x - k * T * 0.1, Y)
      c.stroke()
      arrow(c, x - k * T * 0.15, Y, k > 0 ? 3 : 1, T * 0.11)
      c.fill()
    }
  }
  // 旗子和终点
  l.flags.forEach((at, i) => {
    const [x, y] = mid(at)
    const done = l.flags.indexOf(s.flag) >= i
    flag(c, x, y, T, done ? '#4a90ff' : '#d9d2e0', done, o.time, false, th.ink)
  })
  {
    const [x, y] = mid(l.exit)
    c.fillStyle = `rgba(63,190,110,${0.16 + 0.08 * Math.sin(o.time * 4)})`
    c.beginPath()
    c.arc(x, y, T * 0.46, 0, TAU)
    c.fill()
    flag(c, x, y, T, '#2fbf6a', true, o.time, true, th.ink)
  }
  // 金币
  l.coins.forEach((at, i) => {
    if (s.coins & (1 << i)) return
    const [x, y] = mid(at)
    const Y = y + Math.sin(o.time * 3 + i) * T * 0.04
    const sx = Math.abs(Math.cos(o.time * 1.8 + i)) * 0.45 + 0.55
    c.fillStyle = '#ffce3a'
    c.strokeStyle = '#c27d0c'
    c.lineWidth = T * 0.06
    c.beginPath()
    c.ellipse(x, Y, T * 0.2 * sx, T * 0.2, 0, 0, TAU)
    c.fill()
    c.stroke()
    c.fillStyle = 'rgba(255,255,255,0.7)'
    c.beginPath()
    c.ellipse(x - T * 0.05 * sx, Y - T * 0.06, T * 0.045, T * 0.06, 0.5, 0, TAU)
    c.fill()
  })

  // 石头：掉下来之前先有影子
  const [rx, ry] = rockAt(l, s)
  const soon = l.rock && s.left && !s.rock.on && !s.won ? Math.max(0, 1 - s.rock.wait / 45) : 0
  if (soon > 0) {
    const x = (rx + 0.5) * T
    const y = (ry + 0.5) * T
    c.fillStyle = `rgba(60,30,60,${0.3 * soon})`
    c.beginPath()
    c.ellipse(x, y + T * 0.3, T * 0.4 * soon, T * 0.13 * soon, 0, 0, TAU)
    c.fill()
    c.globalAlpha = soon
    rockArt(c, x, y - (1 - soon) * T * 3, T * 0.38, 0, th.ink)
    c.globalAlpha = 1
  }

  // 小鸟
  const [bx, by] = birdAt(l, s)
  if (v.x < 0 || Math.hypot(bx - v.x, by - v.y) > 2.5) [v.x, v.y] = [bx, by]
  const k = Math.min(1, o.dt * 22)
  v.x += (bx - v.x) * k
  v.y += (by - v.y) * k
  const x = (v.x + 0.5) * T
  const y = (v.y + 0.5) * T
  if (l.rock && s.rock.on) {
    v.roll += o.dt * 5 * (s.rock.at === s.rock.to ? 0 : s.rock.to > s.rock.at ? 1 : -1)
    if (ry <= v.y) rockArt(c, (rx + 0.5) * T, (ry + 0.46) * T, T * 0.38, v.roll, th.ink)
  }
  const moving = s.at !== s.to && !s.hold && !s.down
  drawBird(c, x, y - T * 0.04, T / 52, s.dir, moving ? (o.time * 4.8) % 1 : 0, s.down ? s.down / 40 : 0, th.ink)
  if (l.rock && s.rock.on && ry > v.y) rockArt(c, (rx + 0.5) * T, (ry + 0.46) * T, T * 0.38, v.roll, th.ink)

  // 鸟四周的箭头：什么颜色的人管哪个方向，能走的才画，按着的会变大。
  if (!s.won && !s.down) {
    for (let d = 0; d < 4; d++) {
      const who = owns(s, 0, d as Dir) ? 0 : 1
      if (open(l, s.at === s.to ? s.at : s.to, d as Dir) === null) continue
      const w = s.want[who]
      const held = w.dir === d && (w.until === -1 || w.until >= s.tick)
      const r = T * (held ? 0.17 : 0.11)
      c.globalAlpha = held ? 1 : 0.62
      arrow(c, x + DX[d] * T * 0.62, y + DY[d] * T * 0.62, d as Dir, r)
      c.fillStyle = DEEP[who]
      c.strokeStyle = '#fff'
      c.lineWidth = T * 0.05
      c.lineJoin = 'round'
      c.stroke()
      c.fill()
      c.globalAlpha = 1
    }
  }

  for (const p of v.puffs) {
    p.x += p.vx * o.dt
    p.y += p.vy * o.dt
    p.vy += 5 * o.dt
    p.life -= o.dt * 1.7
    if (p.life <= 0) continue
    c.globalAlpha = p.life
    c.fillStyle = p.color
    c.beginPath()
    c.arc(p.x * T, p.y * T, T * 0.07 * p.life + 1, 0, TAU)
    c.fill()
  }
  c.globalAlpha = 1
  v.puffs = v.puffs.filter((p) => p.life > 0)
  c.restore()
}

// 屏幕边上的大按键：一个方向一个。
export function drawPad(c: Ctx, r: Rect, who: 0 | 1, d: Dir, down: boolean, ink: string) {
  const y = r.y + (down ? 4 : 0)
  const R = Math.min(r.w, r.h) * 0.26
  if (!down) {
    c.fillStyle = DEEP[who]
    round(c, r.x, r.y + 6, r.w, r.h, R)
    c.fill()
  }
  c.fillStyle = down ? DEEP[who] : HANDS[who]
  round(c, r.x, y, r.w, r.h, R)
  c.fill()
  c.strokeStyle = ink
  c.lineWidth = 2.5
  c.stroke()
  arrow(c, r.x + r.w / 2 - DX[d] * r.w * 0.05, y + r.h / 2 - DY[d] * r.w * 0.05, d, Math.min(r.w, r.h) * 0.24)
  c.fillStyle = down ? '#fff' : ink
  c.fill()
}
