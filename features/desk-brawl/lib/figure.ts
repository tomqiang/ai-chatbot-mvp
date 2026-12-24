// 两个软陶小人：擦擦（套着红纸套的橡皮）和墨团（一滴蓝墨水）。动作全是算出来的，没有动画文件。

import * as T from 'three'
import { ball, box, clay, COLORS, face, faceTexture, type Mood } from '@/features/desk-clay/clay'
import { type Fighter, type Side } from './game'

type P = [number, number, number] // 往前、往上、往镜头

const UP = new T.Vector3(0, 1, 0)

class Limb {
  private a: T.Mesh
  private b: T.Mesh
  private knee: T.Mesh
  readonly end: T.Mesh
  constructor(root: T.Object3D, r: number, color: string, end: T.Mesh) {
    const seg = () => {
      const m = new T.Mesh(new T.CylinderGeometry(r, r, 1, 12), clay(color))
      m.castShadow = true
      root.add(m)
      return m
    }
    this.a = seg()
    this.b = seg()
    this.knee = ball(r * 1.02, color)
    this.end = end
    root.add(this.knee, end)
  }
  private static lay(m: T.Mesh, p: T.Vector3, q: T.Vector3) {
    const d = q.clone().sub(p)
    const l = Math.max(0.001, d.length())
    m.position.copy(p).addScaledVector(d, 0.5)
    m.scale.set(1, l, 1)
    m.quaternion.setFromUnitVectors(UP, d.divideScalar(l))
  }
  set(p: T.Vector3, k: T.Vector3, q: T.Vector3) {
    Limb.lay(this.a, p, k)
    Limb.lay(this.b, k, q)
    this.knee.position.copy(k)
    this.end.position.copy(q)
  }
}

export class Figure {
  readonly root = new T.Group() // 脚底
  private body = new T.Group()
  private arms: Limb[]
  private legs: Limb[]
  private face: T.Mesh<T.PlaneGeometry, T.MeshStandardMaterial>
  private turn = 0
  private spin = 0
  private stride = 0
  private squash = 0
  private lastX = 0
  private clock = 0
  readonly side: Side

  constructor(side: Side) {
    this.side = side
    const col = side === 0 ? COLORS.red : COLORS.blue
    const dark = side === 0 ? '#b94a37' : '#24689c'
    if (side === 0) {
      const b = box(0.64, 0.76, 0.42, 0.17, COLORS.cream)
      const s = box(0.69, 0.42, 0.47, 0.09, COLORS.red)
      s.position.y = -0.19
      const stripe = box(0.695, 0.05, 0.475, 0.02, '#fff6ea')
      stripe.position.y = -0.3
      this.body.add(b, s, stripe)
      this.face = face(0.42)
      this.face.position.set(0, 0.17, 0.222)
    } else {
      const pts: T.Vector2[] = []
      for (let i = 0; i <= 30; i++) {
        const t = (i / 30) * Math.PI
        const top = Math.max(0, Math.cos(t))
        pts.push(new T.Vector2(Math.max(0, Math.sin(t)) * 0.38 * (1 - 0.42 * top ** 1.5), Math.cos(t) * 0.36 + 0.24 * top ** 3))
      }
      const m = new T.Mesh(new T.LatheGeometry(pts, 40), clay(COLORS.blue, { rough: 0.34 }))
      m.castShadow = m.receiveShadow = true
      // 尖尖歪一点
      const g = m.geometry.getAttribute('position') as T.BufferAttribute
      for (let i = 0; i < g.count; i++) {
        const y = g.getY(i)
        if (y > 0.2) g.setX(i, g.getX(i) - (y - 0.2) ** 1.6 * 0.42)
      }
      m.geometry.computeVertexNormals()
      m.scale.z = 0.86
      this.body.add(m)
      const patch = new T.Mesh(new T.SphereGeometry(0.25, 28, 18), clay('#d8efff', { rough: 0.6 }))
      patch.scale.set(1, 0.86, 0.34)
      patch.position.set(0, -0.03, 0.268)
      this.body.add(patch)
      this.face = face(0.36)
      this.face.position.set(0, -0.035, 0.36)
    }
    this.body.add(this.face)
    this.root.scale.setScalar(1.24) // 小屏幕上看得清
    this.root.add(this.body)
    const hand = () => ball(0.1, side === 0 ? COLORS.cream : '#7cc4f4')
    const shoe = () => {
      const m = ball(0.1, dark)
      m.scale.set(1.4, 0.82, 1.05)
      return m
    }
    this.arms = [0, 1].map(() => new Limb(this.root, 0.052, col, hand()))
    this.legs = [0, 1].map(() => new Limb(this.root, 0.058, col, shoe()))
  }

  bump(k: number) {
    this.squash = Math.max(this.squash, k)
  }

  // m 是规则里的小人，(x, y) 是补间后的位置（three 的单位）
  pose(m: Fighter, x: number, y: number, dt: number, mood: Mood | null, cheer: boolean) {
    this.clock += dt
    const c = this.clock
    this.root.position.set(x, y, 0)
    const f = m.face
    this.turn += (f * 0.62 - this.turn) * Math.min(1, dt * 16)
    this.stride += Math.abs(x - this.lastX) * 5.4
    this.lastX = x
    this.squash *= Math.exp(-9 * dt)
    const air = m.ground < 0
    const speed = Math.min(1, Math.abs(m.vx) / 5)
    const run = !air && speed > 0.12 && m.move !== 'stun'
    const s = Math.sin(this.stride)
    const co = Math.cos(this.stride)

    let lean = 0 // 往前倾
    let high = 0.62 // 身体中心离地
    let hands: [P, P] = [
      [0.12, 0.42, 0.3],
      [0.04, 0.42, -0.3],
    ]
    let feet: [P, P] = [
      [0.1, 0.07, 0.13],
      [-0.1, 0.07, -0.13],
    ]
    let look: Mood = 'calm'

    if (run) {
      lean = 0.2 * speed
      high += Math.abs(co) * 0.05
      feet = [
        [s * 0.32, 0.07 + Math.max(0, co) * 0.2, 0.13],
        [-s * 0.32, 0.07 + Math.max(0, -co) * 0.2, -0.13],
      ]
      hands = [
        [-s * 0.3 + 0.05, 0.52, 0.32],
        [s * 0.3 + 0.05, 0.52, -0.32],
      ]
    } else if (air) {
      const up = m.vy < 0
      feet = up
        ? [
            [0.18, 0.14, 0.12],
            [-0.2, -0.02, -0.12],
          ]
        : [
            [0.22, 0.02, 0.14],
            [-0.12, 0.12, -0.14],
          ]
      const flap = up ? 0 : Math.sin(c * 26) * 0.1
      hands = [
        [-0.24, up ? 0.94 : 0.98 + flap, 0.42],
        [0.28, up ? 0.9 : 0.98 - flap, -0.42],
      ]
      lean = Math.max(-0.2, Math.min(0.25, (m.vx * f) / 30))
    } else {
      high += Math.sin(c * 4 + this.side) * 0.012
    }

    if (m.move === 'wind') {
      const k = m.power
      look = 'keen'
      lean = -0.16 - k * 0.2
      high -= 0.05 + k * 0.06
      const j = k * 0.02 * Math.sin(c * 70)
      hands = [
        [-0.12 - k * 0.14 + j, 0.6, 0.38],
        [-0.12 - k * 0.14 - j, 0.6, -0.34],
      ]
    } else if (m.move === 'push') {
      look = 'keen'
      lean = 0.42
      hands = [
        [0.82, 0.68, 0.16],
        [0.82, 0.58, -0.16],
      ]
      feet = [
        [0.2, 0.07, 0.12],
        [-0.42, 0.09, -0.12],
      ]
    } else if (m.move === 'rest') {
      const k = Math.max(0, 1 - m.t / 12)
      lean = 0.42 * k
      hands = [
        [0.2 + 0.6 * k, 0.5 + 0.16 * k, 0.24],
        [0.1 + 0.7 * k, 0.5 + 0.08 * k, -0.24],
      ]
    } else if (m.move === 'stun') {
      look = 'ouch'
      hands = [
        [-0.4 + Math.sin(c * 24) * 0.1, 0.9, 0.36],
        [0.36, 0.86 + Math.cos(c * 21) * 0.1, -0.36],
      ]
      feet = [
        [0.34, 0.12 + Math.sin(c * 20) * 0.1, 0.16],
        [-0.3, 0.06 - Math.sin(c * 20) * 0.1, -0.16],
      ]
    } else if (m.move === 'hang') {
      look = 'worry'
      high = 0.4
      const sway = Math.sin(c * 7) * 0.08
      hands = [
        [0.27, 0.86, 0.2],
        [0.27, 0.86, -0.12],
      ]
      feet = [
        [sway, -0.22, 0.12],
        [-sway - 0.05, -0.16, -0.12],
      ]
    } else if (cheer) {
      look = 'happy'
      const hop = Math.abs(Math.sin(c * 7))
      this.root.position.y += hop * 0.16
      hands = [
        [-0.36, 1.08 + hop * 0.08, 0.34],
        [0.38, 1.08 + hop * 0.08, -0.3],
      ]
    }

    // 飞出去时打着转
    const wild = m.move === 'stun' && Math.abs(m.vx) + Math.abs(m.vy) > 9
    this.spin = wild ? this.spin - f * -1 * dt * 11 : this.spin * Math.exp(-14 * dt)
    const q = this.squash * Math.cos(c * 32) * 0.3
    const stretch = air && m.move === 'free' ? Math.min(0.1, Math.abs(m.vy) * 0.006) : 0

    const tilt = -f * lean
    const b = this.body
    b.position.set(f * lean * 0.12, high, 0)
    b.rotation.set(0, this.turn, tilt + this.spin, 'ZYX')
    b.scale.set(1 + q * 0.6 - stretch * 0.5, 1 - q + stretch, 1 + q * 0.6 - stretch * 0.5)

    const cos = Math.cos(tilt + this.spin)
    const sin = Math.sin(tilt + this.spin)
    const at = (bx: number, by: number, bz: number) => new T.Vector3(b.position.x + bx * cos - by * sin, b.position.y + bx * sin + by * cos, bz)
    const world = (p: P) => new T.Vector3(p[0] * f, p[1], p[2])
    const bend = (p: T.Vector3, q2: T.Vector3, out: number, up: number) => p.clone().add(q2).multiplyScalar(0.5).add(new T.Vector3(out * f, up, 0))
    const rx = Math.cos(this.turn)
    const rz = -Math.sin(this.turn)
    const wide = this.side === 0 ? 0.31 : 0.33
    const free = wild ? 1 : 0
    this.arms.forEach((l, i) => {
      // 第 0 只是靠镜头的手
      const n = i === 0 ? (rz > 0 ? 1 : -1) : rz > 0 ? -1 : 1
      const p = at(rx * wide * n, 0.02, rz * wide * n + (i === 0 ? 0.05 : -0.05))
      const e = free ? at(hands[i][0] * f, hands[i][1] - high, hands[i][2]) : world(hands[i])
      l.set(p, bend(p, e, m.move === 'push' ? 0 : -0.09, -0.04), e)
    })
    this.legs.forEach((l, i) => {
      const z = i === 0 ? 0.1 : -0.1
      const p = at((i === 0 ? 0.1 : -0.1) * rx, -0.3, z)
      const e = free ? at(feet[i][0] * f, feet[i][1] - high, feet[i][2]) : world(feet[i])
      l.set(p, bend(p, e, 0.07, 0.02), e)
      l.end.rotation.z = free ? this.spin : 0
      l.end.position.x += f * 0.04
    })
    if (look === 'calm' && (c + this.side * 1.9) % 3.7 < 0.12) look = 'blink'
    if (look === 'calm' && m.shaky > 80) look = 'worry'
    const map = faceTexture(mood ?? look)
    if (this.face.material.map !== map) this.face.material.map = map
  }
}
