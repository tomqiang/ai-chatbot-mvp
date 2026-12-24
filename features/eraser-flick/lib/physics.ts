// 课桌上的物理：俯视的凸多边形，互相撞、在桌面上摩擦、滑出桌边就掉。
//
// 两台设备各算各的，结果必须一模一样，所以这里只用加减乘除和开方
// （这些在每个浏览器里结果都相同）。不要用 Math.sin / cos / pow：
// Chrome 和 Safari 的最后几位可能不一样，撞几下就差很远。

export type Out = 'fell' | 'covered' | 'hole'

export interface Body {
  id: number
  side: 0 | 1 | -1 // -1 是桌上的文具
  kind: string
  pts: number[][] // 以重心为原点的顶点，顺时针（屏幕坐标）
  r: number // 离重心最远的顶点有多远
  im: number // 质量的倒数，0 表示固定在桌上
  ii: number // 转动惯量的倒数
  grip: number // 摩擦倍数
  x: number
  y: number
  c: number // 朝向：cos、sin
  s: number
  vx: number
  vy: number
  w: number
  z: number // 离桌面多高，挑弹时大于 0
  vz: number
  out: Out | null
}

export interface Rect {
  x: number // 半宽
  y: number // 半高
}

export interface World {
  bodies: Body[]
  desk: Rect
  holes: { x: number; y: number; r: number }[]
  slick: number // 桌面多滑，1 是普通
}

export interface Hit {
  a: number
  b: number
  x: number
  y: number
  power: number
}

export interface StepEvents {
  hits: Hit[]
  outs: { id: number; how: Out; by: number }[]
  lands: number[]
}

const SUB = 4
const DT = 1 / 60 / SUB
const SLIDE = 900 // 摩擦带来的减速
const SPIN = 13 // 摩擦带来的转动减速
const GRAVITY = 2600
const BOUNCE = 0.35
const RUB = 0.25
export const COVER = 0.35 // 压住对方多大比例算盖住

export function boxPoints(w: number, h: number): number[][] {
  return [
    [-w / 2, -h / 2],
    [w / 2, -h / 2],
    [w / 2, h / 2],
    [-w / 2, h / 2],
  ]
}

export function makeBody(b: Pick<Body, 'id' | 'side' | 'kind' | 'pts' | 'x' | 'y'> & Partial<Body> & { mass: number }): Body {
  let far = 0
  for (const [x, y] of b.pts) far = Math.max(far, x * x + y * y)
  const { mass, ...rest } = b
  return {
    c: 1,
    s: 0,
    vx: 0,
    vy: 0,
    w: 0,
    z: 0,
    vz: 0,
    grip: 1,
    out: null,
    r: Math.sqrt(far),
    im: mass > 0 ? 1 / mass : 0,
    ii: mass > 0 ? 1 / (mass * far * 0.62) : 0,
    ...rest,
  }
}

export function worldPoints(b: Body): number[][] {
  return b.pts.map(([x, y]) => [b.x + x * b.c - y * b.s, b.y + x * b.s + y * b.c])
}

interface Contact {
  a: Body
  b: Body
  nx: number // 从 a 指向 b
  ny: number
  depth: number
  pts: number[][]
}

// a 的每条边往外看，b 最多陷进来多少。返回陷得最浅的那条边。
function bestFace(p: number[][], q: number[][]): { depth: number; i: number; nx: number; ny: number } | null {
  let best = { depth: Infinity, i: 0, nx: 0, ny: 0 }
  for (let i = 0; i < p.length; i++) {
    const [x1, y1] = p[i]
    const [x2, y2] = p[(i + 1) % p.length]
    const ex = x2 - x1
    const ey = y2 - y1
    const l = Math.sqrt(ex * ex + ey * ey)
    const nx = ey / l
    const ny = -ex / l
    let min = Infinity
    for (const [x, y] of q) min = Math.min(min, (x - x1) * nx + (y - y1) * ny)
    if (min >= 0) return null
    if (-min < best.depth) best = { depth: -min, i, nx, ny }
  }
  return best
}

function clip(seg: number[][], nx: number, ny: number, off: number): number[][] {
  const d0 = seg[0][0] * nx + seg[0][1] * ny - off
  const d1 = seg[1][0] * nx + seg[1][1] * ny - off
  const out: number[][] = []
  if (d0 <= 0) out.push(seg[0])
  if (d1 <= 0) out.push(seg[1])
  if (d0 * d1 < 0) {
    const t = d0 / (d0 - d1)
    out.push([seg[0][0] + (seg[1][0] - seg[0][0]) * t, seg[0][1] + (seg[1][1] - seg[0][1]) * t])
  }
  return out
}

function touch(a: Body, b: Body): Contact | null {
  const p = worldPoints(a)
  const q = worldPoints(b)
  const f = bestFace(p, q)
  if (!f) return null
  const g = bestFace(q, p)
  if (!g) return null
  const swap = g.depth < f.depth - 0.01
  const r = swap ? g : f
  const ref = swap ? q : p
  const inc = swap ? p : q
  // 对面那块里最正对着这条边的边
  let k = 0
  let low = Infinity
  for (let i = 0; i < inc.length; i++) {
    const [x1, y1] = inc[i]
    const [x2, y2] = inc[(i + 1) % inc.length]
    const ex = x2 - x1
    const ey = y2 - y1
    const d = (ey * r.nx - ex * r.ny) / Math.sqrt(ex * ex + ey * ey)
    if (d < low) {
      low = d
      k = i
    }
  }
  const A = ref[r.i]
  const B = ref[(r.i + 1) % ref.length]
  const tx = -r.ny
  const ty = r.nx
  let seg = [inc[k], inc[(k + 1) % inc.length]]
  const ta = A[0] * tx + A[1] * ty
  const tb = B[0] * tx + B[1] * ty
  seg = clip(seg, tx, ty, Math.max(ta, tb))
  if (seg.length < 2) return null
  seg = clip(seg, -tx, -ty, -Math.min(ta, tb))
  const pts = seg.filter(([x, y]) => (x - A[0]) * r.nx + (y - A[1]) * r.ny <= 0)
  if (!pts.length) return null
  const sign = swap ? -1 : 1
  return { a, b, nx: r.nx * sign, ny: r.ny * sign, depth: r.depth, pts }
}

function push(c: Contact, hits: Hit[]) {
  const { a, b, nx, ny } = c
  const total = a.im + b.im
  if (total === 0) return
  // 先把陷进去的部分分开
  const fix = (Math.max(c.depth - 0.4, 0) * 0.55) / total
  a.x -= nx * fix * a.im
  a.y -= ny * fix * a.im
  b.x += nx * fix * b.im
  b.y += ny * fix * b.im
  let hard = 0
  for (let k = 0; k < 3; k++) {
    for (const [px, py] of c.pts) {
      const ax = px - a.x
      const ay = py - a.y
      const bx = px - b.x
      const by = py - b.y
      const vx = b.vx - b.w * by - (a.vx - a.w * ay)
      const vy = b.vy + b.w * bx - (a.vy + a.w * ax)
      const vn = vx * nx + vy * ny
      if (vn >= 0) continue
      const an = ax * ny - ay * nx
      const bn = bx * ny - by * nx
      const j = (-(1 + (vn < -60 ? BOUNCE : 0)) * vn) / ((total + an * an * a.ii + bn * bn * b.ii) * (k === 0 ? c.pts.length : 1))
      if (k === 0) hard = Math.max(hard, -vn)
      const tx = -ny
      const ty = nx
      const at = ax * ty - ay * tx
      const bt = bx * ty - by * tx
      let f = -(vx * tx + vy * ty) / (total + at * at * a.ii + bt * bt * b.ii)
      f = Math.max(-j * RUB, Math.min(j * RUB, f))
      const jx = nx * j + tx * f
      const jy = ny * j + ty * f
      a.vx -= jx * a.im
      a.vy -= jy * a.im
      a.w -= (ax * jy - ay * jx) * a.ii
      b.vx += jx * b.im
      b.vy += jy * b.im
      b.w += (bx * jy - by * jx) * b.ii
    }
  }
  if (hard > 60) hits.push({ a: a.id, b: b.id, x: c.pts[0][0], y: c.pts[0][1], power: hard })
}

// 两个凸多边形重叠的面积
export function overlap(p: number[][], q: number[][]): number {
  let poly = p
  for (let i = 0; i < q.length && poly.length; i++) {
    const [x1, y1] = q[i]
    const [x2, y2] = q[(i + 1) % q.length]
    const nx = y2 - y1
    const ny = -(x2 - x1)
    const next: number[][] = []
    for (let k = 0; k < poly.length; k++) {
      const A = poly[k]
      const B = poly[(k + 1) % poly.length]
      const da = (A[0] - x1) * nx + (A[1] - y1) * ny
      const db = (B[0] - x1) * nx + (B[1] - y1) * ny
      if (da <= 0) next.push(A)
      if (da * db < 0) {
        const t = da / (da - db)
        next.push([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t])
      }
    }
    poly = next
  }
  return area(poly)
}

export function area(p: number[][]): number {
  let s = 0
  for (let i = 0; i < p.length; i++) {
    const [x1, y1] = p[i]
    const [x2, y2] = p[(i + 1) % p.length]
    s += x1 * y2 - x2 * y1
  }
  return Math.abs(s) / 2
}

function offDesk(w: World, b: Body): Out | null {
  if (b.x < -w.desk.x || b.x > w.desk.x || b.y < -w.desk.y || b.y > w.desk.y) return 'fell'
  for (const h of w.holes) {
    const dx = b.x - h.x
    const dy = b.y - h.y
    if (dx * dx + dy * dy < h.r * h.r) return 'hole'
  }
  return null
}

// 走一帧（1/60 秒）。直接改 w 里的东西。
export function step(w: World): StepEvents {
  const ev: StepEvents = { hits: [], outs: [], lands: [] }
  for (let n = 0; n < SUB; n++) {
    const live = w.bodies.filter((b) => !b.out)
    for (const b of live) {
      if (b.im === 0) continue
      b.x += b.vx * DT
      b.y += b.vy * DT
      // 小角度转动，再拉回单位长度，不用三角函数
      const da = b.w * DT
      const c = b.c - b.s * da
      const s = b.s + b.c * da
      const l = Math.sqrt(c * c + s * s)
      b.c = c / l
      b.s = s / l
      if (b.z > 0 || b.vz > 0) {
        b.vz -= GRAVITY * DT
        b.z += b.vz * DT
        if (b.z <= 0) {
          b.z = 0
          b.vz = 0
          b.vx *= 0.45
          b.vy *= 0.45
          land(w, b, live, ev)
        }
        continue
      }
      const v = Math.sqrt(b.vx * b.vx + b.vy * b.vy)
      const slow = SLIDE * b.grip * w.slick * DT
      if (v <= slow) b.vx = b.vy = 0
      else {
        b.vx -= (b.vx / v) * slow
        b.vy -= (b.vy / v) * slow
      }
      const spin = SPIN * b.grip * w.slick * DT
      b.w = b.w > spin ? b.w - spin : b.w < -spin ? b.w + spin : 0
    }
    for (let i = 0; i < live.length; i++)
      for (let k = i + 1; k < live.length; k++) {
        const a = live[i]
        const b = live[k]
        if (a.out || b.out || a.z > 0 || b.z > 0) continue
        if (a.im === 0 && b.im === 0) continue
        const gx = a.x - b.x
        const gy = a.y - b.y
        const reach = a.r + b.r
        if (gx * gx + gy * gy > reach * reach) continue
        const c = touch(a, b)
        if (c) push(c, ev.hits)
      }
    for (const b of live) {
      if (b.out || b.z > 0 || b.im === 0) continue
      const how = offDesk(w, b)
      if (how) {
        b.out = how
        ev.outs.push({ id: b.id, how, by: -1 })
      }
    }
  }
  return ev
}

function land(w: World, b: Body, live: Body[], ev: StepEvents) {
  ev.lands.push(b.id)
  if (offDesk(w, b)) return // 直接飞出桌子了
  const mine = worldPoints(b)
  for (const o of live) {
    if (o === b || o.out || o.side < 0 || o.side === b.side) continue
    const theirs = worldPoints(o)
    if (overlap(mine, theirs) >= COVER * area(theirs)) {
      o.out = 'covered'
      ev.outs.push({ id: o.id, how: 'covered', by: b.id })
    }
  }
}

export function still(w: World): boolean {
  return w.bodies.every((b) => b.out || (b.vx === 0 && b.vy === 0 && b.w === 0 && b.z === 0 && b.vz === 0))
}
