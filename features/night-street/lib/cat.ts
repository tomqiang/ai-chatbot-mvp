import * as THREE from 'three'
import { bake, Kit, lightAt, type Ambient, type Lamp } from './kit'

const EVEN: Ambient = { sky: new THREE.Color(1, 1, 1), ground: new THREE.Color(0.55, 0.55, 0.6), inside: new THREE.Color(1, 1, 1) }
const FUR = '#2c2826'
const PALE = '#efe6da'

function part(material: THREE.Material, draw: (k: Kit) => void) {
  const k = new Kit()
  draw(k)
  return new THREE.Mesh(bake(k.parts, [], EVEN), material)
}

function face(k: Kit, y: number, z: number) {
  k.ball(0, y, z, 0.1, FUR, { n: 14, sx: 1.08 })
  for (const a of [-0.06, 0.06]) {
    k.add(new THREE.ConeGeometry(0.038, 0.085, 4), a, y + 0.105, z - 0.01, FUR)
    k.ball(a * 0.68, y + 0.015, z + 0.088, 0.017, '#ffe27a', { glow: 1.5, n: 6 })
  }
  k.ball(0, y - 0.03, z + 0.085, 0.034, PALE, { n: 8, sy: 0.75 })
}

// 街上的黑猫：坐着等你，你走近了它就往前带路
export class Cat {
  group = new THREE.Group()
  speed = 1.7
  private sit: THREE.Mesh
  private walk = new THREE.Group()
  private legs: THREE.Mesh[]
  private tail: THREE.Mesh
  private tint: THREE.Color
  private goal: THREE.Vector2 | null = null
  private step = 0
  private face = 0

  constructor(material: () => THREE.ShaderMaterial, private lamps: Lamp[], private ambient: Ambient) {
    const m = material()
    this.tint = m.uniforms.uTint.value
    this.sit = part(m, (k) => {
      k.ball(0, 0.17, 0, 0.13, FUR, { sy: 1.25, sz: 1.1, n: 12 })
      face(k, 0.38, 0.06)
      k.ball(0, 0.25, 0.1, 0.065, PALE, { n: 8, sy: 1.15, sz: 0.55 })
      for (const a of [-0.055, 0.055]) {
        k.tube(a, 0.02, 0.12, 0.028, 0.16, FUR, { n: 7 })
        k.ball(a, 0.025, 0.14, 0.035, PALE, { n: 7, sy: 0.7 })
      }
      const t = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0.05, 0.05, -0.12), new THREE.Vector3(0.34, 0.02, -0.14), new THREE.Vector3(0.28, 0.16, 0.04))
      k.add(new THREE.TubeGeometry(t, 8, 0.025, 6), 0, 0, 0, FUR)
    })
    this.walk.add(
      part(m, (k) => {
        k.ball(0, 0.24, 0, 0.1, FUR, { sz: 2, n: 12 })
        k.ball(0, 0.2, 0.15, 0.06, PALE, { n: 8 })
        face(k, 0.35, 0.24)
      }),
    )
    this.legs = [[-0.055, 0.14], [0.055, 0.14], [-0.055, -0.13], [0.055, -0.13]].map(([x, z]) => {
      const leg = part(m, (k) => {
        k.tube(0, -0.19, 0, 0.022, 0.2, FUR, { r2: 0.03, n: 7 })
        k.ball(0, -0.185, 0.015, 0.03, PALE, { n: 7, sy: 0.6 })
      })
      leg.position.set(x, 0.21, z)
      return leg
    })
    this.tail = part(m, (k) => {
      const t = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0.1, -0.2), new THREE.Vector3(0, 0.34, -0.12))
      k.add(new THREE.TubeGeometry(t, 8, 0.022, 6), 0, 0, 0, FUR)
    })
    this.tail.position.set(0, 0.28, -0.18)
    this.walk.add(...this.legs, this.tail)
    this.group.add(this.sit, this.walk)
    this.walk.visible = false
    this.group.position.set(0.75, 0, -4.6)
  }

  get position() {
    return this.group.position
  }

  get moving() {
    return this.goal !== null
  }

  goTo(x: number, z: number) {
    this.goal = new THREE.Vector2(x, z)
  }

  update(dt: number, time: number, look: THREE.Vector3) {
    const p = this.group.position
    if (this.goal) {
      const dx = this.goal.x - p.x
      const dz = this.goal.y - p.z
      const d = Math.hypot(dx, dz)
      if (d < 0.06) this.goal = null
      else {
        const go = Math.min(d, this.speed * dt)
        p.x += (dx / d) * go
        p.z += (dz / d) * go
        this.step += go * 11
        this.face = Math.atan2(dx, dz)
      }
    } else this.face = Math.atan2(look.x - p.x, look.z - p.z)
    const turn = Math.atan2(Math.sin(this.face - this.group.rotation.y), Math.cos(this.face - this.group.rotation.y))
    this.group.rotation.y += turn * Math.min(1, dt * (this.goal ? 9 : 3))
    this.walk.visible = !!this.goal
    this.sit.visible = !this.goal
    this.legs.forEach((l, i) => (l.rotation.x = Math.sin(this.step + (i === 0 || i === 3 ? 0 : Math.PI)) * 0.6))
    this.walk.position.y = Math.abs(Math.sin(this.step)) * 0.012
    this.tail.rotation.z = Math.sin(time * 2.4) * 0.16
    this.sit.scale.y = 1 + Math.sin(time * 1.9) * 0.012
    lightAt(new THREE.Vector3(p.x, 0.3, p.z), new THREE.Vector3(0, 0.7, 0.7), 0, this.lamps, this.ambient, this.tint)
    this.tint.multiplyScalar(1.15).addScalar(0.05)
  }

  hitBox(out: THREE.Box3) {
    const p = this.group.position
    return out.set(new THREE.Vector3(p.x - 0.28, 0, p.z - 0.28), new THREE.Vector3(p.x + 0.28, 0.62, p.z + 0.28))
  }
}

export function buildTrain(material: THREE.ShaderMaterial) {
  material.uniforms.uTint.value.set(0.16, 0.2, 0.28)
  const train = part(material, (k) => {
    for (let c = 0; c < 4; c++) {
      const x = c * 9.4 - 14
      k.box(x, 0, 0, 9, 2.5, 2.5, '#c9d2d4')
      k.box(x, 2.5, 0, 8.8, 0.22, 2.2, '#8d979b')
      for (const z of [1.26, -1.26]) {
        k.box(x, 0.42, z, 9, 0.24, 0.02, '#e07a3c', { glow: 0.35 })
        for (let i = 0; i < 6; i++) k.box(x - 3.6 + i * 1.44, 1.1, z, i % 2 ? 1.1 : 0.72, 0.95, 0.02, '#fff0cc', { glow: 1.35 })
      }
    }
  })
  train.position.set(0, 5.3, -42.5)
  train.frustumCulled = false
  return train
}
