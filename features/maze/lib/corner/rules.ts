// 《拐角有人》的规则。小偷看得见整栋房子，要拿到宝石再从门口溜出去；守卫只有一支手电。
// 跑起来快，但有脚步声；轻轻走没声音，但是慢。

import { DX, DY, type Dir } from '../types'
import { free, type House } from './map'

export const ROUND = 80 // 一局几秒
export const GRAB = 0.55 // 站在宝石上多久才拿到手
export const SPEED = { thief: { walk: 2.5, run: 3.8 }, guard: { walk: 2.9, run: 4.1 } }
export const BEAM = { walk: 6.5, run: 4.6, half: 0.5 } // 手电照多远、多宽（弧度的一半）
export const SMOKE = { r: 2.3, time: 4.5 }
export const HEAR = 11 // 多远以内听得见脚步

export interface Mover {
  at: number
  to: number
  t: number // 从 at 走到 to 的几分之几
  dir: Dir
  look: number // 手电现在指的角度，慢慢转过去
  running: boolean
  moving: boolean
}

export const angle = (d: Dir) => Math.atan2(DY[d], DX[d])

export function newMover(at: number, dir: Dir): Mover {
  return { at, to: at, t: 0, dir, look: angle(dir), running: false, moving: false }
}

export function where(m: House, p: Mover): [number, number] {
  const x = p.at % m.w
  const y = Math.floor(p.at / m.w)
  return [x + 0.5 + ((p.to % m.w) - x) * p.t, y + 0.5 + (Math.floor(p.to / m.w) - y) * p.t]
}

// 按着哪个方向就往哪走；松手会走到格子中间停下。半路可以掉头。
export function move(m: House, p: Mover, dirs: Dir[], run: boolean, speed: { walk: number; run: number }, dt: number, slow = 1) {
  let left = (run ? speed.run : speed.walk) * slow * dt
  p.running = run
  p.moving = false
  if (p.at !== p.to && dirs[0] === (p.dir + 2) % 4) {
    ;[p.at, p.to] = [p.to, p.at]
    p.t = 1 - p.t
    p.dir = dirs[0]
  }
  for (let guard = 0; guard < 4 && left > 0; guard++) {
    if (p.at === p.to) {
      const d = dirs.find((k) => free(m, p.at, k) !== null)
      if (d === undefined) {
        // 走不动也能转头照一照
        if (dirs.length) p.dir = dirs[0]
        break
      }
      p.dir = d
      p.to = free(m, p.at, d)!
      p.t = 0
    }
    p.moving = true
    const step = Math.min(left, 1 - p.t)
    p.t += step
    left -= step
    if (p.t >= 0.9999) {
      p.at = p.to
      p.t = 0
    }
  }
  if (!p.moving) p.running = false
  const want = angle(p.dir)
  const turn = Math.atan2(Math.sin(want - p.look), Math.cos(want - p.look))
  p.look += turn * Math.min(1, dt * 11)
}

// 两点之间有没有墙挡着。
export function clear(m: House, ax: number, ay: number, bx: number, by: number): boolean {
  const n = Math.ceil(Math.hypot(bx - ax, by - ay) * 10)
  for (let i = 1; i < n; i++) {
    const x = Math.floor(ax + ((bx - ax) * i) / n)
    const y = Math.floor(ay + ((by - ay) * i) / n)
    if (m.wall[y * m.w + x]) return false
  }
  return true
}

export interface Smoke {
  x: number
  y: number
  left: number
}

// 这条线有没有穿过烟雾。
function smoky(s: Smoke | null, ax: number, ay: number, bx: number, by: number): boolean {
  if (!s) return false
  const [dx, dy] = [bx - ax, by - ay]
  const k = Math.max(0, Math.min(1, ((s.x - ax) * dx + (s.y - ay) * dy) / (dx * dx + dy * dy || 1)))
  return Math.hypot(ax + dx * k - s.x, ay + dy * k - s.y) < SMOKE.r * 0.85
}

// 守卫看不看得见小偷：在手电里，或者就在身边。
export function spotted(m: House, guard: Mover, thief: Mover, smoke: Smoke | null): boolean {
  const [gx, gy] = where(m, guard)
  const [tx, ty] = where(m, thief)
  const d = Math.hypot(tx - gx, ty - gy)
  if (d > BEAM.walk || !clear(m, gx, gy, tx, ty)) return false
  if (d < 1.1) return true
  if (smoky(smoke, gx, gy, tx, ty)) return false
  if (d < 1.6) return true
  if (d > (guard.running ? BEAM.run : BEAM.walk)) return false
  const off = Math.atan2(ty - gy, tx - gx) - guard.look
  return Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) < BEAM.half
}

export function touching(m: House, guard: Mover, thief: Mover): boolean {
  const [gx, gy] = where(m, guard)
  const [tx, ty] = where(m, thief)
  return Math.hypot(tx - gx, ty - gy) < 0.62 && clear(m, gx, gy, tx, ty)
}

// 小偷看不看得见守卫：没有墙挡着，或者离得很近。
export function seen(m: House, thief: Mover, guard: Mover): boolean {
  const [gx, gy] = where(m, guard)
  const [tx, ty] = where(m, thief)
  return Math.hypot(tx - gx, ty - gy) < 2.2 || clear(m, tx, ty, gx, gy)
}

export function inSmoke(m: House, p: Mover, s: Smoke | null): boolean {
  if (!s) return false
  const [x, y] = where(m, p)
  return Math.hypot(x - s.x, y - s.y) < SMOKE.r
}
