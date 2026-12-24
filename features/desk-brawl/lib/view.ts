// 课桌乱斗的画面：three.js 捏的教室，从侧面看。只管画，不改规则。
// 规则里的 (x, y) 对应 (x/100, -y/100)。

import * as T from 'three'
import { ball, book, box, clay, COLORS, dispose, face, frame, label, pencil, renderer, ruler, SIDE, stage, woodTexture, type Mood } from '@/features/desk-clay/clay'
import { Figure } from './figure'
import { BELL, STAGES, type Event, type Game, type Platform, type Side } from './game'
import type { Pose } from './session'

const K = 0.01
const FLOOR = -5.6
const DEEP = 1.5

interface Slab {
  root: T.Group
  strings: T.Object3D | null
  shake: number
}

export class BrawlView {
  private gl: T.WebGLRenderer
  private st = stage('#ffdcc0')
  private cam = new T.PerspectiveCamera(26, 1, 0.1, 200)
  private men: [Figure, Figure] = [new Figure(0), new Figure(1)]
  private slabs: Slab[] = []
  private platforms = new T.Group()
  private fx = new T.Group()
  private wood = woodTexture()
  private woodMat = new T.MeshStandardMaterial({ map: this.wood, color: COLORS.wood, roughness: 0.62 })
  private key = ''
  private bits: { m: T.Mesh; v: T.Vector3; t: number; life: number; size: number }[] = []
  private booms: { m: T.Group; t: number; size: number }[] = []
  private boomGeo: T.ShapeGeometry
  private marks: T.Group[] = []
  private shake = 0
  private clock = 0
  private W = 1
  private H = 1
  private base = { pos: new T.Vector3(), quat: new T.Quaternion() }
  private pan = new T.Vector2()
  private trail = 0
  readonly calm: boolean

  constructor(canvas: HTMLCanvasElement) {
    this.gl = renderer(canvas)
    this.calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
    const s = this.st.scene
    s.add(this.platforms, this.fx, this.men[0].root, this.men[1].root)
    this.room(s)
    const shape = new T.Shape()
    for (let i = 0; i < 22; i++) {
      const r = i % 2 ? 0.5 : i % 4 ? 1.05 : 0.88
      const a = (i / 22) * Math.PI * 2 + 0.2
      if (i) shape.lineTo(Math.cos(a) * r, Math.sin(a) * r)
      else shape.moveTo(Math.cos(a) * r, Math.sin(a) * r)
    }
    shape.closePath()
    this.boomGeo = new T.ShapeGeometry(shape)
    for (const i of [0, 1]) {
      const g = new T.Group()
      const disc = ball(0.34, SIDE[i])
      disc.scale.z = 0.3
      const f = face(0.44, 'worry')
      f.position.z = 0.12
      g.add(disc, f)
      g.visible = false
      this.marks.push(g)
      s.add(g)
    }
  }

  private room(s: T.Scene) {
    const flat = (w: number, h: number, mat: T.Material, x: number, y: number, z: number) => {
      const m = new T.Mesh(new T.PlaneGeometry(w, h), mat)
      m.position.set(x, y, z)
      m.receiveShadow = true
      s.add(m)
      return m
    }
    const wall = '#ffd2b3'
    flat(70, 34, new T.MeshStandardMaterial({ color: wall, roughness: 0.95 }), 0, 6, -5)
    // 墙裙
    const skirt = box(70, 0.24, 0.2, 0.08, '#f1a98a')
    skirt.position.set(0, -2.6, -4.9)
    s.add(skirt)
    flat(70, 8, new T.MeshStandardMaterial({ color: '#f6b698', roughness: 0.95 }), 0, -6.7, -4.95)
    const cv = document.createElement('canvas')
    cv.width = cv.height = 128
    const c = cv.getContext('2d')!
    c.fillStyle = '#e7a184'
    c.fillRect(0, 0, 128, 128)
    c.fillStyle = '#dc9276'
    c.fillRect(0, 0, 64, 64)
    c.fillRect(64, 64, 64, 64)
    const tile = new T.CanvasTexture(cv)
    tile.colorSpace = T.SRGBColorSpace
    tile.wrapS = tile.wrapT = T.RepeatWrapping
    tile.repeat.set(18, 6)
    const floor = flat(70, 24, new T.MeshStandardMaterial({ map: tile, roughness: 0.9 }), 0, FLOOR, 5)
    floor.rotation.x = -Math.PI / 2
    // 窗户
    const win = new T.Group()
    win.add(box(3.5, 2.7, 0.24, 0.14, '#fff4e2'))
    const sky = box(3.0, 2.2, 0.26, 0.08, '#a5dcf2')
    const sun = ball(0.34, COLORS.yellow)
    sun.scale.z = 0.4
    sun.position.set(0.75, 0.55, 0.13)
    const cloud = new T.Group()
    for (const [x, y, r] of [
      [0, 0, 0.34],
      [0.34, -0.05, 0.25],
      [-0.36, -0.06, 0.27],
    ]) {
      const b = ball(r, '#ffffff')
      b.scale.z = 0.35
      b.position.set(x, y, 0)
      cloud.add(b)
    }
    cloud.position.set(-0.6, -0.4, 0.15)
    const bar = box(0.12, 2.3, 0.34, 0.05, '#fff4e2')
    const bar2 = box(3.1, 0.12, 0.34, 0.05, '#fff4e2')
    win.add(sky, sun, cloud, bar, bar2)
    win.position.set(-4.3, 2.35, -4.8)
    s.add(win)
    // 黑板
    const board = new T.Group()
    board.add(box(4.9, 2.5, 0.2, 0.14, '#c98d58'))
    const green = box(4.5, 2.1, 0.24, 0.08, '#5f9f88')
    board.add(green)
    const words = new T.Mesh(new T.PlaneGeometry(3.9, 0.7), new T.MeshStandardMaterial({ map: label('今天值日：擦擦、墨团', 1024, 184, 92, 'rgba(255,255,255,.82)'), transparent: true, roughness: 1 }))
    words.position.set(-0.1, 0.55, 0.13)
    board.add(words)
    const tray = box(4.6, 0.12, 0.4, 0.05, '#c98d58')
    tray.position.set(0, -1.28, 0.16)
    board.add(tray)
    for (const [x, col] of [
      [-1.4, '#ffffff'],
      [-1.0, COLORS.yellow],
      [1.2, COLORS.pink],
    ] as [number, string][]) {
      const p = box(0.32, 0.1, 0.1, 0.04, col)
      p.position.set(x, -1.17, 0.24)
      board.add(p)
    }
    board.position.set(3.5, 2.35, -4.8)
    s.add(board)
    // 小彩旗
    for (let i = 0; i < 15; i++) {
      const x = -8.4 + i * 1.2
      const y = 5.1 + ((x * x) / 70) * 0.9
      const m = new T.Mesh(new T.ConeGeometry(0.28, 0.5, 3), clay([COLORS.red, COLORS.yellow, COLORS.blue, COLORS.green, COLORS.purple][i % 5]))
      m.rotation.set(Math.PI, 0.5, 0)
      m.scale.z = 0.3
      m.position.set(x, y, -4.4)
      m.castShadow = true
      s.add(m)
    }
  }

  dispose() {
    dispose(this.st.scene)
    this.boomGeo.dispose()
    this.wood.dispose()
    this.woodMat.dispose()
    this.gl.dispose()
  }

  resize(W: number, H: number, safe: { l: number; r: number; t: number; b: number }) {
    this.W = W
    this.H = H
    this.gl.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    this.gl.setSize(W, H, false)
    const keep = [
      [-6.3, 3.0],
      [6.3, 3.0],
      [-6.3, -2.1],
      [6.3, -2.1],
    ].map(([x, y]) => new T.Vector3(x, y, 0))
    frame(this.cam, new T.Vector3(0, 0.4, 0), new T.Vector3(0, 0.1, 1).normalize(), new T.Vector3(0, 1, 0), keep, W, H, safe)
    this.base.pos.copy(this.cam.position)
    this.base.quat.copy(this.cam.quaternion)
    const sun = this.st.sun
    sun.position.set(-5, 9, 9)
    const c = sun.shadow.camera
    c.left = -10
    c.right = 10
    c.top = 8
    c.bottom = -8
    c.near = 1
    c.far = 34
    c.updateProjectionMatrix()
  }

  private build(p: Platform): Slab {
    const root = new T.Group()
    let strings: T.Object3D | null = null
    const w = p.w * K
    const hang = () => {
      const g = new T.Group()
      for (const s of [-1, 1]) {
        const m = new T.Mesh(new T.CylinderGeometry(0.022, 0.022, 12, 6), clay('#fff6ea'))
        m.position.set(s * w * 0.36, 6, 0)
        m.castShadow = true
        g.add(m)
      }
      root.add(g)
      strings = g
    }
    // 从台子下面一直垫到地上
    const stack = (top: number, wide: number) => {
      const cols = [COLORS.green, COLORS.purple, COLORS.red, COLORS.blue, COLORS.yellow, '#f08fa6']
      let y = -top
      for (let i = 0; y > FLOOR - 1.2; i++) {
        const h = 0.44 + ((i * 7) % 3) * 0.09
        const b = book(wide * (0.86 + ((i * 5) % 4) * 0.045), DEEP, h, cols[(i + 1) % cols.length], '')
        b.position.set((((i * 3) % 5) - 2) * 0.05 * wide * 0.3, y - h / 2, 0)
        root.add(b)
        y -= h
      }
    }
    if (p.kind === 'books') {
      const b = book(w, DEEP, 0.52, COLORS.yellow, '')
      b.position.y = -0.26
      root.add(b)
      stack(0.52, w)
    } else if (p.kind === 'case') {
      const b = box(w, 0.86, DEEP * 0.95, 0.36, COLORS.purple)
      b.position.y = -0.43
      const zip = box(w * 0.82, 0.07, DEEP * 0.96, 0.03, COLORS.yellow)
      zip.position.y = -0.3
      const tag = box(0.16, 0.3, 0.1, 0.05, COLORS.red)
      tag.position.set(w * 0.36, -0.44, DEEP * 0.49)
      root.add(b, zip, tag)
      stack(0.86, w * 0.8)
    } else if (p.kind === 'desk') {
      const b = box(w, 0.32, DEEP, 0.1, this.woodMat)
      b.position.y = -0.16
      root.add(b)
      const under = box(w * 0.9, 0.55, DEEP * 0.8, 0.08, '#c07f48')
      under.position.y = -0.58
      root.add(under)
      for (const x of [-1, 1])
        for (const z of [-1, 1]) {
          const leg = box(0.16, 6.4, 0.16, 0.06, '#7fb3a6')
          leg.position.set(x * w * 0.42, -4, z * DEEP * 0.38)
          root.add(leg)
        }
    } else if (p.kind === 'rubber') {
      const b = box(w, 0.72, DEEP * 0.86, 0.24, COLORS.cream)
      b.position.y = -0.36
      const s = box(w * 0.6, 0.76, DEEP * 0.9, 0.1, p.x < 0 ? COLORS.red : p.x > 0 ? COLORS.blue : COLORS.green)
      s.position.set(p.x > 0 ? w * 0.19 : -w * 0.19, -0.385, 0)
      root.add(b, s)
      for (const x of [-1, 1]) {
        const c = pencil(6, 0.16, x < 0 ? COLORS.yellow : COLORS.red)
        c.rotation.z = -Math.PI / 2
        c.position.set(x * w * 0.28, -3.4, 0)
        root.add(c)
      }
    } else if (p.kind === 'pencil') {
      const c = pencil(w * 1.12, 0.2, p.x < 0 ? COLORS.yellow : COLORS.red)
      if (p.x < 0) c.rotation.y = Math.PI
      c.position.y = -0.2
      root.add(c)
      hang()
    } else {
      const r = ruler(w, 0.62, 0.16, COLORS.ruler)
      r.position.y = -0.08
      r.rotation.x = 0
      root.add(r)
      hang()
    }
    this.platforms.add(root)
    return { root, strings, shake: 0 }
  }

  private sync(g: Game) {
    const key = `${g.round}:${g.stage}:${g.wins[0]}${g.wins[1]}`
    if (key === this.key) return
    this.key = key
    for (const s of this.slabs) dispose(s.root)
    this.platforms.clear()
    this.slabs = g.floor.map((p) => this.build(p))
  }

  event(e: Event, g: Game) {
    if (e.t === 'hit') {
      this.boom(e.x * K, -e.y * K, 0.55 + e.power * 0.5, '砰')
      this.crumbs(e.x * K, -e.y * K, Math.round(6 + e.power * 12), 2.6 + e.power * 3)
      this.shake = Math.max(this.shake, 0.35 + e.power * 0.65)
      this.men[1 - e.who].bump(0.7)
      this.men[e.who].bump(0.3)
    } else if (e.t === 'clash') {
      this.boom(e.x * K, -e.y * K, 0.5, '顶')
      this.shake = Math.max(this.shake, 0.4)
      for (const m of this.men) m.bump(0.6)
    } else if (e.t === 'land') {
      this.men[e.who].bump(0.5)
      const m = g.men[e.who]
      this.crumbs(m.x * K, -m.y * K + 0.05, 5, 1.3)
    } else if (e.t === 'jump') {
      const m = g.men[e.who]
      if (e.air) this.crumbs(m.x * K, -m.y * K + 0.1, 6, 1.6)
      this.men[e.who].bump(0.25)
    } else if (e.t === 'crack') {
      if (this.slabs[e.i]) this.slabs[e.i].shake = 1
    } else if (e.t === 'out') {
      const x = Math.max(-6.4, Math.min(6.4, e.x * K))
      const y = Math.max(-2.4, Math.min(3.2, -e.y * K))
      this.boom(x, y, 1.1, '掉了')
      this.crumbs(x, y, 22, 5)
      this.shake = 1
    }
  }

  private boom(x: number, y: number, size: number, text: string) {
    const g = new T.Group()
    const back = new T.Mesh(this.boomGeo, new T.MeshStandardMaterial({ color: '#f39b2d', roughness: 0.7 }))
    back.scale.setScalar(1.12)
    const front = new T.Mesh(this.boomGeo, new T.MeshStandardMaterial({ color: COLORS.yellow, roughness: 0.6 }))
    front.position.z = 0.03
    const words = new T.Mesh(new T.PlaneGeometry(1.5, 0.75), new T.MeshBasicMaterial({ map: label(text, 256, 128, text.length > 1 ? 78 : 96, '#fff'), transparent: true }))
    words.position.z = 0.06
    g.add(back, front, words)
    g.position.set(x, y, 0.75)
    g.rotation.z = (Math.random() - 0.5) * 0.4
    g.scale.setScalar(0.01)
    this.fx.add(g)
    this.booms.push({ m: g, t: 0, size })
  }

  private crumbs(x: number, y: number, n: number, speed: number) {
    if (this.calm) return
    for (let i = 0; i < n && this.bits.length < 90; i++) {
      const size = 0.035 + Math.random() * 0.055
      const m = new T.Mesh(new T.SphereGeometry(size, 8, 6), clay([COLORS.cream, COLORS.yellow, COLORS.cream][i % 3]))
      m.castShadow = true
      m.position.set(x, y, (Math.random() - 0.5) * 0.5)
      const a = Math.random() * 6.3
      this.fx.add(m)
      this.bits.push({ m, t: 0, life: 0.35 + Math.random() * 0.4, size, v: new T.Vector3(Math.cos(a) * speed * Math.random(), Math.sin(a) * speed * Math.random() + 1, (Math.random() - 0.5) * speed * 0.6) })
    }
  }

  draw(g: Game, before: { men: Pose[]; floor: Pose[] }, alpha: number, dt: number, moods: [Mood | null, Mood | null]) {
    this.clock += dt
    this.sync(g)
    const mix = (a: number, b: number) => a + (b - a) * alpha
    g.floor.forEach((p, i) => {
      const s = this.slabs[i]
      const q = before.floor[i] ?? p
      s.shake *= p.fall >= 0 && g.clock < p.fall ? 1 : Math.exp(-3 * dt)
      const j = p.fall >= 0 && g.clock < p.fall ? Math.sin(this.clock * 60 + i) * 0.035 : 0
      s.root.position.set(mix(q.x, p.x) * K + j, -mix(q.y, p.y) * K, 0)
      if (p.fall >= 0 && g.clock > p.fall) {
        s.root.rotation.z = Math.min(0.5, (g.clock - p.fall) * 0.004) * (p.x <= 0 ? 1 : -1)
        if (s.strings) s.strings.visible = false
      }
    })
    const cx: number[] = []
    const cy: number[] = []
    for (const i of [0, 1] as Side[]) {
      const m = g.men[i]
      const q = before.men[i] ?? m
      const x = mix(q.x, m.x) * K
      const y = -mix(q.y, m.y) * K
      const fig = this.men[i]
      fig.root.visible = m.move !== 'out'
      fig.pose(m, x, y, dt, moods[i], (g.phase === 'end' || g.phase === 'over' || g.phase === 'pick') && g.loser === 1 - i && m.ground >= 0)
      if (m.move === 'stun' && Math.abs(m.vx) + Math.abs(m.vy) > 9) {
        this.trail += dt
        if (this.trail > 0.03) {
          this.trail = 0
          this.crumbs(x, y + 0.5, 1, 0.4)
        }
      }
      // 飞出画面了：在边上放个小牌子，告诉你人在哪边
      const out = m.move !== 'out' && g.phase === 'fight' && (Math.abs(x) > 6.7 || y > 3.9 || y < -2.9)
      this.marks[i].visible = out
      if (out) {
        this.marks[i].position.set(Math.max(-6, Math.min(6, x)), Math.max(-1.8, Math.min(2.8, y + 0.5)), 0.9)
        this.marks[i].scale.setScalar(1 + Math.sin(this.clock * 12) * 0.08)
      }
      cx.push(Math.max(-6, Math.min(6, x)))
      cy.push(Math.max(-2, Math.min(3, y)))
    }
    for (const b of this.booms) {
      b.t += dt
      const k = b.t < 0.09 ? b.t / 0.09 : b.t < 0.3 ? 1 + Math.sin((b.t - 0.09) * 20) * 0.06 : Math.max(0.01, 1 - (b.t - 0.3) / 0.12)
      b.m.scale.setScalar(k * b.size)
    }
    this.booms = this.booms.filter((b) => {
      if (b.t < 0.42) return true
      this.fx.remove(b.m)
      return false
    })
    for (const p of this.bits) {
      p.t += dt
      p.v.y -= 9 * dt
      p.m.position.addScaledVector(p.v, dt)
      p.m.scale.setScalar(Math.max(0.01, 1 - p.t / p.life))
    }
    this.bits = this.bits.filter((p) => p.t < p.life || (this.fx.remove(p.m), p.m.geometry.dispose(), false))

    // 镜头轻轻跟着两个人
    this.pan.x += (((cx[0] + cx[1]) / 2) * 0.1 - this.pan.x) * Math.min(1, dt * 3)
    this.pan.y += (((cy[0] + cy[1]) / 2) * 0.08 - this.pan.y) * Math.min(1, dt * 3)
    this.cam.position.copy(this.base.pos)
    this.cam.quaternion.copy(this.base.quat)
    if (!this.calm) {
      this.cam.position.x += this.pan.x
      this.cam.position.y += this.pan.y
    }
    if (this.shake > 0.01) {
      if (!this.calm) {
        this.cam.position.x += Math.sin(this.clock * 73) * this.shake * 0.12
        this.cam.position.y += Math.cos(this.clock * 91) * this.shake * 0.1
      }
      this.shake *= Math.exp(-8 * dt)
    }
    this.gl.render(this.st.scene, this.cam)
  }

  // 打铃以后还有几秒这一块就掉，给界面用
  static left(g: Game): number {
    return Math.max(0, Math.ceil((BELL - g.clock) / 60))
  }
  static stageName(g: Game): string {
    return STAGES[g.stage].name
  }
}
