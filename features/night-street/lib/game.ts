import * as THREE from 'three'
import { accountKey } from '@/shared/lib/accountClient'
import { keep, kept } from '@/shared/lib/localKeep'
import { Sound } from './sound'
import type { Spot } from './street'
import { keepInside, START, viewpoint } from './walk'
import { QUALITY, World } from './world'

const EYE = 1.5
const WALK = 2.5

export interface Events {
  tap(word: string, spot: Spot | null): void
  close(): void
  lost(): void
}

const turnTo = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from))

// 一条街的主循环：手指、键盘、走路、猫、电车。界面在 NightStreet.tsx。
export class Game {
  world: World
  sound = new Sound()
  private renderer: THREE.WebGLRenderer
  private yaw = 0
  private pitch = 0.02
  private want: { yaw: number; pitch: number } | null = null
  private goal: { x: number; z: number } | null = null
  private pos = new THREE.Vector3(START.x, EYE, START.z)
  private vel = new THREE.Vector2()
  private stick = { x: 0, y: 0 }
  private keys = new Set<string>()
  private drag: { id: number; x: number; y: number; sx: number; sy: number; at: number; moved: boolean } | null = null
  private raf = 0
  private last = 0
  private clock = 0
  private walked = 0
  private nextTrain = 9
  private trainAt = -1
  private rainGoal = 1
  private leading: { x: number; z: number } | null = null
  private level: number
  private slow = { n: 0, sum: 0, skip: 40 }
  private before = 0 // 刚降过一档：降之前平均一帧多少毫秒
  private settled = false
  private calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  private off = new AbortController()
  private watch: ResizeObserver
  private live = false

  constructor(private canvas: HTMLCanvasElement, private on: Events) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' })
    this.renderer.toneMapping = THREE.NoToneMapping
    this.world = new World(this.renderer)
    const saved = kept<number>(accountKey('night-street-quality'))
    const touch = window.matchMedia('(pointer: coarse)').matches
    this.level = saved !== undefined && QUALITY[saved] ? saved : touch ? 1 : 0
    this.watch = new ResizeObserver(() => this.fit())
  }

  async load() {
    await this.world.init()
    if (this.off.signal.aborted) return
    this.fit()
    this.watch.observe(this.canvas)
    this.listen()
    this.live = true
    this.last = performance.now()
    this.raf = requestAnimationFrame(this.tick)
  }

  private fit() {
    const r = this.canvas.getBoundingClientRect()
    if (r.width < 2 || r.height < 2) return
    this.world.resize(r.width, r.height, QUALITY[this.level])
    this.slow = { n: 0, sum: 0, skip: 30 }
  }

  // ---------- 手指和键盘 ----------

  private listen() {
    const o = { signal: this.off.signal }
    const c = this.canvas
    c.addEventListener('pointerdown', (e) => {
      if (this.drag || e.button > 0) return
      c.setPointerCapture(e.pointerId)
      this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, at: performance.now(), moved: false }
    }, o)
    c.addEventListener('pointermove', (e) => {
      const d = this.drag
      if (!d || d.id !== e.pointerId) return
      if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 9) d.moved = true
      if (d.moved) {
        const k = 2.3 / Math.max(420, c.clientHeight)
        this.yaw += (e.clientX - d.x) * k
        this.pitch = Math.min(1.15, Math.max(-0.95, this.pitch + (e.clientY - d.y) * k))
        this.want = null
      }
      d.x = e.clientX
      d.y = e.clientY
    }, o)
    const up = (e: PointerEvent) => {
      const d = this.drag
      if (!d || d.id !== e.pointerId) return
      this.drag = null
      if (e.type === 'pointerup' && !d.moved && performance.now() - d.at < 600) this.press(e.clientX, e.clientY)
    }
    c.addEventListener('pointerup', up, o)
    c.addEventListener('pointercancel', up, o)
    c.addEventListener('webglcontextlost', (e) => {
      e.preventDefault()
      this.stop()
      this.on.lost()
    }, o)
    const typing = () => document.querySelector('dialog[open]') !== null || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? '')
    window.addEventListener('keydown', (e) => {
      if (typing() || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'Escape') return this.on.close()
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key
      if (!['w', 'a', 's', 'd', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(k)) return
      if (k.startsWith('Arrow')) e.preventDefault()
      this.keys.add(k)
      this.goal = null
    }, o)
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key), o)
    window.addEventListener('blur', () => this.keys.clear(), o)
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        cancelAnimationFrame(this.raf)
        this.keys.clear()
        this.sound.pause()
      } else if (this.live) {
        this.last = performance.now()
        this.slow.skip = 30
        cancelAnimationFrame(this.raf)
        this.raf = requestAnimationFrame(this.tick)
        this.sound.resume()
      }
    }, o)
  }

  setStick(x: number, y: number) {
    this.stick.x = x
    this.stick.y = y
    if (x || y) this.goal = null
  }

  // 点了一下：先看是不是点到了东西，再看是不是点了地面
  private press(px: number, py: number) {
    const r = this.canvas.getBoundingClientRect()
    const ray = new THREE.Raycaster()
    ray.setFromCamera(new THREE.Vector2(((px - r.left) / r.width) * 2 - 1, 1 - ((py - r.top) / r.height) * 2), this.world.camera)
    const at = new THREE.Vector3()
    const wall = ray.intersectObject(this.world.solid, false)[0]?.distance ?? Infinity
    const box = new THREE.Box3()
    if (ray.ray.intersectBox(this.world.cat.hitBox(box), at) && at.distanceTo(ray.ray.origin) < wall + 0.5) {
      this.want = this.aim(this.world.cat.position.clone().setY(0.35))
      this.on.tap('v-neko', null)
      return
    }
    let best: Spot | null = null
    let near = Infinity
    for (const s of this.world.street.spots) {
      // 远的东西看起来小，点的范围放大一点
      const grow = Math.min(0.25, 0.012 * s.p.distanceTo(ray.ray.origin))
      box.setFromCenterAndSize(s.p, s.size).expandByScalar(grow)
      const hit = ray.ray.intersectBox(box, at)
      if (!hit) continue
      const d = at.distanceTo(ray.ray.origin)
      if (d < near && d < wall + 0.7) {
        near = d
        best = s
      }
    }
    if (best) {
      if (best.fx) this.sound.fx(best.fx)
      this.visit(best)
      this.on.tap(best.word, best)
      return
    }
    const ground = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), at)
    if (ground && at.distanceTo(ray.ray.origin) < wall + 0.1) {
      this.goal = keepInside(at.x, at.z, this.world.street.solids)
      this.on.close()
      return
    }
    if (wall === Infinity && ray.ray.direction.y > 0.12) {
      const moon = ray.ray.direction.distanceTo(new THREE.Vector3(0.07, 0.4, -1).normalize()) < 0.14
      this.on.tap(this.rainGoal ? 'v-ame' : moon ? 'v-tsuki' : 'v-hoshi', null)
      return
    }
    this.on.close()
  }

  private aim(p: THREE.Vector3, from = this.pos) {
    const d = p.clone().sub(from)
    return { yaw: Math.atan2(-d.x, -d.z), pitch: Math.min(0.9, Math.max(-0.7, Math.atan2(d.y, Math.hypot(d.x, d.z)))) }
  }

  // 离得远就走过去，转头看着它
  private visit(s: Spot) {
    const far = Math.hypot(s.p.x - this.pos.x, s.p.z - this.pos.z)
    if (far > 5.5) {
      const v = viewpoint(s.p.x, s.p.y, s.p.z)
      this.goal = keepInside(v.x, v.z, this.world.street.solids)
      this.want = this.aim(s.p, new THREE.Vector3(this.goal.x, EYE, this.goal.z))
    } else this.want = this.aim(s.p)
  }

  // ---------- 猫、雨 ----------

  // 提示：猫走到那样东西旁边坐下
  lead(word: string) {
    const spots = this.world.street.spots.filter((s) => s.word === word)
    if (!spots.length) return
    const s = spots.reduce((a, b) => (Math.abs(a.p.z - this.pos.z) <= Math.abs(b.p.z - this.pos.z) ? a : b))
    const x = Math.abs(s.p.x) < 1.2 ? s.p.x + 0.6 : Math.sign(s.p.x) * 1.45
    this.leading = { x, z: Math.min(2, Math.max(-46.5, s.p.z + 0.2)) }
    const to = keepInside(this.leading.x, this.leading.z, this.world.street.solids)
    this.world.cat.speed = 2.6
    this.world.cat.goTo(to.x, to.z)
  }

  endLead() {
    this.leading = null
    this.world.cat.speed = 1.7
  }

  setRaining(raining: boolean) {
    this.rainGoal = raining ? 1 : 0
    this.sound.setRain(raining ? 1 : 0)
  }

  // ---------- 每一帧 ----------

  private tick = (now: number) => {
    if (!this.live) return
    this.raf = requestAnimationFrame(this.tick)
    const real = now - this.last
    this.last = now
    const dt = Math.min(0.05, real / 1000)
    this.clock += dt
    this.pace(real)
    this.move(dt)

    const cat = this.world.cat
    // 你走近了，猫就往前带一段；走到头就坐着
    if (!this.leading && !cat.moving && Math.hypot(cat.position.x - this.pos.x, cat.position.z - this.pos.z) < 1.9 && cat.position.z > -44 && this.vel.length() > 0.5) {
      const to = keepInside(cat.position.x > 0 ? -1.15 : 1.15, cat.position.z - 5.5, this.world.street.solids)
      cat.goTo(to.x, to.z)
    }
    cat.update(dt, this.clock, this.pos)

    const rain = this.world.rain
    rain.value += Math.sign(this.rainGoal - rain.value) * Math.min(Math.abs(this.rainGoal - rain.value), dt / 4)

    if (this.trainAt >= 0) {
      const t = (this.clock - this.trainAt) / 6
      this.world.setTrain(t < 1 ? t : null)
      if (t >= 1) {
        this.trainAt = -1
        this.nextTrain = this.clock + 35 + Math.random() * 25
      }
    } else if (this.clock > this.nextTrain) {
      this.trainAt = this.clock
      this.sound.train(6)
    }
    this.world.render(this.clock)
  }

  private move(dt: number) {
    const k = this.keys
    const turn = (k.has('ArrowLeft') ? 1 : 0) - (k.has('ArrowRight') ? 1 : 0)
    if (turn) {
      this.yaw += turn * dt * 1.7
      this.want = null
    }
    let fwd = (k.has('w') || k.has('ArrowUp') ? 1 : 0) - (k.has('s') || k.has('ArrowDown') ? 1 : 0) - this.stick.y
    let side = (k.has('d') ? 1 : 0) - (k.has('a') ? 1 : 0) + this.stick.x
    const size = Math.hypot(fwd, side)
    if (size > 1) {
      fwd /= size
      side /= size
    }
    let vx = (-Math.sin(this.yaw) * fwd + Math.cos(this.yaw) * side) * WALK
    let vz = (-Math.cos(this.yaw) * fwd - Math.sin(this.yaw) * side) * WALK
    if (this.goal) {
      const dx = this.goal.x - this.pos.x
      const dz = this.goal.z - this.pos.z
      const d = Math.hypot(dx, dz)
      if (d < 0.12) this.goal = null
      else {
        // 远的走快一点，快到了慢下来
        const v = Math.min(WALK * (d > 8 ? 2 : 1.25), d * 2.6)
        vx = (dx / d) * v
        vz = (dz / d) * v
      }
    }
    const ease = Math.min(1, dt * 9)
    this.vel.x += (vx - this.vel.x) * ease
    this.vel.y += (vz - this.vel.y) * ease
    const before = { x: this.pos.x, z: this.pos.z }
    const to = keepInside(this.pos.x + this.vel.x * dt, this.pos.z + this.vel.y * dt, this.world.street.solids)
    this.pos.x = to.x
    this.pos.z = to.z
    const gone = Math.hypot(to.x - before.x, to.z - before.z)
    // 顶着东西走不动了，就当到了
    if (this.goal && dt > 0 && gone < 0.1 * dt && this.vel.length() > 0.6) this.goal = null
    const stride = Math.floor(this.walked / 0.72)
    this.walked += gone
    if (Math.floor(this.walked / 0.72) !== stride) this.sound.step(this.world.rain.value > 0.3)

    if (this.want) {
      const s = Math.min(1, dt * 3.4)
      const dy = turnTo(this.yaw, this.want.yaw)
      this.yaw += dy * s
      this.pitch += (this.want.pitch - this.pitch) * s
      if (!this.goal && Math.abs(dy) < 0.004) this.want = null
    }
    const bob = this.calm ? 0 : Math.sin((this.walked / 0.72) * Math.PI) * 0.022 * Math.min(1, this.vel.length() / WALK)
    const cam = this.world.camera
    cam.position.set(this.pos.x, EYE + bob, this.pos.z)
    cam.rotation.set(this.pitch, this.yaw, 0, 'YXZ')
  }

  // 连着一阵跑不到 40 帧，就降一档画质。降了也没快多少，说明不是画面拖的
  // （比如低电量模式本来就只有 30 帧），就换回去，不再动。
  private pace(real: number) {
    const s = this.slow
    if (this.settled || real > 400) return
    if (s.skip > 0) {
      s.skip--
      return
    }
    s.n++
    s.sum += real
    if (s.n < 75) return
    const mean = s.sum / s.n
    this.slow = { n: 0, sum: 0, skip: 0 }
    if (this.before) {
      if (mean > this.before * 0.9) {
        this.level--
        this.settled = true
        this.fit()
        return
      }
      keep(accountKey('night-street-quality'), this.level)
      this.before = 0
    }
    if (mean > 25 && this.level < QUALITY.length - 1) {
      this.before = mean
      this.level++
      this.fit()
    }
  }

  private stop() {
    this.live = false
    cancelAnimationFrame(this.raf)
  }

  dispose() {
    this.stop()
    this.off.abort()
    this.watch.disconnect()
    this.sound.dispose()
    this.world.dispose()
  }
}
