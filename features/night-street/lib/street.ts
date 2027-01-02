import * as THREE from 'three'
import { Kit, seeded } from './kit'
import { Signs, type Face } from './signs'

// 街宽 5.2 米，从车站出口（z = 3）一直走到高架桥后面的小神社（z = -50）。
// 每家店都在自己的坐标里搭：x 沿着门面从左到右，z 朝街是正，y 朝上。
export const HALF = 2.6
export const END = -52

export type Fx = 'vend' | 'phone' | 'bell' | 'door'

export interface Spot {
  word: string // 动漫日语里的词 id
  fx?: Fx
  p: THREE.Vector3
  size: THREE.Vector3
  shop: string
}

const WOOD = '#5a3b27'
const DARK = '#2e211b'

export class Street {
  kit = new Kit()
  signs: Signs
  spots: Spot[] = []
  steam: THREE.Vector3[] = []
  // 走路要绕开的东西：圆心和半径
  solids: { x: number; z: number; r: number }[] = []
  private shop = ''
  private zones = 0
  private rnd = seeded(20270101)

  constructor() {
    this.signs = new Signs(this.kit)
    this.build()
  }

  private solid(x: number, z: number, r: number) {
    const p = this.kit.point(x, 0, z)
    this.solids.push({ x: p.x, z: p.z, r })
  }

  private tap(word: string, x: number, y: number, z: number, w: number, h: number, d = 0.5, fx?: Fx) {
    const p = this.kit.point(x, y, z)
    const a = this.kit.point(x + w / 2, y + h / 2, z + d / 2).sub(p)
    this.spots.push({ word, p, size: new THREE.Vector3(Math.abs(a.x) * 2, Math.abs(a.y) * 2, Math.abs(a.z) * 2), shop: this.shop, fx })
  }

  private lot(side: -1 | 1, z0: number, w: number, shop: string, run: (w: number) => void) {
    this.shop = shop
    // 左边的店朝 +x，右边的店朝 -x；x = 0 是从街上看过去最左边
    if (side < 0) this.kit.at(-HALF, 0, z0, Math.PI / 2, () => run(w))
    else this.kit.at(HALF, 0, z0 - w, -Math.PI / 2, () => run(w))
  }

  // 一楼：两边的柱子、门楣，中间往里凹进去的店面。返回店里的区域
  private front(w: number, o: { wall: string; mat?: 'wood' | 'plaster' | 'tile' | 'brick' | 'metal'; x0: number; x1: number; top: number; G: number; deep: number; floor: string; back: string; lamp: string; power: number; inside: () => void }) {
    const k = this.kit
    const { x0, x1, top, G, deep } = o
    k.box(x0 / 2, 0, -2.5, x0, G, 5, o.wall, { mat: o.mat })
    k.box((x1 + w) / 2, 0, -2.5, w - x1, G, 5, o.wall, { mat: o.mat })
    k.box((x0 + x1) / 2, top, -0.15, x1 - x0, G - top, 0.3, o.wall, { mat: o.mat })
    const zone = ++this.zones
    k.zone = zone
    const mid = (x0 + x1) / 2
    const wide = x1 - x0
    k.box(mid, 0.02, -deep / 2, wide, 0.04, deep, o.floor)
    k.box(mid, top, -deep / 2 - 0.15, wide, 0.05, deep, '#8d7a62')
    k.box(mid, 0, -deep, wide, top, 0.06, o.back)
    k.box(x0 + 0.02, 0, -deep / 2, 0.04, top, deep, o.back)
    k.box(x1 - 0.02, 0, -deep / 2, 0.04, top, deep, o.back)
    for (let i = 0; i < Math.max(1, Math.round(wide / 1.8)); i++) {
      const n = Math.max(1, Math.round(wide / 1.8))
      k.lamp(x0 + (wide * (i + 0.5)) / n, top - 0.5, -deep * 0.45, o.lamp, o.power, 4.2)
    }
    o.inside()
    k.zone = 0
    // 店里的光洒到街上
    for (let i = 0; i < Math.max(1, Math.round(wide / 2)); i++) {
      const n = Math.max(1, Math.round(wide / 2))
      k.lamp(x0 + (wide * (i + 0.5)) / n, 1.5, 0.35, o.lamp, o.power * 0.62, 5)
    }
  }

  private windowBox(x: number, y: number, w: number, h: number, lit: string | null, o: { frame?: string; lattice?: number; curtain?: string; z?: number } = {}) {
    const k = this.kit
    const z = o.z ?? 0
    const f = o.frame ?? '#3b3230'
    k.box(x, y - 0.06, z + 0.03, w + 0.14, 0.06, 0.16, f)
    k.box(x, y + h, z + 0.03, w + 0.14, 0.06, 0.12, f)
    k.box(x - w / 2 - 0.035, y, z + 0.03, 0.07, h, 0.12, f)
    k.box(x + w / 2 + 0.035, y, z + 0.03, 0.07, h, 0.12, f)
    if (lit) {
      k.box(x, y, z + 0.005, w, h, 0.02, lit, { glow: 0.85 })
      if (o.curtain) {
        k.box(x - w * 0.36, y, z + 0.02, w * 0.28, h, 0.02, o.curtain, { glow: 0.5 })
        k.box(x + w * 0.36, y, z + 0.02, w * 0.28, h, 0.02, o.curtain, { glow: 0.5 })
      }
    } else k.box(x, y, z + 0.005, w, h, 0.02, '#1c2a3d', { glow: 0.5 })
    const n = o.lattice ?? 2
    for (let i = 1; i < n; i++) k.box(x - w / 2 + (w * i) / n, y, z + 0.035, 0.035, h, 0.03, f)
    k.box(x, y + h * 0.5, z + 0.035, w, 0.03, 0.03, f)
  }

  private aircon(x: number, y: number, z = 0.2) {
    const k = this.kit
    k.box(x, y, z, 0.78, 0.55, 0.3, '#b9b6ab')
    k.tube(x - 0.12, y + 0.275, z + 0.155, 0.2, 0.02, '#3c3f42', { rx: Math.PI / 2, n: 14 })
    k.box(x, y - 0.05, z, 0.7, 0.05, 0.3, '#5d5a55')
    k.wire(k.point(x + 0.35, y + 0.1, z - 0.1).applyMatrix4(k.m.clone().invert()), new THREE.Vector3(x + 0.42, y - 0.34, 0.03), 0.025, '#8f8b80')
  }

  // 瓦屋顶，屋檐朝街
  private tileRoof(w: number, y: number, deep: number, color: string, pitch = 0.5, over = 0.55) {
    const k = this.kit
    const run = deep / 2 + over
    const len = run / Math.cos(pitch)
    const rise = Math.tan(pitch) * run
    k.box(w / 2, y + rise / 2 - 0.06, -deep / 2 + run / 2, w + 0.3, 0.12, len, color, { mat: 'roof', rx: pitch, seg: 0.5 })
    k.box(w / 2, y + rise / 2 - 0.06, -deep / 2 - run / 2, w + 0.3, 0.12, len, color, { mat: 'roof', rx: -pitch, seg: 0.5 })
    k.box(w / 2, y + rise - 0.04, -deep / 2, w + 0.36, 0.2, 0.3, color)
    k.box(w / 2, y - 0.12, over - 0.02, w + 0.3, 0.1, 0.08, '#4a382c')
    // 山墙
    const tri = new THREE.Shape([new THREE.Vector2(-deep / 2, 0), new THREE.Vector2(deep / 2, 0), new THREE.Vector2(0, Math.tan(pitch) * (deep / 2))])
    const g = new THREE.ShapeGeometry(tri)
    k.add(g, w - 0.02, y + 0.1, -deep / 2, '#8c7a62', { ry: Math.PI / 2 })
    k.add(g, 0.02, y + 0.1, -deep / 2, '#8c7a62', { ry: -Math.PI / 2 })
  }

  // 一楼的小雨檐
  private eave(w: number, y: number, color: string, out = 0.85) {
    const k = this.kit
    k.box(w / 2, y, out / 2 - 0.02, w + 0.1, 0.09, out + 0.1, color, { mat: 'roof', rx: 0.3, seg: 0.4 })
    k.box(w / 2, y - 0.2, out - 0.08, w + 0.1, 0.08, 0.07, '#3a2a20')
    for (let x = 0.15; x < w; x += 0.6) k.box(x, y - 0.14, out / 2 - 0.05, 0.05, 0.06, out - 0.05, '#3a2a20', { rx: 0.3 })
  }

  private flatRoof(w: number, y: number, color: string) {
    const k = this.kit
    k.box(w / 2, y, -2.5, w, 0.1, 5, '#555a60')
    k.box(w / 2, y, -0.1, w, 0.45, 0.2, color)
    k.box(w / 2, y, -4.9, w, 0.45, 0.2, color)
    k.box(0.1, y, -2.5, 0.2, 0.45, 5, color)
    k.box(w - 0.1, y, -2.5, 0.2, 0.45, 5, color)
  }

  private stool(x: number, z: number, color = '#a33a2c') {
    const k = this.kit
    k.tube(x, 0.02, z, 0.05, 0.42, '#55504b', { n: 6 })
    k.tube(x, 0.44, z, 0.17, 0.07, color, { n: 12 })
  }

  private pendant(x: number, y: number, z: number, color: string) {
    const k = this.kit
    k.tube(x, y, z, 0.13, 0.13, '#2b2320', { r2: 0.05, n: 12 })
    k.ball(x, y - 0.02, z, 0.07, color, { glow: 3, n: 8 })
    k.tube(x, y + 0.1, z, 0.008, 0.5, '#1a1512', { n: 4 })
  }

  // 店里的人：圆圆的小人，没有画脸细节
  private person(x: number, z: number, o: { body: string; cap?: string; hair?: string; tall?: number; back?: boolean; sit?: boolean; glasses?: boolean }) {
    const k = this.kit
    const t = o.tall ?? 1
    const y = o.sit ? 0.45 : 0.55
    if (!o.sit) k.tube(x, 0.04, z, 0.15, 0.55, '#3a3f4b', { n: 8 })
    k.ball(x, y + 0.34 * t, z, 0.24, o.body, { sy: 1.5 * t, sz: 0.8, n: 12 })
    k.ball(x - 0.25, y + 0.36 * t, z + (o.back ? -0.08 : 0.08), 0.085, o.body, { sy: 2.1, rz: -0.35, n: 8 })
    k.ball(x + 0.25, y + 0.36 * t, z + (o.back ? -0.08 : 0.08), 0.085, o.body, { sy: 2.1, rz: 0.35, n: 8 })
    const hy = y + 0.34 * t + 0.5 * t
    k.ball(x, hy, z, 0.19, '#e8b893', { n: 14 })
    k.ball(x, hy + 0.05, z + (o.back ? 0.03 : -0.045), 0.2, o.hair ?? '#2a211f', { sy: 0.95, n: 14 })
    if (!o.back) {
      k.ball(x - 0.065, hy, z + 0.178, 0.017, '#241a18', { n: 6 })
      k.ball(x + 0.065, hy, z + 0.178, 0.017, '#241a18', { n: 6 })
    }
    if (o.glasses)
      for (const a of [-0.07, 0.07]) k.add(new THREE.TorusGeometry(0.05, 0.009, 5, 14), x + a, hy, z + 0.19, '#201a18')
    if (o.cap) k.tube(x, hy + 0.08, z, 0.198, 0.07, o.cap, { n: 14 })
  }

  private plant(x: number, z: number, s = 1, pot = '#8a4b32') {
    const k = this.kit
    k.tube(x, 0, z, 0.13 * s, 0.24 * s, pot, { r2: 0.17 * s, n: 8 })
    for (let i = 0; i < 22; i++) {
      const a = i * 2.4
      const up = (i % 6) / 5
      const r = (0.1 + 0.14 * Math.sin((0.25 + up * 0.7) * Math.PI)) * s
      k.ball(x + Math.cos(a) * r, (0.3 + up * 0.5) * s, z + Math.sin(a) * r, 0.1 * s, ['#3f6b3c', '#2f5a38', '#55804a'][i % 3], { mat: 'leaf', n: 6, sy: 0.38, sx: 1.25, rz: Math.cos(a) * 0.7, rx: -Math.sin(a) * 0.7 })
    }
  }

  private crate(x: number, y: number, z: number, color: string, ry = 0) {
    const k = this.kit
    k.at(x, y, z, ry, () => {
      k.box(0, 0.02, 0, 0.46, 0.24, 0.32, '#1d1612')
      for (const h of [0, 0.1, 0.2]) {
        for (const a of [0.17, -0.17]) k.box(0, h, a, 0.5, 0.075, 0.03, color)
        for (const a of [0.235, -0.235]) k.box(a, h, 0, 0.03, 0.075, 0.36, color)
      }
      for (const a of [0.235, -0.235]) for (const b of [0.17, -0.17]) k.box(a, 0, b, 0.04, 0.28, 0.04, color)
      for (let i = 0; i < 6; i++) k.tube(-0.15 + (i % 3) * 0.15, 0.24, -0.08 + Math.floor(i / 3) * 0.16, 0.04, 0.1, '#5a3418', { n: 7 })
    })
  }

  private bicycle(x: number, z: number, ry: number, color: string) {
    const k = this.kit
    k.at(x, 0, z, ry, () => {
      const r = 0.31
      const ring = new THREE.TorusGeometry(r, 0.018, 5, 22)
      k.add(ring, -0.5, r + 0.02, 0, '#22242a')
      k.add(ring, 0.5, r + 0.02, 0, '#22242a')
      const p = (a: number, b: number) => new THREE.Vector3(a, b, 0)
      const bar = (a: THREE.Vector3, b: THREE.Vector3, c = color, t = 0.017) => k.wire(a, b, t, c)
      bar(p(-0.5, 0.33), p(-0.05, 0.3))
      bar(p(-0.05, 0.3), p(-0.18, 0.78))
      bar(p(-0.5, 0.33), p(-0.16, 0.66))
      bar(p(-0.05, 0.3), p(0.36, 0.7))
      bar(p(-0.15, 0.62), p(0.36, 0.72))
      bar(p(0.5, 0.33), p(0.35, 0.9))
      bar(new THREE.Vector3(0.33, 0.93, -0.24), new THREE.Vector3(0.33, 0.93, 0.24), '#8d9299')
      k.box(-0.19, 0.79, 0, 0.24, 0.06, 0.14, '#2b2420')
      k.box(0.55, 0.66, 0, 0.27, 0.2, 0.32, '#6d5a42', { mat: 'wood' })
      k.ball(0.47, 0.6, 0, 0.035, '#fff3cf', { glow: 1.4, n: 6 })
    })
  }

  private pole(x: number, z: number, side: number) {
    const k = this.kit
    k.tube(x, 0, z, 0.13, 7.4, '#6b6862', { r2: 0.1, n: 10 })
    for (const y of [6.3, 6.9]) k.box(x, y, z, 1.5, 0.08, 0.08, '#57534c')
    k.tube(x - side * 0.35, 5.3, z, 0.2, 0.62, '#7c8488', { n: 12 })
    k.box(x, 1.0, z, 0.3, 0.9, 0.02, '#c9a227')
    // 路灯
    k.wire(new THREE.Vector3(x, 4.35, z), new THREE.Vector3(x - side * 0.75, 4.5, z), 0.03, '#6b6862')
    k.tube(x - side * 0.85, 4.38, z, 0.2, 0.12, '#4b5054', { r2: 0.09, n: 12 })
    k.tube(x - side * 0.85, 4.35, z, 0.15, 0.04, '#dff3ff', { glow: 2.4, n: 12 })
    k.lamp(x - side * 0.85, 4.2, z, '#b9dcff', 9, 8, 0.9)
  }

  private board(x: number, z: number, ry: number, lines: [string, string][], title: string) {
    const k = this.kit
    k.at(x, 0, z, ry, () => {
      k.box(0, 0.02, 0, 0.62, 0.95, 0.05, '#4a3324', { rx: -0.14, mat: 'wood' })
      k.box(0, 0.02, -0.26, 0.62, 0.92, 0.04, '#3a281d', { rx: 0.14 })
      this.signs.flat(0, 0.52, 0.035, 0.53, 0.8, {
        bg: '#22312b',
        draw: (g, w, h) => {
          g.fillStyle = '#f3e7c8'
          g.textAlign = 'center'
          g.textBaseline = 'middle'
          g.font = `400 ${h * 0.125}px ns-hand, sans-serif`
          g.fillText(title, w / 2, h * 0.12, w * 0.9)
          g.fillRect(w * 0.12, h * 0.205, w * 0.76, 2)
          lines.forEach(([a, b], i) => {
            const y = h * (0.31 + i * (0.64 / lines.length))
            g.textAlign = 'left'
            g.fillStyle = ['#ffd98a', '#f6b6a0', '#bfe3c0', '#f3e7c8'][i % 4]
            g.font = `400 ${h * 0.098}px ns-hand, sans-serif`
            g.fillText(a, w * 0.07, y, w * 0.6)
            g.textAlign = 'right'
            g.fillStyle = '#f3e7c8'
            g.font = `400 ${h * 0.08}px ns-hand, sans-serif`
            g.fillText(b, w * 0.94, y)
          })
        },
        sub: lines.map((l) => l.join('')).join('') + title,
        font: 'hand',
      }, { rx: -0.14, px: 480 })
    })
  }

  private strips(x0: number, y: number, z: number, items: string[], o: { bg?: string; ink?: string; glow?: number; gap?: number; h?: number; font?: Face['font'] } = {}) {
    items.forEach((t, i) => this.signs.flat(x0 + i * (o.gap ?? 0.27), y, z, 0.2, o.h ?? 0.72, { text: t, vertical: true, bg: o.bg ?? '#f4e6c2', ink: o.ink ?? '#a5281c', font: o.font ?? 'brush', size: 0.8 }, { glow: o.glow ?? 0.85, px: 330 }))
  }

  // ---------- 左边 ----------

  private ramen(w: number) {
    const k = this.kit
    const s = this.signs
    const G = 3
    this.front(w, {
      wall: WOOD, mat: 'wood', x0: 0.5, x1: w - 0.5, top: 2.35, G, deep: 2.3, floor: '#6b5a48', back: '#c9a06c', lamp: '#ffb45e', power: 2.6,
      inside: () => {
        // 吧台和老板
        k.box(w / 2, 0, -1.0, w - 1, 0.98, 0.5, '#7a4a2c', { mat: 'wood' })
        k.box(w / 2, 0.98, -0.95, w - 1, 0.07, 0.66, '#b07a47')
        for (let x = 1.1; x < w - 0.8; x += 0.85) this.stool(x, -0.35)
        this.person(w / 2 + 0.43, -1.65, { body: '#eee7da', cap: '#f5f0e6', tall: 1.05 })
        this.person(1.0, -0.35, { body: '#3c5a7a', back: true, sit: true, hair: '#3b2a22' })
        for (let i = 0; i < 3; i++) {
          k.tube(1.4 + i * 1.25, 1.05, -0.9, 0.09, 0.09, '#b03a2c', { r2: 0.15, n: 14 })
          k.tube(1.4 + i * 1.25, 1.13, -0.9, 0.13, 0.012, '#f2c772', { n: 14, glow: 0.9 })
        }
        k.tube(w / 2 + 1.35, 0.98, -1.7, 0.27, 0.55, '#8d9094', { n: 16 })
        for (let i = 0; i < 4; i++) this.pendant(1.0 + i * ((w - 2) / 3), 1.95, -0.95, '#ffcf87')
        k.box(w / 2, 1.05, -2.1, w - 1.4, 0.05, 0.25, '#6a4128')
        for (let x = 0.9; x < w - 0.9; x += 0.19) k.tube(x, 1.1, -2.1, 0.06, 0.16 + this.rnd() * 0.06, ['#d8d0c0', '#7c3326', '#3a5a4a', '#c89a4a'][Math.floor(this.rnd() * 4)], { n: 7 })
        this.strips(0.95, 1.63, -2.2, ['しょうゆ', 'しお', 'たまご', 'ぶたにく', 'みそ', 'ビール', 'ごはん'], { gap: 0.62, h: 0.5, glow: 0.8 })
      },
    })
    this.steam.push(k.point(w / 2 + 1.35, 1.7, -1.5), k.point(1.4, 1.2, -0.8))
    // 推拉门拉开一半
    for (const x of [0.62, w - 1.25, w - 0.62]) k.box(x, 0, -0.06, 0.07, 2.35, 0.07, DARK)
    for (let y = 0.5; y < 2.3; y += 0.45) k.box(w - 0.93, y, -0.06, 0.6, 0.03, 0.03, DARK)
    this.eave(w, 2.95, '#39424c')
    s.noren(w / 2, 2.1, 0.08, w - 1.3, 0.54, { text: 'ラーメン', bg: '#a32a1e', ink: '#fff4df', font: 'brush', size: 0.78 }, { sway: 1, glow: 0.62, px: 230 })
    // 大招牌
    k.box(w / 2, 3.28, 0.3, w - 0.6, 0.92, 0.16, '#3a2419', { mat: 'wood' })
    s.flat(w / 2, 3.74, 0.39, w - 0.75, 0.78, { text: 'ラーメン 月うさぎ', font: 'brush', bg: '#f1dfb4', ink: '#8c1c12', size: 0.74, light: true }, { glow: 0.9 })
    k.lamp(w / 2, 3.7, 1.0, '#ffcf8f', 2.4, 4.5)
    for (const x of [0.28, w - 0.28]) {
      s.lantern(x, 2.05, 0.6, 0.25, 0.66, { text: 'ラーメン', vertical: true, bg: '#d8331f', ink: '#1d0d08', font: 'brush', size: 0.62, light: true }, 1.25)
      k.lamp(x, 2.05, 0.95, '#ff6a35', 2.3, 4.2, 0.85)
    }
    k.box(w / 2, G, -2.5, w, 2.35, 4.9, '#9b8362', { mat: 'plaster' })
    for (let x = 0.05; x <= w; x += (w - 0.1) / 3) k.box(x, G, 0.0, 0.12, 2.35, 0.1, DARK)
    this.windowBox(1.5, 4.35, 1.3, 0.85, '#ffc27a', { lattice: 4, curtain: '#c9803f', z: -0.05 })
    this.windowBox(w - 1.5, 4.35, 1.3, 0.85, null, { lattice: 4, z: -0.05 })
    this.tileRoof(w, G + 2.35, 5, '#3c4652')
    this.board(w - 0.25, 0.95, -1.05, [['ラーメン', '800円'], ['たまご', '100円'], ['ビール', '500円']], 'きょうのおすすめ')
    this.stool(0.5, 0.95, '#3b5c7d')
    // 筷子筒、酱油瓶
    k.tube(2.05, 1.05, -0.8, 0.045, 0.13, '#8a5a34', { n: 8 })
    for (let i = 0; i < 6; i++) k.box(2.02 + (i % 3) * 0.025, 1.12, -0.81 + Math.floor(i / 3) * 0.025, 0.012, 0.16, 0.012, '#e0bd8a', { rz: (i - 2.5) * 0.05, glow: 0.5 })
    k.tube(3.35, 1.05, -0.8, 0.045, 0.15, '#3a1d12', { n: 8 })
    k.tube(3.35, 1.2, -0.8, 0.02, 0.04, '#c8372c', { n: 6 })
    this.tap('v-raamen', w / 2, 3.74, 0.4, w - 0.8, 0.9)
    this.tap('v-raamen', w / 2, 2.1, 0.1, w - 1.3, 0.54, 0.2)
    ;['v-shouyu', 'v-shio', 'v-tamago', 'v-butaniku', '', 'v-biiru', 'v-gohan'].forEach((word, i) => word && this.tap(word, 0.95 + i * 0.62, 1.63, -2.2, 0.5, 0.5, 0.2))
    this.tap('v-hashi', 2.05, 1.18, -0.8, 0.34, 0.4, 0.3)
    this.tap('v-shouyu', 3.35, 1.15, -0.8, 0.3, 0.4, 0.3)
    this.tap('v-isu', 2.8, 0.3, -0.35, 1.8, 0.55, 0.4)
    this.tap('v-itadakimasu', 1.0, 1.0, -0.35, 0.6, 1.1, 0.5)
    this.tap('v-chuumon', w / 2 + 0.43, 1.45, -1.65, 0.5, 0.8, 0.5)
    this.tap('v-kyou', w - 0.25, 0.55, 0.95, 0.7, 1, 0.5)
    this.solid(w - 0.25, 0.95, 0.4)
  }

  private books(w: number) {
    const k = this.kit
    const s = this.signs
    const G = 2.9
    this.front(w, {
      wall: '#8f8a78', mat: 'plaster', x0: 0.3, x1: w - 0.3, top: 2.3, G, deep: 2.1, floor: '#7b6a53', back: '#a98a5e', lamp: '#ffe0a8', power: 2.3,
      inside: () => {
        const cols = ['#a33b2e', '#2f5d7c', '#d7b24a', '#3f7350', '#e6dcc6', '#6a4a7c', '#c96f3b', '#27405c']
        for (let y = 0.3; y < 2; y += 0.42) {
          k.box(w / 2, y, -1.95, w - 0.9, 0.04, 0.28, '#6b4a2f')
          for (let x = 0.55; x < w - 0.55; ) {
            const t = 0.04 + this.rnd() * 0.06
            k.box(x, y + 0.04, -1.93, t, 0.24 + this.rnd() * 0.1, 0.2, cols[Math.floor(this.rnd() * 8)], { seg: 9 })
            x += t + 0.008 + (this.rnd() < 0.05 ? 0.14 : 0)
          }
        }
        k.box(w / 2, 0, -1.1, 2.4, 0.72, 0.8, '#70492c', { mat: 'wood' })
        for (let i = 0; i < 12; i++) k.box(w / 2 - 1 + (i % 6) * 0.4, 0.72 + 0, -1.28 + Math.floor(i / 6) * 0.36, 0.3, 0.05 + this.rnd() * 0.16, 0.24, cols[i % 8], { ry: this.rnd() * 0.3 - 0.15, seg: 9 })
        this.pendant(1.3, 1.9, -1, '#ffe2b0')
        this.pendant(w - 1.3, 1.9, -1, '#ffe2b0')
        this.person(w - 0.95, -1.35, { body: '#5f7a52', hair: '#8d8a86', tall: 0.92, glasses: true })
      },
    })
    // 条纹遮阳棚
    const n = 14
    for (let i = 0; i < n; i++) k.box(0.15 + ((w - 0.3) * (i + 0.5)) / n, 2.62, 0.5, (w - 0.3) / n, 0.04, 1.12, i % 2 ? '#e9dfc6' : '#2e6b55', { rx: 0.34, seg: 0.4 })
    for (let i = 0; i < n; i++) k.box(0.15 + ((w - 0.3) * (i + 0.5)) / n, 2.28, 1.03, (w - 0.3) / n, 0.17, 0.02, i % 2 ? '#e9dfc6' : '#2e6b55')
    // 门口的书车
    k.box(1.1, 0.35, 0.6, 1.3, 0.06, 0.5, '#7a5233', { mat: 'wood' })
    k.box(1.1, 0.35, 0.36, 1.3, 0.42, 0.04, '#7a5233')
    for (let x = 0.52; x < 1.7; x += 0.085) k.box(x, 0.41, 0.55, 0.07, 0.24 + this.rnd() * 0.08, 0.28, ['#a33b2e', '#2f5d7c', '#d7b24a', '#3f7350', '#e6dcc6', '#c96f3b'][Math.floor(this.rnd() * 6)], { rx: -0.16, seg: 9 })
    for (const x of [0.55, 1.65]) k.tube(x, 0, 0.6, 0.03, 0.36, '#4a3a2c', { n: 5 })
    k.box(w / 2, 2.95, 0.12, w - 0.5, 0.74, 0.14, '#23483c')
    s.flat(w / 2, 3.32, 0.2, w - 0.6, 0.64, { text: '本 ねこのて書房', font: 'round', bg: '#2a5a4a', ink: '#f8eecb', size: 0.68, light: true, edge: '#d8c489' }, { glow: 1.05 })
    k.lamp(w / 2, 3.3, 0.9, '#ffeec2', 1.6, 4)
    k.box(w / 2, G, -2.5, w, 2.5, 5, '#a59a82', { mat: 'plaster' })
    this.windowBox(1.35, 4.25, 1.1, 0.95, null)
    this.windowBox(w - 1.45, 4.25, 1.3, 0.95, '#ffd9a0', { curtain: '#d98f6a' })
    this.aircon(w / 2 + 0.05, 4.05)
    this.flatRoof(w, G + 2.5, '#8c826d')
    this.signs.flat(w - 0.18, 1.75, 0.42, 0.34, 1.0, { text: 'まんが', vertical: true, font: 'fat', bg: '#f4c63d', ink: '#20261f', size: 0.72, light: true }, { glow: 1.15, ry: 0 })
    k.box(w - 0.18, 1.2, 0.34, 0.4, 1.1, 0.14, '#3a3b38')
    // 报纸架
    k.box(2.25, 0, 0.55, 0.42, 0.75, 0.3, '#54585c')
    for (const y of [0.3, 0.55]) k.box(2.25, y, 0.68, 0.36, 0.2, 0.08, '#e6e2d6', { rx: -0.2 })
    s.flat(2.25, 0.86, 0.6, 0.42, 0.18, { text: 'しんぶん', font: 'round', bg: '#31475a', ink: '#fff', size: 0.7 }, { glow: 0.8, px: 300 })
    this.tap('v-shinbun', 2.25, 0.5, 0.6, 0.55, 1, 0.5)
    this.tap('v-hon', w / 2, 3.32, 0.2, w - 0.8, 0.8)
    this.tap('v-hon', 1.1, 0.5, 0.55, 1.3, 0.5, 0.5)
    this.tap('v-megane', w - 0.95, 1.2, -1.35, 0.6, 1.1, 0.5)
    this.tap('v-manga', w - 0.18, 1.75, 0.4, 0.5, 1.1)
  }

  private cafe(w: number) {
    const k = this.kit
    const s = this.signs
    const G = 2.95
    this.front(w, {
      wall: '#6e3b2c', mat: 'brick', x0: 1.55, x1: w - 0.45, top: 2.15, G, deep: 2.0, floor: '#4b3326', back: '#8a5a38', lamp: '#ffb765', power: 1.9,
      inside: () => {
        k.box(w / 2 + 0.6, 0, -1.55, 2.6, 1.0, 0.45, '#5a3422', { mat: 'wood' })
        k.box(w / 2 + 0.6, 1.0, -1.52, 2.7, 0.05, 0.55, '#8a5a34')
        for (let i = 0; i < 9; i++) k.tube(w / 2 - 0.5 + i * 0.27, 1.6, -1.85, 0.05, 0.13, ['#efe6d2', '#7fa3a8', '#c8744e'][i % 3], { n: 8 })
        k.box(w / 2 + 0.6, 1.55, -1.85, 2.5, 0.04, 0.2, '#5a3422')
        this.person(w / 2 + 0.5, -1.8 + 0.02, { body: '#2f2a2a', hair: '#b7b0a6', tall: 1 })
        this.pendant(w / 2 - 0.1, 1.75, -0.9, '#ffc27a')
        this.pendant(w / 2 + 1.2, 1.75, -0.9, '#ffc27a')
        // 玻璃罩里的蛋糕
        k.tube(w / 2 + 0.6, 1.05, -1.45, 0.16, 0.03, '#efe6d2', { n: 16 })
        k.tube(w / 2 + 0.6, 1.08, -1.45, 0.13, 0.11, '#f6e7cf', { n: 16 })
        k.tube(w / 2 + 0.6, 1.19, -1.45, 0.135, 0.025, '#f49ab0', { n: 16 })
        for (let i = 0; i < 5; i++) k.ball(w / 2 + 0.6 + Math.cos(i * 1.257) * 0.09, 1.235, -1.45 + Math.sin(i * 1.257) * 0.09, 0.025, '#d8303a', { n: 6 })
        // 靠窗的座位
        k.tube(w - 1.3, 0.04, -0.55, 0.04, 0.62, '#2b2320', { n: 6 })
        k.tube(w - 1.3, 0.66, -0.55, 0.32, 0.04, '#7a4a2c', { n: 16 })
        k.tube(w - 1.36, 0.7, -0.5, 0.045, 0.07, '#f5efe2', { n: 8 })
        this.person(w - 0.8, -0.75, { body: '#c9785a', hair: '#4a2b20', sit: true, tall: 0.9 })
      },
    })
    // 窗台和窗格
    k.box((1.55 + w - 0.45) / 2, 0, -0.05, w - 2, 0.55, 0.14, '#5f3326', { mat: 'brick' })
    for (let x = 1.55; x <= w - 0.44; x += (w - 2) / 4) k.box(x, 0.55, -0.04, 0.05, 1.6, 0.06, '#2b1b14')
    k.box((1.55 + w - 0.45) / 2, 1.55, -0.04, w - 2, 0.05, 0.06, '#2b1b14')
    // 彩色玻璃
    const glass = ['#e0773a', '#3c8f7c', '#e8b84a', '#a53a3a', '#4a78a8']
    for (let i = 0; i < 12; i++) k.box(1.72 + i * ((w - 2.3) / 11.4), 1.64, -0.045, (w - 2.3) / 12.5, 0.44, 0.015, glass[(i * 3) % 5], { glow: 1.1 })
    // 木门
    k.box(0.8, 0, -0.02, 0.95, 2.15, 0.1, '#4d2f20', { mat: 'wood' })
    k.box(0.8, 0.95, 0.035, 0.55, 0.9, 0.02, '#ffbd72', { glow: 1 })
    k.box(0.8, 0.95, 0.05, 0.03, 0.9, 0.02, '#3a2116')
    k.box(0.8, 1.38, 0.05, 0.55, 0.03, 0.02, '#3a2116')
    k.ball(1.15, 1.0, 0.09, 0.035, '#d8b25a', { n: 8 })
    k.box(w / 2, 2.35, 0.34, w + 0.05, 0.1, 0.72, '#3f2a20')
    s.flat(w / 2 + 0.3, 3.05, 0.1, w - 1.1, 0.75, { text: '喫茶 よなが', font: 'serif', neon: '#ff8a4a', bg: '#2a1712', size: 0.7 }, { glow: 1.5 })
    k.lamp(w / 2 + 0.3, 3.05, 0.8, '#ff9a5a', 2.6, 4.8)
    k.box(w / 2 + 0.3, 2.62, 0.02, w - 1.0, 0.86, 0.12, '#241510')
    k.box(w / 2, G, -2.5, w, 2.9, 5, '#7c4432', { mat: 'brick' })
    for (const x of [1.25, w - 1.25]) this.windowBox(x, 4.3, 0.95, 1.1, x < 2 ? '#ffb871' : null, { frame: '#e0d2b6' })
    this.plant(0.18, 0.35, 1.2)
    this.plant(1.45, 0.35, 0.95, '#6d6a5c')
    this.flatRoof(w, G + 2.9, '#5d3427')
    k.at(w - 0.15, 0, 0.6, -0.95, () => {
      k.box(0, 0.05, 0, 0.5, 1.15, 0.22, '#2b1b14')
      s.flat(0, 0.68, 0.115, 0.44, 0.98, { text: 'コーヒー', vertical: true, font: 'serif', bg: '#fbe3b4', ink: '#4a2615', size: 0.62, light: true }, { glow: 1.25, px: 260 })
      k.lamp(0, 0.7, 0.5, '#ffd596', 1.3, 3)
    })
    this.tap('v-kissaten', w / 2 + 0.3, 3.05, 0.1, w - 1.1, 0.8)
    this.tap('v-doa', 0.8, 1.1, 0.02, 0.95, 2.1, 0.2, 'door')
    this.tap('v-mado', 1.25, 4.85, 0.05, 1.1, 1.2, 0.2)
    this.tap('v-keeki', w / 2 + 0.6, 1.2, -1.45, 0.7, 0.42, 0.5)
    this.solid(w - 0.15, 0.6, 0.35)
    this.tap('v-koohii', w - 0.1, 0.68, 0.6, 0.5, 1.1)
  }

  private izakaya(w: number) {
    const k = this.kit
    const s = this.signs
    const G = 2.9
    this.front(w, {
      wall: '#3a271d', mat: 'wood', x0: 0.4, x1: w - 0.4, top: 2.25, G, deep: 2.2, floor: '#4d3a2b', back: '#a06f42', lamp: '#ff9d4a', power: 2.3,
      inside: () => {
        k.box(w / 2, 0, -1.2, w - 1.4, 0.95, 0.45, '#5b3821', { mat: 'wood' })
        k.box(w / 2, 0.95, -1.15, w - 1.3, 0.06, 0.6, '#9a6a3c')
        for (let x = 1.1; x < w - 0.9; x += 0.8) this.stool(x, -0.5, '#3d5646')
        this.person(w / 2 - 0.6, -1.8, { body: '#27476b', cap: '#e7e0d0', tall: 1.05 })
        this.person(1.95, -0.5, { body: '#6a6f7a', back: true, sit: true })
        this.person(2.75, -0.5, { body: '#a4503c', back: true, sit: true, hair: '#4b3326' })
        k.box(w / 2, 1.0, -2.05, w - 1.3, 0.05, 0.25, '#4a2f1e')
        for (let x = 0.95; x < w - 0.9; x += 0.21) {
          k.tube(x, 1.05, -2.05, 0.06, 0.2, ['#2f5a45', '#7a4a22', '#dcd3bd', '#33506d'][Math.floor(this.rnd() * 4)], { n: 8 })
          k.tube(x, 1.25, -2.05, 0.022, 0.07, '#c9b98e', { n: 6 })
        }
        for (let i = 0; i < 4; i++) k.tube(1.6 + i * 0.95, 1.01, -1.05, 0.05, 0.14, '#f3b63c', { glow: 0.9, n: 8 })
        this.strips(1.0, 1.6, -2.15, ['ビール', 'おさけ', 'やきとり', 'おにぎり', 'さかな', 'とうふ', 'みず'], { gap: 0.66, h: 0.48, glow: 0.75 })
      },
    })
    for (let x = 0.4; x <= w - 0.3; x += 0.13) if (x < 1.5 || x > w - 1.4) k.box(x, 0, -0.03, 0.045, 2.25, 0.05, '#2a1b14')
    this.eave(w, 2.95, '#2f3740', 1)
    s.noren(w / 2, 2.03, 0.06, w - 3.0, 0.52, { text: 'いざかや', bg: '#1f3a5c', ink: '#f2ead6', font: 'brush', size: 0.72 }, { sway: 1, glow: 0.6, px: 230 })
    for (let i = 0; i < 7; i++) {
      const x = 0.45 + (i * (w - 0.9)) / 6
      s.lantern(x, 2.35, 0.95, 0.19, 0.46, { text: ['酒', '魚', '酒', '鳥', '酒', '魚', '酒'][i], bg: '#dc3a22', ink: '#200e08', font: 'brush', size: 0.85, light: true }, 1.25)
      if (i % 2 === 0) k.lamp(x, 2.3, 1.15, '#ff6230', 2.1, 4.2, 0.7)
    }
    k.box(w / 2, 3.3, 0.2, w - 0.8, 0.95, 0.14, '#5b3a24', { mat: 'wood' })
    s.flat(w / 2, 3.78, 0.28, w - 1, 0.82, { text: '居酒屋 ほしあかり', font: 'brush', bg: '#6b452a', ink: '#ffe9bd', size: 0.72 }, { glow: 0.95 })
    for (const x of [1.2, w / 2, w - 1.2]) {
      k.tube(x, 4.35, 0.5, 0.11, 0.1, '#1d1714', { r2: 0.05, n: 10 })
      k.lamp(x, 4.25, 0.65, '#ffc880', 1.5, 2.8)
    }
    k.box(w / 2, G, -2.5, w, 2.6, 4.9, '#4a3427', { mat: 'wood' })
    this.windowBox(1.4, 4.65, 1.5, 0.8, '#ffae62', { lattice: 6, z: -0.05, frame: '#2a1c15' })
    this.windowBox(w - 1.5, 4.65, 1.5, 0.8, '#ffae62', { lattice: 6, z: -0.05, frame: '#2a1c15' })
    this.tileRoof(w, G + 2.6, 5, '#343c46')
    // 啤酒箱当凳子
    this.crate(0.55, 0, 0.75, '#c9a21e', 0.1)
    this.crate(0.55, 0.3, 0.75, '#c9a21e', -0.08)
    this.crate(1.15, 0, 0.7, '#a33a2c', 0.2)
    this.board(w - 0.5, 0.95, -0.95, [['ビール', '480円'], ['やきとり', '150円'], ['とうふ', '300円']], 'こんばんは')
    this.tap('v-izakaya', w / 2, 3.78, 0.3, w - 1, 0.9)
    ;['v-biiru', 'v-osake', '', 'v-onigiri', 'v-sakana', 'v-toufu', 'v-mizu'].forEach((word, i) => word && this.tap(word, 1.0 + i * 0.66, 1.6, -2.15, 0.5, 0.5, 0.2))
    this.tap('v-okawari', 1.95, 1.0, -0.5, 0.6, 1.1, 0.5)
    this.tap('v-gochisousama', 2.75, 1.0, -0.5, 0.6, 1.1, 0.5)
    this.tap('v-biiru', 0.85, 0.35, 0.75, 1.1, 0.75, 0.5)
    this.tap('v-konbanwa', w - 0.5, 0.55, 0.95, 0.7, 1, 0.5)
    this.solid(w - 0.5, 0.95, 0.4)
    this.solid(0.85, 0.72, 0.55)
    this.tap('v-osake', w / 2, 2.35, 0.95, w - 1.4, 0.5)
  }

  private karaoke(w: number) {
    const k = this.kit
    const s = this.signs
    const G = 2.9
    this.front(w, {
      wall: '#3d4150', mat: 'tile', x0: 0.5, x1: w - 1.9, top: 2.2, G, deep: 1.8, floor: '#3a2e44', back: '#6b3f78', lamp: '#ff8ad0', power: 1.9,
      inside: () => {
        k.box(w / 2 - 0.9, 0, -1.3, 1.5, 1.0, 0.4, '#8a4a8a')
        k.box(w / 2 - 0.9, 0.3, -1.08, 1.4, 0.06, 0.02, '#8ef0ff', { glow: 2 })
        this.person(w / 2 - 0.9, -1.55, { body: '#e7d9ef', hair: '#6a3c2c' })
      },
    })
    k.box(w - 1.0, 0, 0.0, 1.0, 2.2, 0.08, '#2a2f38')
    k.box(w - 1.0, 0.2, 0.05, 0.7, 1.8, 0.02, '#4b5a70', { glow: 0.6 })
    k.box(w / 2, G, -2.5, w, 5.6, 5, '#5b6070', { mat: 'tile' })
    for (const y of [3.9, 6.5]) for (const x of [1.0, 2.35]) this.windowBox(x, y, 1.0, 1.0, y < 5 ? '#f79ad0' : x < 2 ? '#8fd8ff' : null)
    this.flatRoof(w, G + 5.6, '#4a4f5e')
    s.flat(1.9, 3.1, 0.14, 2.9, 0.72, { text: 'カラオケ', font: 'fat', neon: '#ff5fb4', bg: '#1d1524', size: 0.74 }, { glow: 1.7 })
    k.box(1.9, 2.7, 0.05, 3.0, 0.8, 0.14, '#17111c')
    k.lamp(1.9, 3.1, 0.9, '#ff5fb4', 3.4, 5.5, 1.4)
    // 竖着挑出来的招牌，走在街上正面能看见
    const stack: [string, string, string, Face['font']][] = [
      ['カラオケ', '#e8407f', '#fff', 'fat'],
      ['ゲーム', '#1f6fd0', '#fff', 'fat'],
    ]
    k.box(w - 0.35, 3.05, 0.62, 0.22, 4.2, 0.95, '#23252e')
    stack.forEach(([t, bg, ink, f], i) => {
      const y = 6.2 - i * 2.05
      for (const r of [1, -1]) s.flat(w - 0.35 + r * 0.115, y, 0.62, 0.84, i ? 1.75 : 1.95, { text: t, vertical: true, font: f, bg, ink, size: 0.74, light: true }, { glow: 1.45, ry: (r * Math.PI) / 2, px: 150 })
      k.lamp(w - 0.35 - 0.6, y, 0.7, bg, 2.6, 4.5)
      k.lamp(w - 0.35 + 0.6, y, 0.7, bg, 2.6, 4.5)
    })
    this.tap('v-karaoke', 1.9, 3.1, 0.15, 2.9, 0.8)
    this.tap('v-karaoke', w - 0.35, 6.2, 0.62, 0.3, 1.95, 0.9)
    this.tap('v-uta', w / 2 - 0.9, 1.1, -1.4, 1.4, 1.3, 0.6)
    s.flat(w - 1.0, 2.38, 0.06, 0.95, 0.26, { text: '入口', font: 'round', bg: '#2a8f6a', ink: '#fff', size: 0.78, light: true }, { glow: 1, px: 260 })
    this.tap('v-iriguchi', w - 1.0, 1.5, 0.06, 1, 2, 0.2, 'door')
    this.tap('v-geemu', w - 0.35, 4.15, 0.62, 0.3, 1.8, 0.9)
  }

  // ---------- 右边 ----------

  private konbini(w: number) {
    const k = this.kit
    const s = this.signs
    const G = 3.05
    this.front(w, {
      wall: '#c9cfd2', mat: 'tile', x0: 0.25, x1: w - 0.25, top: 2.4, G, deep: 2.6, floor: '#d4dad8', back: '#dfe8e6', lamp: '#eafcff', power: 1.5,
      inside: () => {
        const goods = ['#e0533c', '#f2b83a', '#4fa56a', '#3c83c9', '#f3efe4', '#e78ab0', '#7a5bb0', '#f08a3c']
        for (const y of [0.35, 0.75, 1.15, 1.55]) {
          k.box(w / 2, y, -2.4, w - 0.9, 0.03, 0.4, '#9fb0b3')
          for (let x = 0.55; x < w - 0.6; x += 0.17) k.box(x, y + 0.03, -2.35, 0.13, 0.15 + this.rnd() * 0.12, 0.12, goods[Math.floor(x * 1.7 + y * 5) % 8], { seg: 9 })
        }
        for (const x of [1.9, 3.9]) {
          k.box(x, 0, -1.3, 1.5, 1.05, 0.45, '#e4e9e7')
          for (let i = 0; i < 9; i++) for (const y of [0.4, 0.75, 1.06]) k.box(x - 0.64 + i * 0.16, y, -1.05, 0.12, 0.17, 0.1, goods[(i + Math.round(y * 10)) % 8], { seg: 9 })
        }
        k.box(w - 1.0, 0, -1.5, 0.9, 1.0, 0.5, '#f1f4f2')
        this.person(w - 1.0, -1.95, { body: '#3f8fa8', hair: '#33241f' })
        for (let i = 0; i < 3; i++) k.box(w / 2, 2.36, -0.5 - i * 0.75, w - 1.2, 0.03, 0.12, '#f4ffff', { glow: 1.6 })
      },
    })
    for (let x = 0.25; x <= w - 0.2; x += (w - 0.5) / 5) k.box(x, 0, -0.02, 0.05, 2.4, 0.06, '#8c979b')
    k.box(w / 2, 0, -0.02, w - 0.5, 0.25, 0.08, '#aeb8ba')
    k.box(w / 2, 2.45, 0.32, w + 0.04, 0.78, 0.6, '#dfe6e6')
    s.flat(w / 2, 2.85, 0.63, w, 0.7, {
      bg: '#f7fbf8',
      draw: (g, a, b) => {
        g.fillStyle = '#1b8a8f'
        g.fillRect(0, 0, a, b * 0.2)
        g.fillStyle = '#f2a33a'
        g.fillRect(0, b * 0.82, a, b * 0.18)
      },
      text: 'コンビニ よるまど', font: 'fat', ink: '#146d77', size: 0.46, light: true,
    }, { glow: 0.92 })
    for (const x of [1.4, w / 2, w - 1.4]) k.lamp(x, 2.3, 1.3, '#dff8ff', 1.9, 5.5)
    k.box(w / 2, G + 0.2, -2.5, w, 2.1, 5, '#8d979c', { mat: 'tile' })
    this.windowBox(1.5, 4.0, 1.4, 0.85, null)
    this.windowBox(w / 2 + 0.3, 4.0, 1.4, 0.85, '#cfeaff')
    this.aircon(w - 1.1, 3.9)
    this.flatRoof(w, G + 2.3, '#7d868a')
    // 玻璃上的贴纸、门口的旗子
    s.flat(1.05, 1.95, 0.03, 0.95, 0.5, { text: 'おにぎり', font: 'hand', bg: '#fff3d0', ink: '#c9402a', size: 0.5, sub: 'できたて' }, { glow: 1, px: 260 })
    s.flat(w - 1.35, 1.95, 0.03, 0.95, 0.5, { text: 'アイス', font: 'fat', bg: '#bfe7f7', ink: '#1f5f8c', size: 0.52, sub: 'つめたい' }, { glow: 1, px: 260 })
    k.tube(0.2, 0, 1.0, 0.018, 2.0, '#d8d8d0', { n: 5 })
    s.flat(0.44, 1.35, 1.0, 0.44, 1.25, { text: 'べんとう', vertical: true, font: 'fat', bg: '#d8402c', ink: '#fff6e0', size: 0.66 }, { glow: 0.55, sway: 0.5 })
    ;['#4b8f78', '#4a79a8'].forEach((c, i) => {
      const x = w - 0.45 - i * 0.5
      k.box(x, 0, 0.4, 0.46, 0.92, 0.38, '#d5d9d6')
      k.box(x, 0.58, 0.595, 0.36, 0.2, 0.02, c)
      k.box(x, 0.63, 0.61, 0.24, 0.09, 0.01, '#14181a')
      k.box(x, 0.92, 0.4, 0.48, 0.05, 0.4, c)
    })
    s.flat(w - 0.7, 0.36, 0.6, 0.6, 0.2, { text: 'ごみ', font: 'round', bg: '#eef1ee', ink: '#2c4a44', size: 0.84 }, { glow: 0.6, px: 300 })
    // 伞架，插着几把伞
    k.box(1.7, 0, 0.45, 0.62, 0.05, 0.3, '#4c5358')
    for (const a of [-0.3, 0.3]) for (const b of [-0.13, 0.13]) k.tube(1.7 + a, 0, 0.45 + b, 0.014, 0.5, '#8b959a', { n: 5 })
    for (const b of [-0.13, 0.13]) k.box(1.7, 0.48, 0.45 + b, 0.62, 0.025, 0.02, '#8b959a')
    ;['#c8423a', '#e8ecec', '#3f6fa8', '#e8ecec'].forEach((c, i) => {
      const x = 1.48 + i * 0.15
      k.tube(x, 0.08, 0.45, 0.018, 0.62, c, { r2: 0.045, n: 8 })
      k.tube(x, 0.7, 0.45, 0.01, 0.16, '#5a4434', { n: 5 })
      k.add(new THREE.TorusGeometry(0.035, 0.01, 5, 10, Math.PI), x + 0.035, 0.86, 0.45, '#5a4434')
    })
    this.tap('v-kasa', 1.7, 0.5, 0.45, 0.75, 1, 0.5)
    this.tap('v-gomi', w - 0.7, 0.5, 0.45, 1, 1, 0.5)
    this.tap('v-okashi', 2.9, 0.7, -1.1, 3.4, 1, 0.4)
    this.tap('v-okane', w - 1.0, 1.2, -1.8, 0.9, 1.1, 0.6)
    this.tap('v-konbini', w / 2, 2.85, 0.6, w, 0.8)
    this.tap('v-onigiri', 1.05, 1.95, 0.05, 1, 0.6)
    this.tap('v-aisu', w - 1.35, 1.95, 0.05, 1, 0.6)
    this.solid(0.35, 1.0, 0.2)
    this.tap('v-bentou', 0.44, 1.35, 1, 0.5, 1.3)
  }

  private flowers(w: number) {
    const k = this.kit
    const s = this.signs
    const G = 2.85
    this.front(w, {
      wall: '#54685f', mat: 'wood', x0: 0.3, x1: w - 0.3, top: 2.2, G, deep: 1.9, floor: '#5d6a62', back: '#a9b59a', lamp: '#ffe6bd', power: 2.2,
      inside: () => {
        const pinks = ['#e8688a', '#f4d35e', '#f3eee6', '#d14a3a', '#b084cc', '#f2a25c']
        for (const [row, z] of [[0, -0.35], [1, -0.85], [2, -1.35]] as const)
          for (let x = 0.65; x < w - 0.6; x += 0.42) {
            const h = 0.16 + row * 0.26
            k.box(x, 0, z, 0.4, h, 0.44, '#6b5138', { mat: 'wood' })
            k.tube(x, h, z, 0.11, 0.26, '#8fa3a6', { r2: 0.14, n: 8 })
            const c = pinks[Math.floor(this.rnd() * 6)]
            for (let i = 0; i < 7; i++) k.ball(x + Math.cos(i * 2.4) * 0.1, h + 0.36 + (i % 3) * 0.06, z + Math.sin(i * 2.4) * 0.1, 0.065, i % 4 === 3 ? '#4f7f4a' : c, { n: 6 })
          }
        this.person(w - 1.0, -1.65, { body: '#d9a06a', hair: '#5b3424', tall: 1 })
        this.pendant(w / 2, 1.8, -0.8, '#ffe3b0')
      },
    })
    k.box(w / 2, 2.35, 0.45, w - 0.1, 0.05, 1.0, '#e9e2cf', { rx: 0.25, seg: 0.4 })
    s.flat(w / 2, 3.2, 0.1, w - 0.7, 0.68, { text: '花 あさつゆ', font: 'round', bg: '#eef0dc', ink: '#2f5d4a', size: 0.68, light: true }, { glow: 1.15 })
    k.box(w / 2, 2.82, 0.0, w - 0.6, 0.78, 0.14, '#33493f')
    k.lamp(w / 2, 3.1, 0.9, '#fff2cc', 2, 4.2)
    k.box(w / 2, G, -2.5, w, 2.45, 5, '#b9b295', { mat: 'plaster' })
    this.windowBox(w / 2, 4.15, 1.7, 0.95, '#ffcf92', { curtain: '#e8e2cf' })
    for (let i = 0; i < 5; i++) k.ball(w / 2 - 0.8 + i * 0.4, 4.12, 0.2, 0.13, i % 2 ? '#3f6b3c' : '#c9667c', { mat: 'leaf', n: 7 })
    this.tileRoof(w, G + 2.45, 5, '#4d4540')
    this.plant(0.3, 0.7, 1.1)
    this.plant(w - 0.45, 0.75, 1.3, '#5b6a74')
    this.tap('v-hana-2', w / 2, 3.2, 0.1, w - 0.8, 0.8)
    this.tap('v-kirei', w / 2, 0.85, -0.8, w - 1, 0.9, 0.8)
    this.tap('v-happa', w - 0.45, 0.55, 0.75, 0.7, 1.1, 0.6)
    this.solid(0.3, 0.7, 0.35)
    this.solid(w - 0.45, 0.75, 0.4)
  }

  private vending(x: number, z: number, body: string, drinks: string[], title: string, temp: string, words: string[]) {
    const k = this.kit
    const s = this.signs
    k.at(x, 0, z, 0, () => {
      k.box(0, 0.06, -0.35, 1.02, 1.85, 0.68, body)
      k.box(0, 0.06, 0.0, 1.0, 0.68, 0.04, '#d8d4cb')
      k.box(0, 0.16, 0.025, 0.62, 0.2, 0.02, '#26292c')
      k.box(0, 0.84, 0.015, 0.94, 0.94, 0.03, '#eef8ff', { glow: 0.8 })
      const rows = 3
      for (let r = 0; r < rows; r++) {
        k.box(0, 0.86 + r * 0.31, 0.06, 0.92, 0.02, 0.07, '#9aa4a8')
        for (let i = 0; i < 7; i++) {
          const c = drinks[words.length > 1 ? Math.min(2, Math.floor(i / 2.34)) * 2 + (r % 2) : (i + r * 3) % drinks.length]
          k.tube(-0.39 + i * 0.13, 0.885 + r * 0.31, 0.065, 0.042, r === 0 ? 0.16 : 0.2, c, { glow: 0.8, n: 10 })
          k.box(-0.39 + i * 0.13, 0.845 + r * 0.31, 0.1, 0.07, 0.018, 0.01, (i + r) % 3 ? '#4aa0e0' : '#e8543c', { glow: 1.6 })
        }
      }
      s.flat(0, 1.845, 0.04, 0.94, 0.13, { text: title, font: 'round', bg: words.length > 1 ? '#2f7fc4' : '#d8452f', ink: '#fff', size: 0.78 }, { glow: 1, px: 300 })
      if (words.length > 1)
        ['みず', 'おちゃ', 'ジュース'].forEach((t, i) => s.flat(-0.31 + i * 0.31, 0.8, 0.045, 0.29, 0.075, { text: t, font: 'round', bg: '#f4f7f8', ink: '#22343c', size: 0.85 }, { glow: 0.9, px: 420 }))
      else s.flat(0, 0.8, 0.045, 0.6, 0.075, { text: 'コーヒー', font: 'round', bg: '#f4f7f8', ink: '#22343c', size: 0.85 }, { glow: 0.9, px: 420 })
      k.lamp(0, 1.25, 0.6, '#dcf3ff', 1.7, 4.6)
      k.halo(0, 1.3, 0.2, '#cfeaff', 0.6)
      words.forEach((word, i) => this.tap(word, words.length > 1 ? -0.31 + i * 0.31 : 0, 1.3, 0.1, words.length > 1 ? 0.3 : 0.94, 0.94, 0.2, 'vend'))
      this.tap(temp, 0, 1.845, 0.05, 1, 0.15, 0.2)
      this.tap('v-okane', 0, 0.42, 0.05, 1, 0.6, 0.2)
    })
  }

  private corner(w: number) {
    const k = this.kit
    const s = this.signs
    // 两栋楼中间空出来的一角：自动贩卖机、电话亭
    k.box(w / 2, 0, -2.2, w, 3.4, 0.2, '#7c7668', { mat: 'plaster' })
    k.box(w / 2, 3.4, -2.2, w + 0.1, 0.1, 0.35, '#4e4a44')
    this.vending(0.72, -0.9, '#c8372c', ['#7fc4ea', '#d8f0fa', '#3e8a55', '#7fae4a', '#f0922b', '#e8503c'], 'つめたい', 'v-tsumetai', ['v-mizu', 'v-ocha', 'v-juusu'])
    this.vending(1.84, -0.9, '#e9e6dc', ['#5a3a28', '#c9a06a', '#3c5a3a', '#e0b23c', '#8c2f26'], 'あたたかい', 'v-atatakai', ['v-koohii'])
    // 电话亭
    k.at(3.05, 0, -0.95, 0, () => {
      for (const [a, b] of [[-0.42, 0.42], [0.42, 0.42], [-0.42, -0.42], [0.42, -0.42]]) k.box(a, 0, b, 0.06, 2.2, 0.06, '#3f7f6e')
      k.box(0, 2.2, 0, 0.96, 0.16, 0.96, '#3f7f6e')
      k.box(0, 2.16, 0, 0.7, 0.03, 0.7, '#f2fff6', { glow: 2 })
      k.box(0, 0.95, -0.32, 0.34, 0.5, 0.2, '#4fae5a')
      k.box(-0.11, 1.0, -0.2, 0.07, 0.36, 0.06, '#26302c')
      k.box(0, 0.8, -0.3, 0.7, 0.04, 0.3, '#9fb0ab')
      for (const y of [0.02, 0.75, 1.45]) for (const t of [-0.42, 0.42]) k.box(t, y, 0, 0.03, 0.04, 0.84, '#3f7f6e')
      s.flat(0, 2.28, 0.49, 0.8, 0.14, { text: 'でんわ', font: 'round', bg: '#2f6a5c', ink: '#f0fff4', size: 0.8 }, { glow: 1.1, px: 300 })
      k.lamp(0, 1.9, 0.1, '#d8ffe6', 1.3, 3.6)
      k.halo(0, 1.5, 0.2, '#c8ffe0', 0.6)
      this.tap('v-denwa', 0, 2.28, 0.49, 0.9, 0.2, 0.2, 'phone')
      this.tap('v-moshimoshi', 0, 1.15, -0.2, 0.8, 1.6, 0.6, 'phone')
    })
    k.box(2.52, 0, -0.5, 0.3, 0.66, 0.3, '#3f6a86')
    for (const a of [-0.07, 0.07]) k.tube(2.52 + a, 0.5, -0.348, 0.05, 0.01, '#14181a', { rx: Math.PI / 2, n: 12 })
  }

  private fruit(w: number) {
    const k = this.kit
    const s = this.signs
    const G = 2.9
    this.front(w, {
      wall: '#7d7f7a', mat: 'plaster', x0: 0.2, x1: w - 0.2, top: 2.3, G, deep: 2.0, floor: '#67655c', back: '#b7a888', lamp: '#ffedc0', power: 2.5,
      inside: () => {
        k.box(w / 2, 0.9, -1.75, w - 0.8, 0.05, 0.4, '#8a6a44')
        for (let x = 0.7; x < w - 0.6; x += 0.3) k.box(x, 0.95, -1.75, 0.24, 0.22, 0.24, ['#c9a86a', '#8fa85c', '#e0c48a'][Math.floor(x * 7) % 3])
        this.person(w - 1.05, -1.25, { body: '#3b6a8f', cap: '#2f8a5a', tall: 1 })
        for (const x of [1.2, 2.7, 4.2]) this.pendant(x, 1.85, -0.5, '#fff0c0')
      },
    })
    // 斜着摆的水果摊
    const fruit: [string, string, string, number][] = [
      ['りんご', 'v-ringo', '#cf3427', 0.07],
      ['みかん', 'v-mikan', '#f0922b', 0.06],
      ['ぶどう', 'v-budou', '#6b3f8c', 0.045],
      ['もも', 'v-momo', '#f4a9a0', 0.07],
      ['トマト', 'v-tomato', '#dd3a2a', 0.06],
    ]
    const cw = (w - 0.9) / fruit.length
    fruit.forEach(([name, word, color, r], i) => {
      const x = 0.45 + cw * (i + 0.5)
      k.box(x, 0, 0.3, cw - 0.04, 0.5, 0.75, '#6f5033', { mat: 'wood' })
      k.box(x, 0.5, 0.3, cw - 0.04, 0.05, 0.85, '#8a6540', { rx: 0.28 })
      for (let a = 0; a < 5; a++) for (let b = 0; b < 5; b++) {
        const zz = 0.62 - b * 0.15
        k.ball(x - cw * 0.36 + (a * cw * 0.72) / 4 + (b % 2) * 0.03, 0.56 + (0.3 - zz) * 0.29 + r * 0.6, zz, r, color, { n: 7 })
      }
      s.flat(x, 0.63, 0.76, 0.5, 0.2, { text: name, font: 'hand', bg: '#fff8e0', ink: '#b5301f', size: 0.74 }, { glow: 0.8, px: 300 })
      this.tap(word, x, 0.65, 0.4, cw - 0.05, 0.5, 0.9)
    })
    k.lamp(w / 2 - 1.3, 1.9, 0.5, '#ffedc0', 1.8, 3.4)
    k.lamp(w / 2 + 1.3, 1.9, 0.5, '#ffedc0', 1.8, 3.4)
    k.box(w / 2, 2.5, 0.55, w - 0.1, 0.05, 1.25, '#3c6f9a', { rx: 0.3, seg: 0.4 })
    s.flat(w / 2, 3.3, 0.1, w - 0.6, 0.72, { text: '八百屋 まるみ', font: 'fat', bg: '#2c6b46', ink: '#fff3cf', size: 0.66, light: true }, { glow: 1.05 })
    k.box(w / 2, 2.9, 0, w - 0.5, 0.82, 0.14, '#214f35')
    // 楼上是公寓
    k.box(w / 2, G, -2.5, w, 5.1, 5, '#a8a395', { mat: 'tile' })
    for (const y of [3.95, 6.35]) {
      k.box(w / 2, y - 0.2, 0.42, w - 0.5, 0.1, 0.9, '#8f8a7d')
      for (let x = 0.3; x < w - 0.2; x += 0.14) k.box(x, y - 0.1, 0.84, 0.025, 0.85, 0.025, '#6f747a', { seg: 9 })
      k.box(w / 2, y + 0.74, 0.84, w - 0.5, 0.05, 0.05, '#6f747a')
      this.windowBox(1.5, y, 1.3, 1.45, y < 5 ? '#ffd79c' : null, { curtain: '#a8c0a0' })
      this.windowBox(w - 1.5, y, 1.3, 1.45, y < 5 ? null : '#bfe0ff', { curtain: '#7f9fc0' })
      this.aircon(w / 2, y - 0.08, 0.3)
    }
    // 晾着的衣服
    k.wire(new THREE.Vector3(0.5, 5.55, 0.75), new THREE.Vector3(w - 0.5, 5.55, 0.75), 0.012, '#c9c4b8')
    ;['#e9e4d8', '#8fb0c8', '#d98a7a', '#e9e4d8', '#6a7a5c'].forEach((c, i) => k.box(0.95 + i * 0.5, 5.0 + (i % 2) * 0.1, 0.75, 0.36, 0.52 - (i % 2) * 0.1, 0.02, c))
    this.flatRoof(w, G + 5.1, '#8b8679')
    k.tube(w - 1.2, G + 5.2, -2.6, 0.75, 1.3, '#a9b4b8', { n: 16 })
    this.tap('v-yaoya', w / 2, 3.3, 0.1, w - 0.6, 0.8)
    this.tap('v-fuku', w / 2 - 0.9, 5.3, 0.75, 2.6, 0.7, 0.3)
    this.tap('v-apaato', w / 2, 6.9, 0.3, w - 0.8, 1.8, 1)
  }

  private soba(w: number) {
    const k = this.kit
    const s = this.signs
    const G = 2.85
    this.front(w, {
      wall: '#cfc0a0', mat: 'plaster', x0: 1.0, x1: w - 1.9, top: 2.15, G, deep: 1.7, floor: '#5a4a3a', back: '#c8a878', lamp: '#ffd08a', power: 2,
      inside: () => {
        k.box((w - 0.9) / 2, 0, -1.3, w - 3.4, 0.9, 0.4, '#6a4328', { mat: 'wood' })
        this.person((w - 0.9) / 2, -1.5, { body: '#4a5a78', cap: '#f0eadc' })
        this.pendant((w - 0.9) / 2, 1.75, -0.7, '#ffd79a')
      },
    })
    // 格子窗
    k.box(w - 1.0, 0.9, 0.0, 1.35, 1.1, 0.04, '#ffd596', { glow: 0.9 })
    for (let i = 0; i <= 9; i++) k.box(w - 1.67 + i * 0.148, 0.9, 0.05, 0.035, 1.1, 0.05, WOOD)
    k.box(w - 1.0, 0.84, 0.05, 1.5, 0.07, 0.14, WOOD)
    k.box(w - 1.0, 2.0, 0.05, 1.5, 0.07, 0.14, WOOD)
    k.box(w / 2, 0, 0.02, w, 0.42, 0.06, '#5a5d5f', { mat: 'stone' })
    this.eave(w, 2.85, '#434b55', 0.9)
    s.noren((w - 0.9) / 2, 1.85, 0.05, w - 3.1, 0.66, { text: 'そば', bg: '#e9dfc6', ink: '#24324a', font: 'brush', size: 0.9 }, { sway: 1, glow: 0.7, px: 230 })
    k.box(w / 2, 3.18, 0.14, 3.1, 0.82, 0.14, '#4a3020', { mat: 'wood' })
    s.flat(w / 2, 3.59, 0.22, 2.9, 0.68, { text: 'そば処 つゆくさ', font: 'brush', bg: '#d9c08a', ink: '#2b1c12', size: 0.72 }, { glow: 0.9 })
    k.lamp(w / 2, 3.9, 0.8, '#ffd9a0', 2, 3.8)
    s.lantern(0.5, 1.95, 0.55, 0.24, 0.72, { text: 'うどん', vertical: true, bg: '#f5e8c8', ink: '#2a1c14', font: 'brush', size: 0.62, light: true }, 1.05)
    k.lamp(0.5, 1.95, 0.9, '#ffdb9a', 2, 4, 0.8)
    k.box(w / 2, G, -2.5, w, 2.1, 4.9, '#b8a888', { mat: 'plaster' })
    for (let x = 0.05; x <= w; x += (w - 0.1) / 4) k.box(x, G, 0, 0.11, 2.1, 0.08, '#4a3324')
    this.windowBox(w / 2, 4.35, 2.1, 0.62, null, { lattice: 8, frame: '#4a3324', z: -0.05 })
    this.tileRoof(w, G + 2.1, 5, '#47505a')
    this.plant(w - 0.35, 0.6, 1.5, '#4f6470')
    k.box(w - 1.3, 0, 0.5, 1.1, 0.4, 0.34, '#6d4a2f', { mat: 'wood' })
    this.tap('v-soba', w / 2, 3.59, 0.2, 2.9, 0.8)
    this.tap('v-soba', (w - 0.9) / 2, 1.85, 0.05, w - 3.1, 0.7, 0.2)
    this.solid(w - 0.35, 0.6, 0.35)
    this.tap('v-udon', 0.5, 1.95, 0.6, 0.6, 0.8)
  }

  private arcade(w: number) {
    const k = this.kit
    const s = this.signs
    const G = 2.95
    this.front(w, {
      wall: '#2f3f58', mat: 'metal', x0: 0.25, x1: w - 0.25, top: 2.35, G, deep: 2.2, floor: '#27304a', back: '#3a4a86', lamp: '#8ab8ff', power: 2.2,
      inside: () => {
        ;['#f2b83a', '#e8508a', '#4fc0d8'].forEach((c, i) => {
          const x = 0.95 + i * ((w - 1.9) / 2)
          k.box(x, 0, -0.9, 0.85, 0.75, 0.75, c)
          k.box(x, 1.75, -0.9, 0.87, 0.28, 0.77, c)
          k.box(x, 0.75, -1.25, 0.8, 1.0, 0.04, '#f6f0ff', { glow: 0.9 })
          for (const a of [-0.4, 0.4]) k.box(x + a, 0.75, -0.55, 0.04, 1.0, 0.04, c)
          for (let j = 0; j < 9; j++) k.ball(x - 0.27 + (j % 4) * 0.18, 0.84 + Math.floor(j / 4) * 0.1, -0.9 + (j % 3) * 0.12, 0.09, ['#f7d7e2', '#f4e08a', '#a8dcc8', '#f0f0f0'][j % 4], { n: 7 })
          k.box(x, 1.9, -0.5, 0.6, 0.06, 0.02, '#fff', { glow: 1.8 })
        })
      },
    })
    k.box(w / 2, 2.5, 0.1, w - 0.3, 0.95, 0.2, '#121a2c')
    s.flat(w / 2, 2.98, 0.21, w - 0.5, 0.82, { text: 'ゲーム ほうき星', font: 'dot', neon: '#4fd8ff', bg: '#101a30', size: 0.66 }, { glow: 1.6 })
    k.lamp(w / 2 - 1, 2.9, 1, '#4fc8ff', 3.2, 5.5, 1.3)
    k.lamp(w / 2 + 1, 2.9, 1, '#4fc8ff', 3.2, 5.5)
    k.box(w / 2, G, -2.5, w, 3.3, 5, '#46536a', { mat: 'metal' })
    this.windowBox(1.3, 4.3, 1.1, 1.0, '#8fb6ff')
    this.windowBox(w - 1.3, 4.3, 1.1, 1.0, null)
    this.flatRoof(w, G + 3.3, '#3c475b')
    k.box(0.3, 3.7, 0.55, 0.18, 2.3, 0.8, '#1a2233')
    for (const r of [1, -1]) s.flat(0.3 + r * 0.1, 4.85, 0.55, 0.72, 2.15, { text: 'くすり', vertical: true, font: 'round', bg: '#2e9e5e', ink: '#fff', size: 0.72, light: true }, { glow: 1.35, ry: (r * Math.PI) / 2, px: 150 })
    k.lamp(-0.4, 4.8, 0.7, '#4fe08c', 2.6, 4.5)
    this.tap('v-geemu', w / 2, 2.98, 0.2, w - 0.5, 0.9)
    this.tap('v-omocha', w / 2, 1.2, -0.8, w - 0.8, 1.5, 0.9)
    this.tap('v-kusuri', 0.3, 4.85, 0.55, 0.3, 2.2, 0.8)
  }

  private bath(w: number) {
    const k = this.kit
    const s = this.signs
    const G = 3.1
    k.box(w / 2, 0, -2.5, w, G, 5, '#d5cbb2', { mat: 'plaster' })
    k.box(w / 2, 0, 0.03, w, 0.7, 0.06, '#47606a', { mat: 'tile' })
    // 门口的雨棚，唐破风
    for (let i = -8; i <= 8; i++) {
      const t = i / 8
      const y = 2.95 + Math.cos(t * Math.PI) * 0.3 + 0.18
      k.box(w / 2 + t * 1.7, y, 0.65, 0.24, 0.13, 1.35, '#3f4954', { mat: 'roof', rz: -Math.sin(t * Math.PI) * -0.5 })
    }
    for (const x of [w / 2 - 1.45, w / 2 + 1.45]) k.box(x, 0, 1.1, 0.14, 2.85, 0.14, '#5a3b27', { mat: 'wood' })
    k.box(w / 2, 2.75, 1.12, 3.1, 0.16, 0.12, '#5a3b27', { mat: 'wood' })
    k.box(w / 2, 0.02, 0.1, 2.3, 2.3, 0.04, '#ffcf8c', { glow: 0.72 })
    k.box(w / 2, 0.02, 0.14, 0.07, 2.3, 0.05, '#4a3020')
    for (const a of [-0.58, 0.58]) for (let y = 0.3; y < 2.3; y += 0.4) k.box(w / 2 + a, y, 0.14, 1.1, 0.03, 0.03, '#4a3020')
    s.noren(w / 2, 1.95, 0.22, 2.3, 0.8, { text: ' ゆ ', bg: '#1f4f8a', ink: '#fff', font: 'brush', size: 1.0 }, { sway: 1, glow: 0.8, px: 230 })
    k.lamp(w / 2, 1.9, 0.9, '#ffc880', 3.4, 6)
    k.lamp(w / 2, 2.6, 1.5, '#ffc880', 2, 4)
    s.flat(w / 2, 4.15, 0.1, 3.4, 0.7, { text: 'ゆめの湯', font: 'brush', bg: '#efe2bd', ink: '#1f3f6a', size: 0.78, light: true }, { glow: 1.15 })
    k.box(w / 2, 3.75, 0.0, 3.6, 0.8, 0.14, '#4a3020')
    k.box(w / 2, G, -2.5, w, 1.6, 4.9, '#cabf9f', { mat: 'plaster' })
    this.tileRoof(w, G + 1.6, 5, '#3d4752', 0.55, 0.7)
    k.tube(w - 1.4, 3, -3.6, 0.42, 7.5, '#b9b3a6', { r2: 0.32, n: 14 })
    s.put(new THREE.CylinderGeometry(0.385, 0.4, 2.4, 20, 1, true, -Math.PI / 2, Math.PI), 1.2, 2.4, w - 1.4, 8.2, -3.6, { text: 'ゆめの湯', vertical: true, font: 'fat', bg: '#b9b3a6', ink: '#2a2f38', size: 0.5 }, { glow: 0 })
    this.steam.push(k.point(w - 1.4, 10.8, -3.6))
    this.bicycle(1.1, 0.6, 0.12, '#b5503a')
    this.tap('v-ofuro', w / 2, 1.95, 0.25, 2.3, 0.9)
    this.tap('v-ofuro', w / 2, 4.15, 0.1, 3.4, 0.8)
    this.solid(w / 2 - 1.45, 1.1, 0.3)
    this.solid(w / 2 + 1.45, 1.1, 0.3)
    this.solid(1.1, 0.6, 0.6)
    this.tap('v-jitensha', 1.1, 0.5, 0.6, 1.4, 1)
  }

  // ---------- 两头 ----------

  private station() {
    const k = this.kit
    const s = this.signs
    this.shop = 'station'
    k.at(0, 0, 4.2, Math.PI, () => {
      k.box(-3.4, 0, -1, 3.2, 4, 2, '#8f9496', { mat: 'tile' })
      k.box(3.4, 0, -1, 3.2, 4, 2, '#8f9496', { mat: 'tile' })
      k.box(0, 2.9, -1, 3.8, 1.1, 2, '#8f9496', { mat: 'tile' })
      k.box(0, 0, -1.6, 3.7, 2.9, 0.1, '#cfe2e8', { glow: 0.55 })
      s.flat(0, 3.45, 0.05, 3.4, 0.7, { text: 'よみち駅', font: 'round', bg: '#1f4f9a', ink: '#fff', size: 0.7, light: true }, { glow: 1.3 })
      k.lamp(0, 2.4, 0.8, '#e6f6ff', 5, 7)
      k.box(0, 4, -2.5, 10.4, 2.6, 5, '#7c8287', { mat: 'tile' })
      for (let x = -4.5; x < 5; x += 1.5) this.windowBox(x, 4.7, 1, 1.1, this.rnd() > 0.45 ? '#dfeeff' : null)
      this.tap('v-eki', 0, 3.45, 0.1, 3.4, 0.8)
    })
  }

  private viaduct() {
    const k = this.kit
    this.shop = 'shrine'
    k.box(0, 4.3, -42.5, 26, 0.9, 4.6, '#77766f', { mat: 'stone' })
    k.box(0, 5.2, -40.35, 26, 0.75, 0.16, '#83827a', { mat: 'stone' })
    k.box(0, 5.2, -44.65, 26, 0.75, 0.16, '#83827a', { mat: 'stone' })
    for (const x of [-9, -3.3, 3.3, 9]) k.box(x, 0, -42.5, 1.1, 4.3, 4, '#6f6e68', { mat: 'stone' })
    for (let x = -12; x <= 12; x += 6) {
      k.box(x, 5.3, -44.3, 0.14, 3, 0.14, '#5c6266')
      k.box(x, 8.1, -43, 0.1, 0.1, 2.8, '#5c6266')
    }
    k.wire(new THREE.Vector3(-13, 7.8, -42.5), new THREE.Vector3(13, 7.8, -42.5), 0.02, '#222')
    k.lamp(0, 3.9, -42.5, '#ffb066', 5, 6.5, 0.9)
    k.box(0, 4.2, -42.5, 0.9, 0.08, 0.22, '#ffdcae', { glow: 2 })
    // 神社
    const red = '#c0392a'
    for (const x of [-1.25, 1.25]) {
      k.tube(x, 0, -46.8, 0.15, 3.5, red, { r2: 0.13, n: 12 })
      k.tube(x, 0, -46.8, 0.2, 0.3, '#26282c', { n: 12 })
    }
    k.box(0, 2.72, -46.8, 3.1, 0.17, 0.17, red)
    k.box(0, 3.4, -46.8, 3.7, 0.2, 0.26, red)
    k.box(0, 3.6, -46.8, 4.0, 0.12, 0.36, '#26282c')
    this.signs.flat(0, 3.14, -46.68, 0.5, 0.42, { text: '神社', font: 'serif', bg: '#2a2f38', ink: '#f2d48a', size: 0.5 }, { glow: 0.9, px: 260 })
    for (let i = 0; i < 5; i++) k.box(0, i * 0.2, -48.2 - i * 0.42, 3.2, 0.2, 0.5, '#83847e', { mat: 'stone' })
    k.box(0, 0.98, -52.4, 8, 0.1, 5, '#6c6f66', { mat: 'stone' })
    k.at(0, 1.05, -52.2, 0, () => {
      k.box(0, 0, 0, 2.6, 0.3, 2, '#5f5448', { mat: 'stone' })
      k.box(0, 0.3, 0, 2.2, 1.7, 1.6, '#7a4a30', { mat: 'wood' })
      k.box(0, 0.5, 0.82, 1.3, 1.25, 0.04, '#ffcf8a', { glow: 0.95 })
      for (let i = 0; i <= 8; i++) k.box(-0.65 + i * 0.1625, 0.5, 0.86, 0.03, 1.25, 0.03, '#4a2c1c')
      k.box(0, 2.35, 0.62, 3.3, 0.12, 1.55, '#3c5a50', { mat: 'roof', rx: 0.55 })
      k.box(0, 2.35, -0.62, 3.3, 0.12, 1.55, '#3c5a50', { mat: 'roof', rx: -0.55 })
      k.lamp(0, 1.1, 1.6, '#ffc070', 4, 6, 1.2)
    })
    for (const x of [-1.95, 1.95]) {
      k.box(x, 0, -45.6, 0.42, 0.28, 0.42, '#7d7e78', { mat: 'stone' })
      k.box(x, 0.28, -45.6, 0.2, 0.7, 0.2, '#7d7e78', { mat: 'stone' })
      k.box(x, 0.98, -45.6, 0.36, 0.32, 0.36, '#ffcf8a', { glow: 1.6 })
      k.box(x, 1.3, -45.6, 0.56, 0.14, 0.56, '#6d6e68')
      k.lamp(x * 0.86, 1.2, -45.2, '#ffb25c', 2.6, 5, 0.7)
    }
    for (const [x, z, h] of [[-3.6, -47.6, 1], [3.8, -48.4, 1.2], [-4.4, -51, 1.3], [4.6, -52, 1.1], [-2.9, -54.5, 1.4], [3, -55, 1.35], [0.2, -56.5, 1.5]]) {
      k.tube(x, 0, z, 0.22, 2.6 * h, '#4a382c', { n: 8 })
      for (let i = 0; i < 9; i++) k.ball(x + Math.cos(i * 2.3) * 0.95, 2.6 * h + (i % 4) * 0.75, z + Math.sin(i * 2.3) * 0.95, 1.15, i % 2 ? '#2f4f3c' : '#27452f', { mat: 'leaf', n: 9 })
    }
    this.tap('v-jinja', 0, 3.3, -46.8, 3.8, 0.8, 0.5)
    this.tap('v-kaidan', 0, 0.5, -49, 3.2, 1, 2)
    this.tap('v-yume', 0, 2.1, -51.3, 2.4, 2, 0.8, 'bell')
    this.tap('v-densha', 0, 5.1, -40.3, 12, 1.3, 0.6)
    for (const x of [-3.7, 3.9]) this.tap('v-ki', x, 3.2, -48, 2, 3.6, 2)
  }

  // ---------- 街上 ----------

  private build() {
    const k = this.kit
    this.lot(-1, 0, 6, 'ramen', (w) => this.ramen(w))
    this.lot(-1, -6.9, 5.2, 'books', (w) => this.books(w))
    this.lot(-1, -12.1, 5.2, 'cafe', (w) => this.cafe(w))
    this.lot(-1, -18.6, 6.2, 'izakaya', (w) => this.izakaya(w))
    this.lot(-1, -24.8, 4.9, 'karaoke', (w) => this.karaoke(w))
    this.lot(-1, -30.4, 6.4, 'bath', (w) => this.bath(w))
    this.lot(1, 0, 6.6, 'konbini', (w) => this.konbini(w))
    this.lot(1, -6.6, 4.6, 'flowers', (w) => this.flowers(w))
    this.lot(1, -11.2, 3.7, 'corner', (w) => this.corner(w))
    this.lot(1, -14.9, 5.6, 'fruit', (w) => this.fruit(w))
    this.lot(1, -21.1, 6, 'soba', (w) => this.soba(w))
    this.lot(1, -27.1, 5.2, 'arcade', (w) => this.arcade(w))
    // 后面两栋普通的房子，收住这条街
    for (const [side, z, w, h, c, mat] of [
      [1, -32.9, 5.6, 6.2, '#8b8474', 'plaster'],
      [-1, -37.2, 2.6, 5.2, '#6f6a5c', 'wood'],
      [1, -38.5, 1.4, 4.2, '#77756c', 'stone'],
    ] as const)
      this.lot(side, z, w, 'house', () => {
        k.box(w / 2, 0, -2.5, w, h, 5, c, { mat })
        if (w > 3) {
          this.windowBox(1.4, 1.1, 1.2, 1, '#ffcf92', { curtain: '#b98a5a', lattice: 3 })
          k.box(w - 1.3, 0, 0.02, 0.95, 2.1, 0.06, '#5a4030', { mat: 'wood' })
          k.box(w - 1.3, 2.35, 0.3, 1.5, 0.07, 0.65, '#4a4f55')
          k.ball(w - 1.3, 2.25, 0.25, 0.06, '#ffe0a8', { glow: 2.4, n: 8 })
          k.lamp(w - 1.3, 2.1, 0.6, '#ffd596', 1.8, 3.6)
          this.windowBox(1.6, 3.9, 1.6, 1, null)
          this.windowBox(w - 1.5, 3.9, 1.3, 1, '#ffd79c', { curtain: '#c98a7a' })
          this.plant(2.4, 0.3, 1.1)
          this.plant(2.9, 0.35, 0.8, '#5b6a74')
          this.tileRoof(w, h, 5, '#4a4844')
        } else k.box(w / 2, h, -2.5, w, 0.15, 5, '#4f4f4b')
      })
    // 巷子口
    for (const [x, z, w] of [[-5.2, -6.45, 0.9], [-5.2, -17.95, 1.3], [5.2, -20.8, 0.6], [-5.2, -30.05, 0.7]]) {
      k.box(x, 0, z, 0.15, 3.2, w, '#5d574d', { mat: 'plaster' })
      k.lamp(x + Math.sign(-x) * 0.9, 2.3, z, '#ffb468', 1.4, 3.4)
    }
    this.shop = 'street'
    this.bicycle(-3.25, -17.95, 0.35, '#3f7a8c')
    this.bicycle(2.15, -24.2, Math.PI / 2 + 0.16, '#5d8a5a')
    const poles: [number, number][] = [[-2.25, -6.45], [2.25, -14.85], [-2.25, -24.7], [2.25, -32.9]]
    poles.forEach(([x, z]) => {
      this.pole(x, z, Math.sign(x))
      this.solid(x, z, 0.3)
      this.tap('v-denki', x - Math.sign(x) * 0.85, 4.4, z, 0.6, 0.5, 0.6)
    })
    this.solid(2.15, -24.2, 0.4)
    this.tap('v-jitensha', 2.15, 0.5, -24.2, 0.6, 1.1, 1.6)
    this.tap('v-jitensha', -3.25, 0.5, -17.95, 1.6, 1.1, 0.8)
    this.tap('v-michi', 0.55, 0.02, -13.2, 0.9, 0.1, 0.9)
    for (let i = 0; i + 1 < poles.length; i++)
      for (const [dx, y] of [[-0.6, 6.95], [0.6, 6.95], [-0.6, 6.35], [0.5, 6.35], [0, 5.7]])
        k.wire(new THREE.Vector3(poles[i][0] + dx, y, poles[i][1]), new THREE.Vector3(poles[i + 1][0] + dx, y, poles[i + 1][1]), 0.014, '#15161a', 0.35)
    for (const [x, z, y] of [[-2.25, -6.45, 5.9], [2.25, -14.85, 5.8]]) k.wire(new THREE.Vector3(x, y, z), new THREE.Vector3(-x * 1.1, y - 0.6, z + 2.6), 0.012, '#15161a', 0.25)
    // 横在街上的一串小灯
    for (const z of [-9.2, -22.6]) {
      const a = new THREE.Vector3(-2.7, 4.3, z + 0.7)
      const b = new THREE.Vector3(2.7, 4.3, z - 0.7)
      k.wire(a, b, 0.012, '#15161a', 0.35)
      for (let i = 1; i < 10; i++) {
        const t = i / 10
        const p = a.clone().lerp(b, t)
        p.y -= 4 * 0.35 * t * (1 - t) + 0.08
        k.ball(p.x, p.y, p.z, 0.05, '#ffd08a', { glow: 3.2, n: 7 })
        if (i % 3 === 0) k.lamp(p.x, p.y - 0.1, p.z, '#ffc070', 1.1, 4)
      }
    }
    this.station()
    this.viaduct()
  }
}
