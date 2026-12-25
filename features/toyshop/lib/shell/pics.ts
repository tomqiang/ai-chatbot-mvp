// 图片：要用的时候才去取，没取到就先不画。

import { ART, type Basis, type P2, type Pic } from './art'
import { makeCanvas, type Ctx, type Point, type Rect } from './ui'

export type Bitmap = CanvasImageSource & { width: number; height: number }
export interface Pics {
  get(name: Pic): Bitmap | null
}

export const plate = <K extends Pic>(name: K) => ART[name]

// 一张图放进一个框里：按宽算，坐标都以图宽为 1。
export class Plate {
  constructor(
    readonly r: Rect,
    readonly basis: Basis,
  ) {}
  at(x: number, y: number, z: number): Point {
    const b = this.basis
    return {
      x: this.r.x + (b.o[0] + x * b.x[0] + y * b.y[0] + z * b.z[0]) * this.r.w,
      y: this.r.y + (b.o[1] + x * b.x[1] + y * b.y[1] + z * b.z[1]) * this.r.w,
    }
  }
  // 一个单位高在屏幕上有多少像素
  get up() {
    return -this.basis.z[1] * this.r.w
  }
  // 屏幕上一点落在高度 z 的哪里
  floor(p: Point, z: number): { x: number; y: number } {
    const b = this.basis
    const u = (p.x - this.r.x) / this.r.w - b.o[0] - z * b.z[0]
    const v = (p.y - this.r.y) / this.r.w - b.o[1] - z * b.z[1]
    const d = b.x[0] * b.y[1] - b.y[0] * b.x[1]
    return { x: (u * b.y[1] - v * b.y[0]) / d, y: (v * b.x[0] - u * b.x[1]) / d }
  }
}

export const spot = (r: Rect, p: readonly number[]): Point => ({ x: r.x + p[0] * r.w, y: r.y + p[1] * r.w })
export const zone = (r: Rect, b: readonly number[]): Rect => ({ x: r.x + b[0] * r.w, y: r.y + b[1] * r.w, w: b[2] * r.w, h: b[3] * r.w })

export function cover(c: Ctx, pics: Pics, name: Pic, r: Rect) {
  const im = pics.get(name)
  if (!im) return
  const k = Math.max(r.w / im.width, r.h / im.height)
  const w = r.w / k
  const h = r.h / k
  c.drawImage(im, (im.width - w) / 2, (im.height - h) / 2, w, h, r.x, r.y, r.w, r.h)
}

export interface SpriteStyle {
  turn?: number
  alpha?: number
  flip?: boolean
  squash?: number // 压扁一点，1 是原样
  tint?: string
}

interface SpriteInfo {
  o: P2
  z: P2
}

const tinted = new Map<string, HTMLCanvasElement>()
function tint(im: Bitmap, name: string, color: string): HTMLCanvasElement {
  const key = `${name}:${color}`
  let out = tinted.get(key)
  if (!out) {
    const [cv, c] = makeCanvas(im.width, im.height)
    c.drawImage(im, 0, 0)
    c.globalCompositeOperation = 'multiply'
    c.fillStyle = color
    c.fillRect(0, 0, im.width, im.height)
    c.globalCompositeOperation = 'destination-in'
    c.drawImage(im, 0, 0)
    tinted.set(key, (out = cv))
  }
  return out
}

// 把一个小东西立在 at 这一点上。up 是一个单位高占多少像素。
export function sprite(c: Ctx, pics: Pics, name: Pic, at: Point, up: number, o: SpriteStyle = {}) {
  const im = pics.get(name)
  if (!im) return
  const info = ART[name] as unknown as SpriteInfo
  const w = up / -info.z[1]
  const src = o.tint ? tint(im, name, o.tint) : im
  c.save()
  c.translate(at.x, at.y)
  if (o.alpha !== undefined) c.globalAlpha *= o.alpha
  if (o.turn) c.rotate(o.turn)
  c.scale(o.flip ? -1 : 1, o.squash ?? 1)
  c.drawImage(src, -info.o[0] * w, -info.o[1] * w, w, (w * im.height) / im.width)
  c.restore()
}

export function shadow(c: Ctx, at: Point, rx: number, ry = rx * 0.5, alpha = 0.28) {
  c.save()
  c.fillStyle = `rgba(50,20,25,${alpha})`
  c.beginPath()
  c.ellipse(at.x, at.y, rx, ry, 0, 0, Math.PI * 2)
  c.fill()
  c.restore()
}
