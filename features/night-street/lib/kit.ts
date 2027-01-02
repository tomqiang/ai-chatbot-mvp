import * as THREE from 'three'

// 整条街的实心东西都拼进一个网格：颜色和灯光在建好的时候一次算进顶点里，
// 走路时不用再算光，几十盏灯也不会让平板发烫。
export interface Lamp {
  p: THREE.Vector3
  color: THREE.Color
  power: number
  reach: number
  zone: number // 0 是街上，别的数字是某家店里面
}

export interface Ambient {
  sky: THREE.Color
  ground: THREE.Color
  inside: THREE.Color
}

// 表面纹理，编号和 world.ts 着色器里的一致
export const MAT = { plain: 0, wood: 1, tile: 2, plaster: 3, metal: 4, roof: 5, brick: 6, stone: 7, leaf: 8 } as const
type Mat = keyof typeof MAT

interface Part {
  pos: Float32Array
  nor: Float32Array
  idx: ArrayLike<number>
  color: THREE.Color
  glow: number
  mat: number
  zone: number
  shade: number
}

export interface Look {
  glow?: number // 大于 0 就是自己发光
  mat?: Mat
  seg?: number
  rx?: number
  ry?: number
  rz?: number
  shade?: number
}

const tmpM = new THREE.Matrix4()
const tmpE = new THREE.Euler()
const tmpQ = new THREE.Quaternion()
const ONE = new THREE.Vector3(1, 1, 1)

export function seeded(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export class Kit {
  parts: Part[] = []
  lamps: Lamp[] = []
  halos: { p: THREE.Vector3; color: THREE.Color; size: number }[] = []
  zone = 0
  private stack: THREE.Matrix4[] = []
  m = new THREE.Matrix4()

  within(m: THREE.Matrix4, run: () => void) {
    this.stack.push(this.m.clone())
    this.m.multiply(m)
    run()
    this.m.copy(this.stack.pop()!)
  }

  at(x: number, y: number, z: number, ry: number, run: () => void) {
    this.within(new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z), run)
  }

  point(x: number, y: number, z: number) {
    return new THREE.Vector3(x, y, z).applyMatrix4(this.m)
  }

  add(geo: THREE.BufferGeometry, x: number, y: number, z: number, color: THREE.ColorRepresentation, look: Look = {}) {
    tmpQ.setFromEuler(tmpE.set(look.rx ?? 0, look.ry ?? 0, look.rz ?? 0))
    tmpM.compose(new THREE.Vector3(x, y, z), tmpQ, ONE).premultiply(this.m)
    const nm = new THREE.Matrix3().getNormalMatrix(tmpM)
    const p = geo.attributes.position
    const n = geo.attributes.normal
    const pos = new Float32Array(p.count * 3)
    const nor = new Float32Array(p.count * 3)
    const v = new THREE.Vector3()
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(tmpM).toArray(pos, i * 3)
      v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize().toArray(nor, i * 3)
    }
    const idx = geo.index ? geo.index.array : Uint32Array.from({ length: p.count }, (_, i) => i)
    this.parts.push({
      pos,
      nor,
      idx,
      color: new THREE.Color(color),
      glow: look.glow ?? 0,
      mat: MAT[look.mat ?? 'plain'],
      zone: this.zone,
      shade: look.shade ?? 1,
    })
  }

  // x、z 是中心，y 是底
  box(x: number, y: number, z: number, w: number, h: number, d: number, color: THREE.ColorRepresentation, look: Look = {}) {
    const s = look.seg ?? 0.55
    const n = (len: number) => (look.glow ? 1 : Math.min(28, Math.max(1, Math.ceil(len / s))))
    this.add(new THREE.BoxGeometry(w, h, d, n(w), n(h), n(d)), x, y + h / 2, z, color, look)
  }

  tube(x: number, y: number, z: number, r: number, h: number, color: THREE.ColorRepresentation, look: Look & { r2?: number; n?: number } = {}) {
    const g = new THREE.CylinderGeometry(look.r2 ?? r, r, h, look.n ?? 10, Math.max(1, Math.ceil(h / 0.8)))
    this.add(g, x, y + h / 2, z, color, look)
  }

  ball(x: number, y: number, z: number, r: number, color: THREE.ColorRepresentation, look: Look & { sx?: number; sy?: number; sz?: number; n?: number } = {}) {
    const n = look.n ?? 10
    const g = new THREE.SphereGeometry(r, n, Math.max(6, Math.round(n * 0.7)))
    g.scale(look.sx ?? 1, look.sy ?? 1, look.sz ?? 1)
    g.computeVertexNormals()
    this.add(g, x, y, z, color, look)
  }

  // 两点之间的细杆或电线，sag 是下垂多少
  wire(a: THREE.Vector3, b: THREE.Vector3, r: number, color: THREE.ColorRepresentation, sag = 0) {
    const mid = a.clone().lerp(b, 0.5)
    mid.y -= sag * 2
    const path = new THREE.QuadraticBezierCurve3(a, mid, b)
    this.add(new THREE.TubeGeometry(path, sag ? 12 : 1, r, 4), 0, 0, 0, color)
  }

  lamp(x: number, y: number, z: number, color: THREE.ColorRepresentation, power: number, reach: number, halo = 0) {
    const p = this.point(x, y, z)
    const c = new THREE.Color(color)
    this.lamps.push({ p, color: c, power, reach, zone: this.zone })
    if (halo) this.halos.push({ p: p.clone(), color: c.clone(), size: halo })
  }

  halo(x: number, y: number, z: number, color: THREE.ColorRepresentation, size: number) {
    this.halos.push({ p: this.point(x, y, z), color: new THREE.Color(color), size })
  }
}

// 某个位置、朝向的光，走动的猫也用它
export function lightAt(p: THREE.Vector3, n: THREE.Vector3, zone: number, lamps: Lamp[], ambient: Ambient, out: THREE.Color) {
  const up = n.y * 0.5 + 0.5
  if (zone) out.copy(ambient.inside)
  else out.copy(ambient.ground).lerp(ambient.sky, up)
  for (const l of lamps) {
    if (l.zone !== zone) continue
    const dx = l.p.x - p.x
    const dy = l.p.y - p.y
    const dz = l.p.z - p.z
    const d2 = dx * dx + dy * dy + dz * dz
    const r2 = l.reach * l.reach
    if (d2 > r2) continue
    const d = Math.sqrt(d2) || 0.001
    // 稍微包一点到背面，灯笼光看起来才软
    const face = ((n.x * dx + n.y * dy + n.z * dz) / d) * 0.78 + 0.22
    if (face <= 0) continue
    const edge = 1 - d2 / r2
    const e = (l.power * face * edge * edge) / (0.35 + d2)
    out.r += l.color.r * e
    out.g += l.color.g * e
    out.b += l.color.b * e
  }
  // 离灯太近的地方收一收，不然墙会白成一片
  const top = Math.max(out.r, out.g, out.b)
  return out.multiplyScalar(1 / (1 + top * 0.42))
}

export function bake(parts: Part[], lamps: Lamp[], ambient: Ambient) {
  let verts = 0
  let tris = 0
  for (const p of parts) {
    verts += p.pos.length / 3
    tris += p.idx.length
  }
  const pos = new Float32Array(verts * 3)
  const nor = new Float32Array(verts * 3)
  const col = new Float32Array(verts * 3)
  const mat = new Float32Array(verts)
  const idx = new Uint32Array(tris)
  const v = new THREE.Vector3()
  const n = new THREE.Vector3()
  const e = new THREE.Color()
  const box = new THREE.Box3()
  const ball = new THREE.Sphere()
  let o = 0
  let t = 0
  for (const part of parts) {
    const count = part.pos.length / 3
    pos.set(part.pos, o * 3)
    nor.set(part.nor, o * 3)
    let near: Lamp[] = []
    if (!part.glow) {
      box.setFromArray(part.pos as unknown as number[]).getBoundingSphere(ball)
      near = lamps.filter((l) => l.zone === part.zone && l.p.distanceTo(ball.center) < l.reach + ball.radius)
    }
    for (let i = 0; i < count; i++) {
      mat[o + i] = part.glow ? -1 : part.mat
      if (part.glow) {
        col[(o + i) * 3] = part.color.r * part.glow
        col[(o + i) * 3 + 1] = part.color.g * part.glow
        col[(o + i) * 3 + 2] = part.color.b * part.glow
        continue
      }
      v.fromArray(part.pos, i * 3)
      n.fromArray(part.nor, i * 3)
      lightAt(v, n, part.zone, near, ambient, e)
      // 贴近地面的地方暗一点
      const low = part.zone ? 1 : 0.6 + 0.4 * Math.min(1, Math.max(0, v.y) / 0.5)
      const k = low * part.shade
      col[(o + i) * 3] = part.color.r * e.r * k
      col[(o + i) * 3 + 1] = part.color.g * e.g * k
      col[(o + i) * 3 + 2] = part.color.b * e.b * k
    }
    for (let i = 0; i < part.idx.length; i++) idx[t + i] = part.idx[i] + o
    o += count
    t += part.idx.length
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  g.setAttribute('mat', new THREE.BufferAttribute(mat, 1))
  g.setIndex(new THREE.BufferAttribute(idx, 1))
  g.computeBoundingSphere()
  return g
}
