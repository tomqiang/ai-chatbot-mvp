// 弹橡皮的画面：three.js 捏的课桌。只管画，不改规则里的任何东西。
// 规则里的 (x, y) 放大到桌面上就是 (x/100, 高度, y/100)。

import * as T from 'three'
import { ball, book, box, clay, COLORS, dispose, face, faceTexture, frame, inkBottle, pencil, renderer, ruler, SIDE, stage, woodTexture, type Mood } from '@/features/desk-clay/clay'
import { MAX_SHRINK, SHRINK, SIZES, shrunk, willShrink, type Game, type Side, type Size } from './game'
import type { Body, Out, StepEvents } from './physics'

const K = 0.01
const TOP = 0 // 桌面的高度
const FLOOR = -4
const DESK_H = 0.42

export interface Aim {
  id: number
  dx: number // 和 Shot 一样，-1000 到 1000
  dy: number
  hop: boolean
}

interface Piece {
  root: T.Group // 跟着物理走
  soft: T.Group // 在里面压扁、弹跳
  body: Body
  px: number // 上一帧的位置，用来补间
  py: number
  pz: number
  pa: number
  thick: number
  face: T.Mesh<T.PlaneGeometry, T.MeshStandardMaterial> | null
  mood: Mood
  moodUntil: number
  squash: number
  gone: { how: Out; t: number; vx: number; vz: number; vy: number; spin: number } | null
}

interface Puff {
  m: T.Mesh
  t: number
  life: number
  v: T.Vector3
}

const angle = (b: Body) => -Math.atan2(b.s, b.c)
const lerpAngle = (a: number, b: number, t: number) => {
  let d = b - a
  while (d > Math.PI) d -= Math.PI * 2
  while (d < -Math.PI) d += Math.PI * 2
  return a + d * t
}

export class FlickView {
  private gl: T.WebGLRenderer
  private st = stage('#86c4b8')
  private cam = new T.PerspectiveCamera(30, 1, 0.1, 200)
  private pieces = new Map<number, Piece>()
  private desk = new T.Group()
  private things = new T.Group()
  private fx = new T.Group()
  private wood = woodTexture()
  private woodMat = new T.MeshStandardMaterial({ map: this.wood, color: COLORS.wood, roughness: 0.62 })
  private deskKey = ''
  private layoutKey = ''
  private planks: { m: T.Mesh; v: T.Vector3; w: T.Vector3; t: number }[] = []
  private warn = new T.Group()
  private dots: T.Mesh[] = []
  private pull: T.Mesh
  private band: T.Mesh
  private rings: T.Mesh[] = []
  private puffs: Puff[] = []
  private shake = 0
  private W = 1
  private H = 1
  private yaw = 0
  private clock = 0
  private base = { pos: new T.Vector3(), quat: new T.Quaternion() }
  private ray = new T.Raycaster()
  readonly calm: boolean

  constructor(canvas: HTMLCanvasElement) {
    this.gl = renderer(canvas)
    this.calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
    const s = this.st.scene
    s.add(this.desk, this.things, this.fx, this.warn)
    // 教室的地砖
    const cv = document.createElement('canvas')
    cv.width = cv.height = 256
    const c = cv.getContext('2d')!
    c.fillStyle = COLORS.mint
    c.fillRect(0, 0, 256, 256)
    c.fillStyle = COLORS.mintDark
    c.fillRect(0, 0, 128, 128)
    c.fillRect(128, 128, 128, 128)
    const tile = new T.CanvasTexture(cv)
    tile.colorSpace = T.SRGBColorSpace
    tile.wrapS = tile.wrapT = T.RepeatWrapping
    tile.repeat.set(14, 14)
    const floor = new T.Mesh(new T.PlaneGeometry(90, 90), new T.MeshStandardMaterial({ map: tile, roughness: 0.9 }))
    floor.rotation.x = -Math.PI / 2
    floor.position.y = FLOOR
    floor.receiveShadow = true
    s.add(floor)
    const white = new T.MeshBasicMaterial({ color: '#fffaf0' })
    for (let i = 0; i < 12; i++) {
      const d = new T.Mesh(new T.SphereGeometry(0.085 - i * 0.003, 14, 10), white)
      d.visible = false
      this.dots.push(d)
      s.add(d)
    }
    this.pull = ball(0.24, '#ffffff')
    this.pull.visible = false
    this.band = new T.Mesh(new T.CylinderGeometry(0.035, 0.035, 1, 8), white)
    this.band.visible = false
    s.add(this.pull, this.band)
  }

  dispose() {
    dispose(this.st.scene)
    this.wood.dispose()
    this.woodMat.dispose()
    this.gl.dispose()
  }

  // 自己的橡皮总在自己这边：横屏在左，竖屏在下。
  resize(W: number, H: number, side: Side, safe: { l: number; r: number; t: number; b: number }) {
    this.W = W
    this.H = H
    this.gl.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    this.gl.setSize(W, H, false)
    const tall = H - safe.t - safe.b > (W - safe.l - safe.r) * 1.05
    this.yaw = (side === 0 ? 0 : Math.PI) + (tall ? -Math.PI / 2 : 0)
    // 屏幕往上，在桌面上是哪个方向
    const ux = Math.sin(this.yaw) * -1
    const uz = -Math.cos(this.yaw)
    const tilt = tall ? 0.3 : 0.36
    const dir = new T.Vector3(-ux * Math.sin(tilt), Math.cos(tilt), -uz * Math.sin(tilt))
    const up = new T.Vector3(ux, 0, uz)
    const keep: T.Vector3[] = []
    for (const x of [-5.15, 5.15]) for (const z of [-2.75, 2.75]) for (const y of [-0.3, 0.35]) keep.push(new T.Vector3(x, y, z))
    frame(this.cam, new T.Vector3(0, 0, 0), dir, up, keep, W, H, safe)
    this.base.pos.copy(this.cam.position)
    this.base.quat.copy(this.cam.quaternion)
    // 光总从屏幕左上方来
    const rx = -uz
    const rz = ux
    const sun = this.st.sun
    sun.position.set(-rx * 5 + ux * 5, 13, -rz * 5 + uz * 5)
    const cam = sun.shadow.camera
    cam.left = cam.bottom = -9
    cam.right = cam.top = 9
    cam.near = 1
    cam.far = 36
    cam.updateProjectionMatrix()
  }

  // 屏幕上的点落在桌面哪里（规则里的坐标）
  toDesk(px: number, py: number): { x: number; y: number } {
    this.cam.position.copy(this.base.pos)
    this.cam.updateMatrixWorld()
    this.ray.setFromCamera(new T.Vector2((px / this.W) * 2 - 1, 1 - (py / this.H) * 2), this.cam)
    const o = this.ray.ray.origin
    const d = this.ray.ray.direction
    const t = (0.2 - o.y) / d.y
    return { x: (o.x + d.x * t) / K, y: (o.z + d.z * t) / K }
  }

  toScreen(x: number, y: number, h = 0.3): { x: number; y: number } {
    const v = new T.Vector3(x * K, h, y * K).project(this.cam)
    return { x: ((v.x + 1) / 2) * this.W, y: ((1 - v.y) / 2) * this.H }
  }

  private build(b: Body): Piece {
    const root = new T.Group()
    const soft = new T.Group()
    root.add(soft)
    let thick = 0.42
    let f: Piece['face'] = null
    if (b.side >= 0) {
      const s = SIZES[b.kind as Size]
      const w = s.w * K
      const h = s.h * K
      thick = b.kind === 'giant' ? 0.56 : b.kind === 'big' ? 0.46 : b.kind === 'mid' ? 0.4 : 0.36
      const body = box(w, thick, h, thick * 0.42, COLORS.cream)
      const sw = w * 0.62
      const sleeve = box(sw, thick + 0.05, h + 0.05, 0.1, SIDE[b.side])
      sleeve.position.x = -(w - sw) / 2 - 0.015
      const stripe = box(w * 0.05, thick + 0.056, h + 0.056, 0.02, '#fff6ea')
      stripe.position.x = sleeve.position.x - sw * 0.3
      soft.add(body, sleeve, stripe)
      f = face(h * 0.62)
      f.rotation.set(-Math.PI / 2, 0, 0, 'YXZ')
      f.position.set(w * 0.315, thick / 2 + 0.012, 0)
      soft.add(f)
    } else if (b.kind === 'ruler') {
      thick = 0.12
      soft.add(ruler(2.3, 0.4, thick))
    } else if (b.kind === 'wall') {
      const long = (b.pts[2][1] - b.pts[0][1]) * K
      thick = 0.5
      const r = ruler(long, thick, 0.18)
      r.rotation.set(0, Math.PI / 2, 0)
      r.children.forEach((c) => (c.rotation.x += Math.PI / 2))
      soft.add(r)
    } else if (b.kind === 'pencil') {
      thick = 0.28
      soft.add(pencil(1.9, 0.14))
    } else if (b.kind === 'ink') {
      thick = 0
      soft.add(inkBottle(0.42))
    } else if (b.kind === 'book') {
      thick = 0.36
      soft.add(book(1.3, 1.7, thick, COLORS.green, '语文'))
    }
    this.things.add(root)
    const p: Piece = { root, soft, body: b, px: b.x, py: b.y, pz: b.z, pa: angle(b), thick, face: f, mood: 'calm', moodUntil: 0, squash: 0, gone: null }
    return p
  }

  // 换了一局（或者从对方那里接过整局）：重新摆东西
  sync(g: Game) {
    const key = `${g.round}:${g.layout}:${g.wins.join('-')}:${g.world.bodies.length}`
    if (key !== this.layoutKey) {
      this.layoutKey = key
      for (const p of this.pieces.values()) dispose(p.root)
      this.things.clear()
      this.pieces.clear()
      for (const p of this.planks) this.fx.remove(p.m)
      this.planks = []
      this.deskKey = ''
      g.world.bodies.forEach((b, i) => {
        const p = this.build(b)
        this.pieces.set(b.id, p)
        if (b.out) p.root.visible = false
        else p.squash = this.calm ? 0 : -0.5 - i * 0.12 // 一块块落到桌上
      })
    }
    for (const b of g.world.bodies) {
      const p = this.pieces.get(b.id)!
      if (p.body !== b) {
        p.body = b
        p.px = b.x
        p.py = b.y
        p.pz = b.z
        p.pa = angle(b)
      }
      if (b.out && !p.gone && p.root.visible) p.root.visible = false
    }
    this.table(g)
  }

  private table(g: Game) {
    const key = `${g.world.desk.x}|${g.world.holes.length}`
    if (key !== this.deskKey) {
      const shrinking = this.deskKey !== '' && this.desk.children.length > 0
      const old = this.desk.userData.size as { w: number; d: number } | undefined
      dispose(this.desk)
      this.desk.clear()
      this.deskKey = key
      const w = g.world.desk.x * 2 * K
      const d = g.world.desk.y * 2 * K
      const top = box(w, DESK_H, d, 0.16, this.woodMat)
      // 圆角盒子的贴图按边长铺
      top.position.y = TOP - DESK_H / 2
      this.desk.add(top)
      this.desk.userData.size = { w, d }
      // 三八线
      const n = Math.floor(d / 0.4)
      for (let i = 0; i < n; i++) {
        const m = new T.Mesh(new T.PlaneGeometry(0.05, 0.22), new T.MeshStandardMaterial({ color: '#fff3dd', transparent: true, opacity: 0.55, roughness: 0.8 }))
        m.rotation.x = -Math.PI / 2
        m.position.set(0, TOP + 0.004, (i - (n - 1) / 2) * 0.4)
        m.receiveShadow = true
        if (!g.world.holes.some((h) => Math.abs(m.position.z / K - h.y) < h.r)) this.desk.add(m)
      }
      for (const h of g.world.holes) {
        const rim = new T.Mesh(new T.TorusGeometry(h.r * K, 0.06, 12, 48), clay('#b9733c'))
        rim.rotation.x = -Math.PI / 2
        rim.position.set(h.x * K, TOP + 0.01, h.y * K)
        rim.receiveShadow = true
        const dark = new T.Mesh(new T.CircleGeometry(h.r * K, 40), new T.MeshBasicMaterial({ color: '#3a1f12' }))
        dark.rotation.x = -Math.PI / 2
        dark.position.set(h.x * K, TOP + 0.006, h.y * K)
        this.desk.add(rim, dark)
      }
      if (shrinking && old) this.dropPlanks(old, { w, d })
    }
    // 下一圈要掉的地方，画一圈红线
    const n = shrunk(g)
    const show = willShrink(g) && (g.phase === 'aim' || g.phase === 'moving')
    const wkey = show ? `${n}:${g.world.desk.x}` : ''
    if (this.warn.userData.key !== wkey) {
      this.warn.userData.key = wkey
      dispose(this.warn)
      this.warn.clear()
      if (show && n < MAX_SHRINK) {
        const x = (g.world.desk.x - SHRINK) * K
        const z = (g.world.desk.y - SHRINK * 0.6) * K
        const mat = new T.MeshBasicMaterial({ color: '#ff5a3c', transparent: true, opacity: 0.8 })
        this.warn.userData.mat = mat
        for (const [w, d, px, pz] of [
          [x * 2, 0.05, 0, -z],
          [x * 2, 0.05, 0, z],
          [0.05, z * 2, -x, 0],
          [0.05, z * 2, x, 0],
        ]) {
          const m = new T.Mesh(new T.PlaneGeometry(w, d), mat)
          m.rotation.x = -Math.PI / 2
          m.position.set(px, TOP + 0.008, pz)
          this.warn.add(m)
        }
      }
    }
  }

  private dropPlanks(a: { w: number; d: number }, b: { w: number; d: number }) {
    const sx = (a.w - b.w) / 2
    const sz = (a.d - b.d) / 2
    for (const [w, d, x, z] of [
      [sx, a.d, -(b.w + sx) / 2, 0],
      [sx, a.d, (b.w + sx) / 2, 0],
      [b.w, sz, 0, -(b.d + sz) / 2],
      [b.w, sz, 0, (b.d + sz) / 2],
    ]) {
      const m = box(w * 0.98, DESK_H, d * 0.98, 0.06, this.woodMat)
      m.position.set(x, TOP - DESK_H / 2, z)
      this.fx.add(m)
      this.planks.push({ m, t: 0, v: new T.Vector3(Math.sign(x) * 0.8, 0.8, Math.sign(z) * 0.8), w: new T.Vector3(Math.sign(z) * 2.4, 0, -Math.sign(x) * 2.4) })
    }
    this.shake = Math.max(this.shake, 0.5)
  }

  mood(id: number, m: Mood, seconds: number) {
    const p = this.pieces.get(id)
    if (!p?.face) return
    p.mood = m
    p.moodUntil = this.clock + seconds
  }

  // 走物理之前记一下老位置
  before() {
    for (const p of this.pieces.values()) {
      p.px = p.body.x
      p.py = p.body.y
      p.pz = p.body.z
      p.pa = angle(p.body)
    }
  }

  events(ev: StepEvents) {
    for (const h of ev.hits) {
      const k = Math.min(1, h.power / 1100)
      this.shake = Math.max(this.shake, k * 0.9)
      for (const id of [h.a, h.b]) {
        const p = this.pieces.get(id)
        if (p) p.squash = Math.max(p.squash, 0.12 + k * 0.4)
        this.mood(id, 'ouch', 0.5 + k)
      }
      this.crumbs(h.x * K, 0.25, h.y * K, Math.round(3 + k * 9), 1 + k * 3)
    }
    for (const id of ev.lands) {
      const p = this.pieces.get(id)
      if (!p) continue
      p.squash = 0.5
      this.crumbs(p.body.x * K, 0.05, p.body.y * K, 7, 2.2)
      this.shake = Math.max(this.shake, 0.45)
    }
    for (const o of ev.outs) {
      const p = this.pieces.get(o.id)
      if (!p) continue
      p.gone = { how: o.how, t: 0, vx: p.body.vx * K, vz: p.body.vy * K, vy: 0, spin: p.body.w }
      if (o.how === 'fell' && Math.abs(p.gone.vx) + Math.abs(p.gone.vz) < 0.6) {
        p.gone.vx = Math.sign(p.body.x) * (Math.abs(p.body.x) > Math.abs(p.body.y) * 1.9 ? 1 : 0)
        p.gone.vz = Math.sign(p.body.y) * (Math.abs(p.body.x) > Math.abs(p.body.y) * 1.9 ? 0 : 1)
      }
      this.mood(o.id, 'ouch', 9)
      if (o.how === 'covered') {
        this.shake = 1
        this.crumbs(p.body.x * K, 0.2, p.body.y * K, 16, 3.4)
        if (o.by >= 0) this.mood(o.by, 'happy', 2)
      }
    }
  }

  private crumbs(x: number, y: number, z: number, n: number, speed: number) {
    if (this.calm) return
    for (let i = 0; i < n && this.puffs.length < 80; i++) {
      const m = new T.Mesh(new T.SphereGeometry(0.035 + Math.random() * 0.05, 8, 6), clay(i % 3 ? COLORS.cream : COLORS.yellow))
      m.castShadow = true
      m.position.set(x, y, z)
      const a = Math.random() * 6.3
      this.fx.add(m)
      this.puffs.push({ m, t: 0, life: 0.5 + Math.random() * 0.4, v: new T.Vector3(Math.cos(a) * speed * Math.random(), 1.4 + Math.random() * 2.2, Math.sin(a) * speed * Math.random()) })
    }
  }

  // 画一帧。alpha：离下一步物理还有多远。hot：现在能弹哪几块。
  draw(g: Game, alpha: number, dt: number, aim: Aim | null, hot: number[]) {
    this.clock += dt
    for (const p of this.pieces.values()) this.place(p, alpha, dt, aim, hot)
    this.drawAim(g, aim)
    this.drawRings(g, aim, hot)
    for (const p of this.planks) {
      p.t += dt
      p.v.y -= 14 * dt
      p.m.position.addScaledVector(p.v, dt)
      p.m.rotation.x += p.w.x * dt
      p.m.rotation.z += p.w.z * dt
    }
    this.planks = this.planks.filter((p) => p.t < 1.6 || (this.fx.remove(p.m), p.m.geometry.dispose(), false))
    for (const p of this.puffs) {
      p.t += dt
      p.v.y -= 9 * dt
      p.m.position.addScaledVector(p.v, dt)
      p.m.scale.setScalar(Math.max(0.01, 1 - p.t / p.life))
    }
    this.puffs = this.puffs.filter((p) => p.t < p.life || (this.fx.remove(p.m), p.m.geometry.dispose(), false))
    const mat = this.warn.userData.mat as T.MeshBasicMaterial | undefined
    if (mat) mat.opacity = 0.55 + Math.sin(this.clock * 5) * 0.3
    this.cam.position.copy(this.base.pos)
    this.cam.quaternion.copy(this.base.quat)
    if (this.shake > 0.01 && !this.calm) {
      const k = this.shake * 0.09
      this.cam.position.x += Math.sin(this.clock * 71) * k
      this.cam.position.z += Math.cos(this.clock * 83) * k
      this.shake *= Math.exp(-9 * dt)
    }
    this.gl.render(this.st.scene, this.cam)
  }

  private place(p: Piece, alpha: number, dt: number, aim: Aim | null, hot: number[]) {
    const b = p.body
    if (!p.root.visible) return
    const lift = p.thick / 2
    if (p.gone) {
      const o = p.gone
      o.t += dt
      if (o.how === 'covered') {
        // 被压扁，再缩没
        const k = Math.min(1, o.t / 0.12)
        p.soft.scale.set(1 + k * 0.25, 1 - k * 0.8, 1 + k * 0.25)
        p.root.position.y = lift * (1 - k * 0.8)
        if (o.t > 0.75) p.soft.scale.multiplyScalar(Math.max(0.01, 1 - (o.t - 0.75) / 0.25))
        if (o.t > 1) p.root.visible = false
      } else {
        o.vy -= (o.how === 'hole' ? 16 : 15) * dt
        p.root.position.x += o.vx * dt * (o.how === 'hole' ? 0.2 : 1)
        p.root.position.z += o.vz * dt * (o.how === 'hole' ? 0.2 : 1)
        p.root.position.y += o.vy * dt
        if (o.how === 'hole') p.soft.scale.multiplyScalar(Math.exp(-5 * dt))
        else {
          // 朝着掉下去的方向翻
          p.soft.rotation.x += o.vz * dt * 1.5 + dt
          p.soft.rotation.z -= o.vx * dt * 1.5
        }
        if (p.root.position.y < FLOOR + 0.2) {
          this.crumbs(p.root.position.x, FLOOR + 0.2, p.root.position.z, 8, 3)
          p.root.visible = false
        }
      }
      if (p.face) p.face.material.map = faceTexture('ouch')
      return
    }
    const x = p.px + (b.x - p.px) * alpha
    const y = p.py + (b.y - p.py) * alpha
    const z = p.pz + (b.z - p.pz) * alpha
    let up = 0
    if (p.squash < 0) {
      // 开局落下来
      p.squash += dt * 2.2
      up = Math.max(0, -p.squash) * 7
      if (p.squash >= 0) p.squash = 0.4
    } else p.squash *= Math.exp(-8 * dt)
    const q = p.squash > 0 ? p.squash * Math.cos(this.clock * 34) * 0.45 : 0
    p.soft.scale.set(1 + q * 0.5, 1 - q, 1 + q * 0.5)
    p.root.position.set(x * K, TOP + lift * (1 - q) + z * K + up, y * K)
    p.root.rotation.y = lerpAngle(p.pa, angle(b), alpha)
    p.soft.rotation.set(0, 0, 0)
    if (b.z > 0) p.soft.rotation.z = Math.max(-0.35, Math.min(0.35, b.vz / 1400)) * (b.vx * b.c + b.vy * b.s >= 0 ? 1 : -1)
    const mine = aim?.id === b.id
    if (mine) {
      // 往后拉的时候身体也往后缩
      const k = Math.sqrt(aim!.dx ** 2 + aim!.dy ** 2) / 1000
      p.root.position.x -= (aim!.dx / 1000) * 0.16
      p.root.position.z -= (aim!.dy / 1000) * 0.16
      p.soft.scale.set(1 + k * 0.06, 1 - k * 0.14, 1 + k * 0.06)
    } else if (!this.calm && hot.includes(b.id)) p.root.position.y += Math.abs(Math.sin(this.clock * 3 + b.id)) * 0.05
    if (p.face) {
      p.face.rotation.y = this.yaw - p.root.rotation.y // 身子怎么转，脸都正着
      let m: Mood = this.clock < p.moodUntil ? p.mood : mine ? 'keen' : 'calm'
      if (m === 'calm') {
        const edge = Math.min(5 - Math.abs(b.x * K), 2.6 - Math.abs(b.y * K))
        if (edge < 0.35) m = 'worry'
        else if ((this.clock + b.id * 1.7) % 4.3 < 0.13) m = 'blink'
      }
      p.face.material.map = faceTexture(m)
    }
  }

  private drawAim(g: Game, aim: Aim | null) {
    const b = aim && g.world.bodies.find((x) => x.id === aim.id)
    const on = !!b && aim!.dx * aim!.dx + aim!.dy * aim!.dy > 0
    this.pull.visible = this.band.visible = on
    if (!on) {
      for (const d of this.dots) d.visible = false
      return
    }
    const { dx, dy, hop } = aim!
    const len = Math.sqrt(dx * dx + dy * dy)
    const ux = dx / len
    const uy = dy / len
    const x = b!.x * K
    const y = b!.y * K
    const back = 0.55 + (len / 1000) * 1.5
    this.pull.position.set(x - ux * back, 0.24, y - uy * back)
    this.band.position.set(x - ux * back * 0.5, 0.2, y - uy * back * 0.5)
    this.band.scale.y = back
    this.band.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), new T.Vector3(ux, 0, uy))
    // 点点只告诉你方向和力气，不告诉你会停在哪儿
    const reach = 0.8 + (len / 1000) * (hop ? 2.4 : 3.2)
    this.dots.forEach((d, i) => {
      const t = (i + 1) / this.dots.length
      d.visible = true
      const r = 0.6 + reach * t
      d.position.set(x + ux * r, 0.24 + (hop ? Math.sin(t * Math.PI * 0.9) * 1.1 : 0), y + uy * r)
    })
  }

  private drawRings(g: Game, aim: Aim | null, hot: number[]) {
    while (this.rings.length < hot.length) {
      const r = new T.Mesh(new T.RingGeometry(0.93, 1, 48), new T.MeshBasicMaterial({ color: '#fffaf0', transparent: true, opacity: 0.7, side: T.DoubleSide }))
      r.rotation.x = -Math.PI / 2
      this.rings.push(r)
      this.st.scene.add(r)
    }
    this.rings.forEach((r, i) => {
      const b = aim ? undefined : g.world.bodies.find((x) => x.id === hot[i] && !x.out)
      r.visible = !!b
      if (!b) return
      const s = b.r * K * (1.12 + Math.sin(this.clock * 4) * 0.04)
      r.scale.set(s, s, s)
      r.position.set(b.x * K, TOP + 0.012, b.y * K)
    })
  }
}
