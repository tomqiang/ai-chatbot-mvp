// 画布上的小界面：按钮、文字、卡片、拖动。整个游戏一张画布，测试里不开浏览器也能把每个画面存成图片看。

export type Ctx = CanvasRenderingContext2D
export interface Rect {
  x: number
  y: number
  w: number
  h: number
}
export type Point = { x: number; y: number }
export type Pointer = { t: 'down' | 'move' | 'up' | 'cancel'; x: number; y: number }
export interface Input {
  events: Pointer[]
  hover: Point | null // 鼠标停在哪；用手指时没有
  keys: string[]
}
export const noInput = (): Input => ({ events: [], hover: null, keys: [] })

export const INK = '#43261f'
export const SOFT = 'rgba(67,38,31,0.66)'
export const CREAM = '#fbf1de'
export const PAPER = '#f6e8cd'
export const PINK = '#de6a66'
export const GOLD = '#f0b44c'
export const TEAL = '#2f6a6c'
export const NIGHT = '#4a323b'
export const FONT = '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", "Noto Sans SC", "WenQuanYi Zen Hei", sans-serif'

let factory = (w: number, h: number): HTMLCanvasElement => {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}
export function setCanvasFactory(f: typeof factory) {
  factory = f
}
export function makeCanvas(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const c = factory(Math.max(1, Math.ceil(w)), Math.max(1, Math.ceil(h)))
  return [c, c.getContext('2d') as Ctx]
}

export const inside = (r: Rect, x: number, y: number) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h
export const inset = (r: Rect, d: number): Rect => ({ x: r.x + d, y: r.y + d, w: r.w - 2 * d, h: r.h - 2 * d })
export const mid = (r: Rect): Point => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 })
export const ease = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : 1 - (1 - t) ** 3)

export function round(c: Ctx, r: Rect, k: number) {
  const q = Math.max(0, Math.min(k, r.w / 2, r.h / 2))
  c.beginPath()
  c.moveTo(r.x + q, r.y)
  c.arcTo(r.x + r.w, r.y, r.x + r.w, r.y + r.h, q)
  c.arcTo(r.x + r.w, r.y + r.h, r.x, r.y + r.h, q)
  c.arcTo(r.x, r.y + r.h, r.x, r.y, q)
  c.arcTo(r.x, r.y, r.x + r.w, r.y, q)
  c.closePath()
}

export interface TextStyle {
  size: number
  weight?: number
  color?: string
  align?: CanvasTextAlign
  max?: number // 超过这么宽就缩小
}

export function text(c: Ctx, s: string, x: number, y: number, o: TextStyle) {
  c.textAlign = o.align ?? 'left'
  c.textBaseline = 'middle'
  c.fillStyle = o.color ?? INK
  c.font = `${o.weight ?? 500} ${o.size}px ${FONT}`
  if (o.max) {
    const w = c.measureText(s).width
    if (w > o.max) c.font = `${o.weight ?? 500} ${Math.max(9, (o.size * o.max) / w)}px ${FONT}`
  }
  c.fillText(s, x, y)
}

export function textWidth(c: Ctx, s: string, size: number, weight = 500) {
  c.font = `${weight} ${size}px ${FONT}`
  return c.measureText(s).width
}

const NO_HEAD = '，。、：；！？」）…'
const NO_TAIL = '「（'
export function rows(c: Ctx, s: string, max: number, size: number, weight = 500): string[] {
  c.font = `${weight} ${size}px ${FONT}`
  const out: string[] = []
  for (const part of s.split('\n')) {
    let row = ''
    for (const ch of part) {
      if (row && c.measureText(row + ch).width > max && !NO_HEAD.includes(ch)) {
        const open = NO_TAIL.includes(row.slice(-1))
        out.push(open ? row.slice(0, -1) : row)
        row = open ? row.slice(-1) + ch : ch
      } else row += ch
    }
    out.push(row)
  }
  return out
}

// 折行写一段，返回写完以后的 y。
export function para(c: Ctx, s: string, x: number, y: number, max: number, o: TextStyle & { line?: number }): number {
  const line = o.line ?? o.size * 1.55
  for (const row of rows(c, s, max, o.size, o.weight)) {
    text(c, row, x, y + line / 2, { ...o, max: undefined })
    y += line
  }
  return y
}
export const paraHeight = (c: Ctx, s: string, max: number, size: number, weight = 500, line = size * 1.55) => rows(c, s, max, size, weight).length * line

export function card(c: Ctx, r: Rect, k = 20, fill: string | CanvasGradient = CREAM) {
  c.save()
  c.shadowColor = 'rgba(30,12,14,0.38)'
  c.shadowBlur = 26
  c.shadowOffsetY = 10
  round(c, r, k)
  c.fillStyle = fill
  c.fill()
  c.restore()
}

export interface ButtonStyle {
  kind?: 'main' | 'plain' | 'dark' | 'pink'
  size?: number
  off?: boolean
  on?: boolean // 选中了
  k?: number
}

export class UI {
  c!: Ctx
  w = 0
  h = 0
  time = 0
  input: Input = noInput()
  taps: Point[] = []
  press: Point | null = null // 手指现在按在哪
  from: Point | null = null // 这一次从哪按下的
  dragged = false
  dropped: { from: Point; at: Point } | null = null // 刚刚拖完放手
  hot = false // 鼠标停在能点的东西上
  tapSound: () => void = () => {}

  begin(c: Ctx, w: number, h: number, dt: number, input: Input) {
    this.c = c
    this.w = w
    this.h = h
    this.time += dt
    this.input = input
    this.taps = []
    this.dropped = null
    this.hot = false
    for (const e of input.events) {
      if (e.t === 'down') {
        this.from = this.press = { x: e.x, y: e.y }
        this.dragged = false
      } else if (e.t === 'move' && this.from) {
        this.press = { x: e.x, y: e.y }
        if (Math.hypot(e.x - this.from.x, e.y - this.from.y) > 12) this.dragged = true
      } else if (e.t === 'up' && this.from) {
        const at = { x: e.x, y: e.y }
        if (this.dragged) this.dropped = { from: this.from, at }
        else this.taps.push(this.from)
        this.from = this.press = null
      } else if (e.t === 'cancel') this.from = this.press = null
    }
  }

  // 点中了这一块吗。点过一次就用掉，下面的东西收不到。
  tap(r: Rect): boolean {
    if (this.input.hover && inside(r, this.input.hover.x, this.input.hover.y)) this.hot = true
    const i = this.taps.findIndex((t) => inside(r, t.x, t.y))
    if (i < 0) return false
    this.taps.splice(i, 1)
    return true
  }
  // 把这一帧剩下的点按都吃掉（弹出来的卡片后面不能点）。
  block() {
    this.taps = []
    this.dropped = null
  }
  held(r: Rect): boolean {
    return !!this.press && !!this.from && inside(r, this.from.x, this.from.y) && inside(inset(r, -30), this.press.x, this.press.y)
  }
  hovering(r: Rect): boolean {
    return !!this.input.hover && inside(r, this.input.hover.x, this.input.hover.y)
  }

  button(r: Rect, label: string, o: ButtonStyle = {}): boolean {
    const { c } = this
    const kind = o.kind ?? 'plain'
    const down = !o.off && this.held(r)
    c.save()
    if (o.off) c.globalAlpha = 0.42
    const q = down ? inset(r, 1.5) : r
    round(c, q, o.k ?? 16)
    c.fillStyle = kind === 'main' ? GOLD : kind === 'pink' ? PINK : kind === 'dark' ? 'rgba(52,28,34,0.72)' : o.on ? '#f7d58f' : '#fffaf0'
    if (!o.off && kind !== 'dark') {
      c.shadowColor = 'rgba(60,25,20,0.28)'
      c.shadowBlur = down ? 3 : 8
      c.shadowOffsetY = down ? 1 : 3
    }
    c.fill()
    c.shadowColor = 'transparent'
    if (kind === 'plain') {
      c.strokeStyle = o.on ? '#b9782c' : 'rgba(67,38,31,0.16)'
      c.lineWidth = o.on ? 2.5 : 1
      c.stroke()
    }
    text(c, label, q.x + q.w / 2, q.y + q.h / 2 + 1, { size: o.size ?? 16, weight: 700, align: 'center', color: kind === 'dark' || kind === 'pink' ? CREAM : INK, max: q.w - 16 })
    c.restore()
    if (o.off || !this.tap(r)) return false
    this.tapSound()
    return true
  }
}
