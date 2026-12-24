// 《推墙》的画面：木桌上的一盘树篱迷宫，两颗小种子在里面找宝贝。都是现场画的。

import { DX, DY, rng, type Dir } from '../types'
import { makeCanvas, round, type Ctx } from '../shell/ui'
import { GEMS, N, slotInfo, type PushState, type Tile } from './rules'

export interface PushTheme {
  id: string
  name: string
  table: [string, string]
  grain: string
  tray: string
  hedge: string
  leaf: [string, string]
  edge: string // 路的边
  path: string
  sand: string
  extra: string[] // 角落里的小花
  ink: string
}

export const PUSH_THEMES: PushTheme[] = [
  { id: 'garden', name: '树篱花园', table: ['#c98a5b', '#a9683f'], grain: 'rgba(90,45,20,.16)', tray: 'rgba(60,30,14,.45)', hedge: '#4a9150', leaf: ['rgba(150,215,110,.35)', 'rgba(20,75,45,.3)'], edge: '#2f6b3d', path: '#f1dcae', sand: 'rgba(170,130,70,.35)', extra: ['#ff8fa8', '#ffd45e', '#ffffff'], ink: '#3a1f12' },
  { id: 'snow', name: '雪地小路', table: ['#7fa3c9', '#52769f'], grain: 'rgba(255,255,255,.12)', tray: 'rgba(20,40,70,.4)', hedge: '#eaf3fb', leaf: ['rgba(255,255,255,.9)', 'rgba(140,175,210,.28)'], edge: '#a9c3dc', path: '#b98f6a', sand: 'rgba(90,60,40,.3)', extra: ['#d94f4f', '#3f8f5b', '#d94f4f'], ink: '#1e2f49' },
  { id: 'temple', name: '沙漠神庙', table: ['#31405f', '#1f2a44'], grain: 'rgba(255,255,255,.05)', tray: 'rgba(8,12,26,.5)', hedge: '#d59a55', leaf: ['rgba(255,220,150,.25)', 'rgba(130,70,25,.18)'], edge: '#9a6330', path: '#f7e6c1', sand: 'rgba(190,140,80,.35)', extra: ['#3fb6b0', '#e36a4f', '#3fb6b0'], ink: '#f5ead3' },
]

export const TEAM = [
  { name: '红', main: '#e0563f', body: ['#ff9d6b', '#e0563f'], leaf: '#8fd65a' },
  { name: '蓝', main: '#3f6fd8', body: ['#8fc0ff', '#4a6fd8'], leaf: '#ffd45e' },
] as const

const TAU = Math.PI * 2

// 每块砖画一次存起来：通向哪几边 + 花纹
export class TileCache {
  private key = ''
  private map = new Map<string, HTMLCanvasElement>()
  get(t: Tile, T: number, scale: number, th: PushTheme): HTMLCanvasElement {
    const key = `${th.id}:${T.toFixed(2)}:${scale}`
    if (key !== this.key) {
      this.key = key
      this.map.clear()
    }
    const id = `${t.ways}:${t.id % 10}`
    let img = this.map.get(id)
    if (!img) this.map.set(id, (img = tileImage(t.ways, t.id % 10, T, scale, th)))
    return img
  }
}

function tileImage(ways: number, look: number, T: number, scale: number, th: PushTheme): HTMLCanvasElement {
  const [img, k] = makeCanvas(T * scale, T * scale)
  k.scale((T * scale) / 78 / 1, (T * scale) / 78)
  const s = 78
  const q = rng(look * 91 + ways * 7 + 3)
  k.fillStyle = 'rgba(20,20,30,.3)'
  round(k, 2, 5, s - 4, s - 5, 9)
  k.fill()
  k.fillStyle = th.hedge
  round(k, 2, 2, s - 4, s - 5, 9)
  k.fill()
  k.save()
  k.clip()
  for (let i = 0; i < 24; i++) {
    k.fillStyle = th.leaf[q() > 0.5 ? 0 : 1]
    k.beginPath()
    k.arc(q() * s, q() * s, 4 + q() * 6, 0, TAU)
    k.fill()
  }
  const w = s * 0.38
  const h = (s - w) / 2
  const path = (col: string, g: number) => {
    k.fillStyle = col
    round(k, h - g, h - g, w + 2 * g, w + 2 * g, 8)
    k.fill()
    if (ways & 1) k.fillRect(h - g, 0, w + 2 * g, h + 6)
    if (ways & 2) k.fillRect(h + w - 6, h - g, h + 8, w + 2 * g)
    if (ways & 4) k.fillRect(h - g, h + w - 6, w + 2 * g, h + 8)
    if (ways & 8) k.fillRect(0, h - g, h + 6, w + 2 * g)
  }
  path(th.edge, 4)
  path(th.path, 0)
  k.fillStyle = th.sand
  for (let i = 0; i < 6; i++) {
    k.beginPath()
    k.arc(h + 4 + q() * (w - 8), h + 4 + q() * (w - 8), 1.7, 0, TAU)
    k.fill()
  }
  if (look < 3) {
    th.extra.forEach((col) => {
      k.fillStyle = col
      k.beginPath()
      k.arc(9 + q() * 10, 9 + q() * 10, 3.3, 0, TAU)
      k.fill()
    })
  }
  k.restore()
  return img
}

const GEM_COLOR = ['#ffd034', '#ff7096', '#69c9ff', '#ffc02e', '#ff9b3d', '#a98bff', '#5fd08a', '#ff6b5e', '#ffe08a', '#7fd8d2', '#f59ad0', '#c8d2e6']

// 12 件宝贝：王冠、心、宝石、钥匙、铃铛、蘑菇、四叶草、苹果、月亮、小鱼、花、戒指
export function gemArt(c: Ctx, x: number, y: number, s: number, id: number) {
  c.save()
  c.translate(x, y)
  c.scale(s, s)
  c.strokeStyle = '#4a2a12'
  c.lineWidth = 2
  c.lineJoin = 'round'
  c.lineCap = 'round'
  c.fillStyle = GEM_COLOR[id % GEMS]
  const p = (...xy: [number, number][]) => {
    c.beginPath()
    xy.forEach(([a, b], i) => (i ? c.lineTo(a, b) : c.moveTo(a, b)))
    c.closePath()
    c.fill()
    c.stroke()
  }
  const o = (a: number, b: number, r: number, r2 = r, stroke = true) => {
    c.beginPath()
    c.ellipse(a, b, r, r2, 0, 0, TAU)
    c.fill()
    if (stroke) c.stroke()
  }
  if (id === 0) p([-12, 8], [-14, -7], [-5, 0], [0, -11], [5, 0], [14, -7], [12, 8])
  if (id === 1) {
    c.beginPath()
    c.moveTo(0, 12)
    c.bezierCurveTo(-20, -2, -10, -15, 0, -5)
    c.bezierCurveTo(10, -15, 20, -2, 0, 12)
    c.fill()
    c.stroke()
  }
  if (id === 2) {
    p([-7, -9], [7, -9], [12, -2], [0, 12], [-12, -2])
    c.beginPath()
    c.moveTo(-12, -2)
    c.lineTo(12, -2)
    c.moveTo(-4, -2)
    c.lineTo(0, 11)
    c.lineTo(4, -2)
    c.stroke()
  }
  if (id === 3) {
    c.lineWidth = 7
    const key = () => {
      c.beginPath()
      c.arc(-5, -5, 5, 0, TAU)
      c.moveTo(-1, -1)
      c.lineTo(10, 10)
      c.moveTo(6, 6)
      c.lineTo(10, 2)
      c.stroke()
    }
    key()
    c.strokeStyle = GEM_COLOR[3]
    c.lineWidth = 3.6
    key()
  }
  if (id === 4) {
    c.beginPath()
    c.moveTo(-12, 7)
    c.quadraticCurveTo(-8, 3, -8, -3)
    c.quadraticCurveTo(-7, -12, 0, -12)
    c.quadraticCurveTo(7, -12, 8, -3)
    c.quadraticCurveTo(8, 3, 12, 7)
    c.closePath()
    c.fill()
    c.stroke()
    o(0, 10, 3)
  }
  if (id === 5) {
    c.fillStyle = '#fff2dc'
    round(c, -4.5, -1, 9, 13, 4)
    c.fill()
    c.stroke()
    c.fillStyle = GEM_COLOR[5]
    c.beginPath()
    c.arc(0, -1, 12, Math.PI, 0)
    c.closePath()
    c.fill()
    c.stroke()
    c.fillStyle = '#fff'
    o(-5, -6, 2.2, 2.2, false)
    o(4, -7, 2.6, 2.6, false)
  }
  if (id === 6) {
    c.beginPath()
    c.moveTo(0, 2)
    c.quadraticCurveTo(1, 9, 6, 12)
    c.stroke()
    for (const [a, b] of [[-5, -5], [5, -5], [-5, 4], [5, 4]]) o(a, b, 5.2)
  }
  if (id === 7) {
    c.beginPath()
    c.moveTo(0, -6)
    c.bezierCurveTo(-6, -11, -14, -5, -11, 4)
    c.bezierCurveTo(-9, 12, -3, 13, 0, 10)
    c.bezierCurveTo(3, 13, 9, 12, 11, 4)
    c.bezierCurveTo(14, -5, 6, -11, 0, -6)
    c.fill()
    c.stroke()
    c.beginPath()
    c.moveTo(0, -6)
    c.lineTo(1, -12)
    c.stroke()
    c.fillStyle = '#6fbf4a'
    o(6, -11, 4.5, 2.4)
  }
  if (id === 8) {
    c.beginPath()
    c.arc(1, 0, 12, -2.3, 2.3, false)
    c.arc(-5, 0, 10, 1.75, -1.75, true)
    c.closePath()
    c.fill()
    c.stroke()
  }
  if (id === 9) {
    p([6, 0], [14, -7], [14, 7])
    o(-2, 0, 11, 7)
    c.fillStyle = '#4a2a12'
    o(-8, -2, 1.5, 1.5, false)
  }
  if (id === 10) {
    for (let i = 0; i < 5; i++) o(Math.cos((i * TAU) / 5 - 1.57) * 7, Math.sin((i * TAU) / 5 - 1.57) * 7, 5)
    c.fillStyle = '#ffd34d'
    o(0, 0, 4)
  }
  if (id === 11) {
    c.lineWidth = 6.5
    c.beginPath()
    c.arc(0, 3, 8, 0, TAU)
    c.stroke()
    c.strokeStyle = '#ffc94a'
    c.lineWidth = 3.2
    c.stroke()
    c.strokeStyle = '#4a2a12'
    c.lineWidth = 2
    c.fillStyle = '#7fe0ff'
    p([-5, -8], [0, -13], [5, -8], [0, -3])
  }
  c.restore()
}

export function seedArt(c: Ctx, x: number, y: number, s: number, who: 0 | 1, hop = 0, glad = false) {
  const t = TEAM[who]
  c.save()
  c.translate(x, y)
  c.scale(s, s)
  c.fillStyle = 'rgba(0,0,0,.25)'
  c.beginPath()
  c.ellipse(0, 17, 16, 5.5, 0, 0, TAU)
  c.fill()
  c.translate(0, -hop)
  const g = c.createLinearGradient(0, -18, 0, 18)
  g.addColorStop(0, t.body[0])
  g.addColorStop(1, t.body[1])
  c.strokeStyle = '#3a1f22'
  c.lineWidth = 2.2
  c.fillStyle = t.leaf
  for (const k of [-1, 1]) {
    c.beginPath()
    c.ellipse(k * 8, -24, 9, 4.6, k * -0.5, 0, TAU)
    c.fill()
    c.stroke()
  }
  c.fillStyle = g
  c.beginPath()
  c.moveTo(0, -20)
  c.bezierCurveTo(13, -14, 20, 4, 14, 14)
  c.quadraticCurveTo(0, 21, -14, 14)
  c.bezierCurveTo(-20, 4, -13, -14, 0, -20)
  c.fill()
  c.stroke()
  c.fillStyle = '#2c1a18'
  for (const k of [-5, 5]) {
    c.beginPath()
    c.arc(k, 0, 2.5, 0, TAU)
    c.fill()
  }
  c.lineWidth = 1.9
  c.beginPath()
  c.arc(0, 4, glad ? 5 : 3.6, 0.15, Math.PI - 0.15)
  c.stroke()
  c.fillStyle = 'rgba(255,255,255,.35)'
  c.beginPath()
  c.ellipse(-6, -8, 3, 5, 0.5, 0, TAU)
  c.fill()
  c.restore()
}

export function table(c: Ctx, w: number, h: number, th: PushTheme) {
  const bg = c.createLinearGradient(0, 0, w, h)
  bg.addColorStop(0, th.table[0])
  bg.addColorStop(1, th.table[1])
  c.fillStyle = bg
  c.fillRect(0, 0, w, h)
  c.strokeStyle = th.grain
  c.lineWidth = 2
  const q = rng(12)
  for (let y = 0; y < h + 40; y += 46) {
    c.beginPath()
    c.moveTo(0, y + q() * 10)
    c.bezierCurveTo(w * 0.3, y + 14, w * 0.6, y - 12, w, y + q() * 12)
    c.stroke()
  }
}

export interface BoardView {
  T: number // 一块砖多大
  x: number // 棋盘左上角
  y: number
  slide: { slot: number; t: number } | null // 正在推：t 从 0 到 1
  aim: { slot: number; ways: number; color: string } | null // 准备从哪儿推
  walk: { who: 0 | 1; path: number[]; t: number } | null
  glow: Map<number, number> | null // 能走到的格子
  twist: boolean // 正在挑要转的砖
  wants: number[] // 要特别亮出来的宝贝：[红 2 件, 蓝 2 件]
  time: number
  scale: number
  glad: 0 | 1 | null
}

// 入口的箭头画在哪
export function slotAt(slot: number, T: number): [number, number] {
  const { cells, dir } = slotInfo(slot)
  const at = cells[0]
  return [((at % N) + 0.5 - DX[dir]) * T, (Math.floor(at / N) + 0.5 - DY[dir]) * T]
}

export function drawBoard(c: Ctx, s: PushState, v: BoardView, th: PushTheme, cache: TileCache) {
  const { T } = v
  c.save()
  c.translate(v.x, v.y)
  c.fillStyle = th.tray
  round(c, -T * 0.17, -T * 0.17, N * T + T * 0.34, N * T + T * 0.34, T * 0.22)
  c.fill()

  // 推的时候那一行整体挪；比划的时候先挪出一点点，看得出要推哪儿。
  const nudge = v.aim && !v.slide ? 0.16 + Math.sin(v.time * 5) * 0.05 : 0
  const line = v.slide ? slotInfo(v.slide.slot) : v.aim ? slotInfo(v.aim.slot) : null
  const ease = v.slide ? 1 - Math.pow(1 - v.slide.t, 3) : 0
  const shift = (cell: number): [number, number] => {
    if (!line || !line.cells.includes(cell)) return [0, 0]
    const k = v.slide ? ease - 1 : nudge
    return [DX[line.dir] * k * T, DY[line.dir] * k * T]
  }
  const mid = (cell: number): [number, number] => {
    const [dx, dy] = shift(cell)
    return [((cell % N) + 0.5) * T + dx, (Math.floor(cell / N) + 0.5) * T + dy]
  }
  const tile = (t: Tile, x: number, y: number) => {
    c.drawImage(cache.get(t, T, v.scale, th), x - T / 2, y - T / 2, T, T)
  }
  const gem = (g: number, x: number, y: number) => {
    const owner = v.wants.indexOf(g)
    if (owner >= 0) {
      const col = TEAM[owner < 2 ? 0 : 1].main
      const r = T * (0.36 + Math.sin(v.time * 3.4 + g) * 0.025)
      c.fillStyle = '#fffaf0'
      c.beginPath()
      c.arc(x, y, r, 0, TAU)
      c.fill()
      c.strokeStyle = col
      c.lineWidth = T * 0.055
      c.stroke()
    }
    c.globalAlpha = owner >= 0 ? 1 : 0.8
    gemArt(c, x, y, (T / 78) * (owner >= 0 ? 1.25 : 0.9), g)
    c.globalAlpha = 1
  }

  const order = [...s.tiles.keys()].sort((a, b) => Number(!!line?.cells.includes(a)) - Number(!!line?.cells.includes(b)))
  for (const i of order) {
    const [x, y] = mid(i)
    tile(s.tiles[i], x, y)
    if (v.glow?.has(i)) {
      c.fillStyle = `rgba(255,250,190,${0.34 + 0.12 * Math.sin(v.time * 4)})`
      round(c, x - T * 0.46, y - T * 0.46, T * 0.92, T * 0.92, T * 0.1)
      c.fill()
    }
    if (v.twist) {
      c.strokeStyle = i === s.twisting ? '#fff' : 'rgba(255,255,255,0.35)'
      c.lineWidth = i === s.twisting ? 4 : 1.5
      round(c, x - T * 0.44, y - T * 0.44, T * 0.88, T * 0.88, T * 0.1)
      c.stroke()
    }
  }
  if (v.slide && line) {
    // 被推出去的那块
    const last = line.cells[N - 1]
    const x = ((last % N) + 0.5 + DX[line.dir] * ease) * T
    const y = (Math.floor(last / N) + 0.5 + DY[line.dir] * ease) * T
    c.globalAlpha = 1 - ease * 0.75
    tile(s.spare, x, y)
    if (s.spare.gem >= 0) gem(s.spare.gem, x, y)
    c.globalAlpha = 1
  }
  if (v.aim && !v.slide) {
    const [x, y] = slotAt(v.aim.slot, T)
    const d = slotInfo(v.aim.slot).dir
    const X = x + DX[d] * (nudge - 0.12) * T
    const Y = y + DY[d] * (nudge - 0.12) * T
    tile({ ...s.spare, ways: v.aim.ways }, X, Y)
    if (s.spare.gem >= 0) gem(s.spare.gem, X, Y)
    c.strokeStyle = v.aim.color
    c.lineWidth = T * 0.06
    round(c, X - T * 0.49, Y - T * 0.49, T * 0.98, T * 0.98, T * 0.12)
    c.stroke()
  }
  s.tiles.forEach((t, i) => {
    if (t.gem >= 0) gem(t.gem, ...mid(i))
  })

  // 两颗种子；站在同一格时错开一点
  const at = ([0, 1] as const).map((who): [number, number, number] => {
    const w = v.walk
    if (w && w.who === who) {
      const k = Math.min(w.path.length - 1.0001, w.t)
      const i = Math.max(0, Math.floor(k))
      const [ax, ay] = mid(w.path[i])
      const [bx, by] = mid(w.path[Math.min(i + 1, w.path.length - 1)])
      const f = k - i
      return [ax + (bx - ax) * f, ay + (by - ay) * f, Math.abs(Math.sin(f * Math.PI)) * 7]
    }
    return [...mid(s.pawns[who]), 0]
  })
  const near = Math.hypot(at[0][0] - at[1][0], at[0][1] - at[1][1]) < T * 0.4
  for (const who of (at[0][1] <= at[1][1] ? [0, 1] : [1, 0]) as (0 | 1)[]) {
    const [x, y, hop] = at[who]
    const turn = s.turn === who && s.phase !== 'over' && !v.walk && !v.slide
    const off = near ? (who ? 0.2 : -0.2) * T : 0
    if (turn) {
      c.strokeStyle = '#fff'
      c.globalAlpha = 0.6 + 0.4 * Math.sin(v.time * 5)
      c.lineWidth = T * 0.05
      c.beginPath()
      c.ellipse(x + off, y + T * 0.17, T * 0.32, T * 0.15, 0, 0, TAU)
      c.stroke()
      c.globalAlpha = 1
    }
    seedArt(c, x + off, y - T * 0.04, T / 72, who, hop + (v.glad === who ? Math.abs(Math.sin(v.time * 7)) * 9 : 0), v.glad === who)
  }
  c.restore()
}

export function arrowArt(c: Ctx, x: number, y: number, d: Dir, r: number, color: string) {
  c.fillStyle = color
  c.beginPath()
  c.moveTo(x + DX[d] * r, y + DY[d] * r)
  c.lineTo(x - DX[d] * r * 0.6 + DY[d] * r * 0.85, y - DY[d] * r * 0.6 + DX[d] * r * 0.85)
  c.lineTo(x - DX[d] * r * 0.6 - DY[d] * r * 0.85, y - DY[d] * r * 0.6 - DX[d] * r * 0.85)
  c.closePath()
  c.fill()
}

