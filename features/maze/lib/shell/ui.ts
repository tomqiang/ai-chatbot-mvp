// 画在画布上的小界面：按钮、文字、面板。整个游戏只有一张画布，
// 所以键盘、手柄和手指都走同一套按钮，测试里也能不开浏览器就把每个画面画出来看。

import { DX, DY, type Dir } from '../types'
import type { InputFrame } from './input'

export type Ctx = CanvasRenderingContext2D
export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export const AMBER = '#ffb648'
export const JADE = '#4fe3c1'
export const LAMP = [AMBER, JADE] as const
export const INK = '#12152a'
export const PAPER = '#f5f0e2'
export const FONT = '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif'

let factory = (w: number, h: number): HTMLCanvasElement => {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}
// 测试时换成 Node 里的画布。
export function setCanvasFactory(f: typeof factory) {
  factory = f
}
export function makeCanvas(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const c = factory(Math.max(1, Math.ceil(w)), Math.max(1, Math.ceil(h)))
  return [c, c.getContext('2d') as Ctx]
}

export function round(c: Ctx, x: number, y: number, w: number, h: number, r: number) {
  const k = Math.min(r, w / 2, h / 2)
  c.beginPath()
  c.moveTo(x + k, y)
  c.arcTo(x + w, y, x + w, y + h, k)
  c.arcTo(x + w, y + h, x, y + h, k)
  c.arcTo(x, y + h, x, y, k)
  c.arcTo(x, y, x + w, y, k)
  c.closePath()
}

export interface TextStyle {
  size: number
  weight?: number
  color?: string
  align?: CanvasTextAlign
  max?: number // 最宽多少，超过就缩小字号
}

export function text(c: Ctx, s: string, x: number, y: number, o: TextStyle) {
  let size = o.size
  c.textAlign = o.align ?? 'left'
  c.textBaseline = 'middle'
  c.fillStyle = o.color ?? PAPER
  c.font = `${o.weight ?? 500} ${size}px ${FONT}`
  if (o.max) {
    const w = c.measureText(s).width
    if (w > o.max) {
      size = Math.max(9, (size * o.max) / w)
      c.font = `${o.weight ?? 500} ${size}px ${FONT}`
    }
  }
  c.fillText(s, x, y)
}

export function width(c: Ctx, s: string, size: number, weight = 500): number {
  c.font = `${weight} ${size}px ${FONT}`
  return c.measureText(s).width
}

// 按字数折行，中文每个字都能断。
export function wrap(c: Ctx, s: string, x: number, y: number, max: number, line: number, o: TextStyle): number {
  c.font = `${o.weight ?? 500} ${o.size}px ${FONT}`
  let row = ''
  let n = 0
  for (const ch of s) {
    if (row && c.measureText(row + ch).width > max && !'，。、：；！？」'.includes(ch)) {
      text(c, row, x, y + n * line, o)
      row = ch
      n++
    } else row += ch
  }
  text(c, row, x, y + n * line, o)
  return n + 1
}

export function star(c: Ctx, x: number, y: number, r: number, color: string) {
  c.fillStyle = color
  c.beginPath()
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5
    const q = i % 2 ? r * 0.48 : r
    c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q)
  }
  c.closePath()
  c.fill()
}

export interface ButtonStyle {
  kind?: 'main' | 'plain' | 'ghost'
  size?: number
  color?: string
  off?: boolean
  ink?: string // 浅色底上的字
  art?: (c: Ctx, r: Rect, hot: boolean) => void // 自己画里面的内容
}

export class UI {
  c!: Ctx
  w = 0
  h = 0
  time = 0
  input!: InputFrame
  focus = ''
  sounds: { tap(): void } = { tap() {} }
  private now: { id: string; r: Rect }[] = []
  private last: { id: string; r: Rect }[] = []
  private okId = ''

  begin(c: Ctx, w: number, h: number, dt: number, input: InputFrame) {
    this.c = c
    this.w = w
    this.h = h
    this.time += dt
    this.input = input
    this.last = this.now
    this.now = []
    this.okId = ''
    // 手柄和方向键在按钮之间移动：往那个方向找最近的一个。
    const nav = input.menu.dir
    if (nav !== null && this.last.length) {
      const cur = this.last.find((b) => b.id === this.focus)
      this.focus = cur ? this.next(cur, nav) : this.last[0].id
    }
    if (input.menu.ok) {
      const cur = this.last.find((b) => b.id === this.focus)
      if (cur) this.okId = cur.id
      else if (this.last.length) this.focus = this.last[0].id
    }
  }

  private next(cur: { id: string; r: Rect }, d: Dir): string {
    const cx = cur.r.x + cur.r.w / 2
    const cy = cur.r.y + cur.r.h / 2
    let best = cur.id
    let score = Infinity
    for (const b of this.last) {
      if (b.id === cur.id) continue
      const x = b.r.x + b.r.w / 2 - cx
      const y = b.r.y + b.r.h / 2 - cy
      const along = x * DX[d] + y * DY[d]
      if (along < 4) continue
      const s = along + Math.abs(x * DY[d]) * 2.4 + Math.abs(y * DX[d]) * 2.4
      if (s < score) {
        score = s
        best = b.id
      }
    }
    return best
  }

  // 手指按下时先看有没有按到按钮，没有才当摇杆。
  overButton(x: number, y: number): boolean {
    return this.now.concat(this.last).some((b) => inside(b.r, x, y))
  }

  button(id: string, r: Rect, label: string, o: ButtonStyle = {}): boolean {
    const { c } = this
    const hot = this.focus === id && this.input.usingKeys
    if (!o.off) this.now.push({ id, r })
    if (o.art) o.art(c, r, hot)
    else {
      const kind = o.kind ?? 'plain'
      c.save()
      if (o.off) c.globalAlpha = 0.4
      round(c, r.x, r.y, r.w, r.h, 14)
      c.fillStyle = kind === 'main' ? (o.color ?? AMBER) : kind === 'ghost' ? (o.ink ? 'rgba(60,30,40,0.08)' : 'rgba(255,255,255,0.06)') : 'rgba(255,255,255,0.12)'
      c.fill()
      if (kind !== 'main') {
        c.strokeStyle = o.ink ? 'rgba(60,30,40,0.22)' : 'rgba(255,255,255,0.16)'
        c.lineWidth = 1
        c.stroke()
      }
      text(c, label, r.x + r.w / 2, r.y + r.h / 2 + 1, {
        size: o.size ?? 16,
        weight: 700,
        align: 'center',
        color: kind === 'main' ? INK : (o.ink ?? PAPER),
        max: r.w - 14,
      })
      c.restore()
    }
    if (hot) {
      c.save()
      round(c, r.x - 4, r.y - 4, r.w + 8, r.h + 8, 18)
      c.strokeStyle = '#ffffff'
      c.lineWidth = 3
      c.stroke()
      c.restore()
    }
    if (o.off) return false
    const hit = this.okId === id || this.input.taps.some((t) => inside(r, t.x, t.y))
    if (hit) {
      this.okId = ''
      this.input.taps = []
      this.sounds.tap()
    }
    return hit
  }
}

export function inside(r: Rect, x: number, y: number): boolean {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h
}
