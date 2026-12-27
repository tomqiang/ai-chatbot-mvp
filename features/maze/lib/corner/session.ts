// 《拐角有人》的一场：每局一个当小偷一个当守卫，下一局在同一栋房子里对调。
// 每台设备只管自己的人往哪走；宝石、烟雾、逃走和时间由小偷那台说了算。

import type { Dir, Pair } from '../types'
import type { Link, Msg } from '../link'
import { validBase, type Spec } from '../shell/game'
import { makeHouse, type House } from './map'
import { GRAB, HEAR, inSmoke, move, newMover, ROUND, SMOKE, SPEED, spotted, touching, where, type Mover, type Smoke } from './rules'

type Who = 0 | 1
export const KINDS = { quick: { label: '快局 · 各当一次', rounds: 2 }, std: { label: '标准 · 各当两次', rounds: 4 }, long: { label: '长局 · 各当三次', rounds: 6 } }
export type How = 'caught' | 'out' | 'time'
export interface Noise {
  x: number
  y: number
  age: number
  kind: 'step' | 'alarm'
}

const READY = 4.5
const AUTO = 9

export function validSpec(v: unknown): v is Spec {
  return validBase(v, 0, Object.keys(KINDS)) && v.kind === 'random'
}

export class CornerSession {
  readonly link: Link
  spec!: Spec
  epoch = 0
  round = 0
  score: Pair<number> = [0, 0]
  house!: House
  thief!: Mover
  guard!: Mover
  gems = 0 // 拿走了哪几颗
  grab = 0 // 正在拿的这颗拿了多久
  smoke: Smoke | null = null
  smokes = 1
  left = ROUND
  phase: 'ready' | 'run' | 'end' = 'ready'
  clock = 0 // 这个阶段过了多久
  how: How | null = null
  won = 0 // 这一局小偷带走几颗
  noises: Noise[] = []
  lit = false // 小偷正被手电照着
  events: string[] = [] // 这一帧发生的事，播声音用
  private stepAt = 0
  private touch = 0
  private sentAt = 0
  private lastSent = ''
  private n = 0
  private seen = 0
  private readonly page = Math.floor(Math.random() * 1e9) // 对方刷新后编号从头数，靠它认出来是新的一页
  private from: unknown = 0

  constructor(spec: Spec, link: Link | null, o: { epoch?: number; announce?: boolean } = {}) {
    if (!validSpec(spec) || !link) throw new Error('没有这一局')
    this.link = link
    this.begin(spec, o.epoch ?? 1)
    if (o.announce !== false) this.announce()
  }

  get rounds(): number {
    return KINDS[(this.spec as { diff: keyof typeof KINDS }).diff].rounds
  }
  private get seed(): number {
    return (this.spec as { seed: number }).seed
  }
  thiefSeat(round = this.round): Who {
    return ((this.seed + round) & 1) as Who
  }
  get role(): 'thief' | 'guard' {
    return this.thiefSeat() === this.link.seat ? 'thief' : 'guard'
  }
  get me(): Mover {
    return this[this.role]
  }
  get mate(): Mover {
    return this[this.role === 'thief' ? 'guard' : 'thief']
  }
  get bag(): number {
    return this.house.gems.filter((_, i) => this.gems & (1 << i)).length
  }
  get last(): boolean {
    return this.round === this.rounds - 1
  }
  get over(): boolean {
    return this.phase === 'end' && this.last && this.clock > 2.6
  }

  private begin(spec: Spec, epoch: number) {
    this.spec = spec
    this.epoch = epoch
    this.score = [0, 0]
    this.setup(0)
  }

  private setup(round: number) {
    if (!this.house || round % 2 === 0) this.house = makeHouse((this.seed % 100000) + (round >> 1))
    const m = this.house
    this.round = round
    this.thief = newMover(m.doors[0], m.doors[0] % m.w ? 3 : 1)
    this.guard = newMover(m.post, m.post % m.w > m.w / 2 ? 3 : 1)
    this.gems = 0
    this.grab = 0
    this.smoke = null
    this.smokes = 1
    this.left = ROUND
    this.phase = 'ready'
    this.clock = 0
    this.how = null
    this.won = 0
    this.noises = []
    this.touch = 0
    this.seen = 0
    this.lit = false
  }

  start(spec: Spec) {
    this.begin(spec, this.epoch + 1)
    this.announce()
  }
  private announce() {
    this.link.send({ k: 'go', game: 'corner', e: this.epoch, spec: this.spec })
  }
  private tell(m: Msg) {
    this.link.send({ e: this.epoch, r: this.round, ...m })
  }

  sendAll() {
    const pack = (p: Mover) => [p.at, p.to, p.t, p.dir]
    this.link.send({
      k: 'full', game: 'corner', e: this.epoch, spec: this.spec, r: this.round, score: this.score, thief: pack(this.thief), guard: pack(this.guard),
      gems: this.gems, smokes: this.smokes, left: this.left, phase: this.phase, clock: this.clock, how: this.how, won: this.won,
    })
  }

  next() {
    if (this.phase !== 'end' || this.last) return
    this.tell({ k: 'next' })
    this.setup(this.round + 1)
  }

  receive(m: Msg): boolean {
    if (m.k === 'go' || m.k === 'full') {
      if (m.game !== 'corner' || !validSpec(m.spec) || typeof m.e !== 'number') return false
      const newer = m.e > this.epoch || (m.k === 'go' && m.e === this.epoch && this.link.seat === 1)
      if (newer) this.begin(m.spec, m.e)
      if (m.k === 'full' && m.e === this.epoch && (newer || Number(m.r) > this.round)) this.restore(m)
      return true
    }
    if (m.e !== this.epoch) return true
    if (m.k === 'next' && m.r === this.round && !this.last) {
      this.setup(this.round + 1)
      return true
    }
    if (m.r !== this.round) return true
    if (m.k === 'gun' && this.phase === 'ready') this.gun()
    if (m.k === 'pos' && Array.isArray(m.p) && typeof m.n === 'number' && (m.n > this.seen || m.s !== this.from)) {
      this.from = m.s
      this.seen = m.n
      this.place(this.mate, m.p)
      this.mate.running = m.run === true
      this.mate.moving = m.go === true
    }
    if (m.k === 'gem' && typeof m.i === 'number' && this.house.gems[m.i] !== undefined) this.take(m.i)
    if (m.k === 'smoke' && typeof m.x === 'number' && typeof m.y === 'number') this.puff(m.x, m.y)
    if (m.k === 'grab' && this.role === 'thief' && this.phase === 'run') this.finish('caught')
    if (m.k === 'end' && (m.how === 'caught' || m.how === 'out' || m.how === 'time')) this.end(m.how, Math.max(0, Math.min(this.house.gems.length, Number(m.won) || 0)))
    return true
  }

  private place(p: Mover, v: unknown) {
    if (!Array.isArray(v)) return
    const [at, to, t, dir] = v as number[]
    const ok = (i: number) => Number.isInteger(i) && this.house.wall[i] === false
    if (!ok(at) || !ok(to) || !(t >= 0 && t <= 1) || ![0, 1, 2, 3].includes(dir)) return
    p.at = at
    p.to = to
    p.t = t
    p.dir = dir as Dir
  }

  private restore(m: Msg) {
    const r = Number(m.r)
    if (!Number.isInteger(r) || r < 0 || r >= this.rounds) return
    if (r >> 1 !== this.round >> 1) this.house = makeHouse((this.seed % 100000) + (r >> 1))
    this.setup(r)
    if (Array.isArray(m.score)) this.score = [Number(m.score[0]) || 0, Number(m.score[1]) || 0]
    this.place(this.thief, m.thief)
    this.place(this.guard, m.guard)
    this.gems = Number(m.gems) & ((1 << this.house.gems.length) - 1)
    this.smokes = Number(m.smokes) || 0
    this.left = Math.max(0, Math.min(ROUND, Number(m.left) || 0))
    if (m.phase === 'run' || m.phase === 'end') this.phase = m.phase
    this.clock = Number(m.clock) || 0
    if (m.how === 'caught' || m.how === 'out' || m.how === 'time') this.how = m.how
    this.won = Number(m.won) || 0
  }

  private gun() {
    this.phase = 'run'
    this.clock = 0
    this.events.push('gun')
  }
  private take(i: number) {
    if (this.gems & (1 << i)) return
    this.gems |= 1 << i
    this.events.push('gem')
    const at = this.house.gems[i]
    this.noises.push({ x: (at % this.house.w) + 0.5, y: Math.floor(at / this.house.w) + 0.5, age: 0, kind: 'alarm' })
  }
  private puff(x: number, y: number) {
    this.smoke = { x, y, left: SMOKE.time }
    this.smokes = 0
    this.events.push('smoke')
  }
  // 只有小偷那台会叫：这一局怎么结束的
  private finish(how: How) {
    if (this.phase !== 'run') return
    const won = how === 'out' ? this.bag : 0
    this.tell({ k: 'end', how, won })
    this.end(how, won)
  }
  private end(how: How, won: number) {
    if (this.phase === 'end') return
    this.phase = 'end'
    this.clock = 0
    this.how = how
    this.won = won
    this.score[this.thiefSeat()] += won
    this.events.push(how)
  }

  frame(dt: number, dirs: Dir[], run: boolean, action: boolean) {
    const m = this.house
    const { role, me, mate } = this
    this.clock += dt
    for (const n of this.noises) n.age += dt
    this.noises = this.noises.filter((n) => n.age < (n.kind === 'alarm' ? 3 : 1.3))
    if (this.smoke && (this.smoke.left -= dt) <= 0) this.smoke = null
    if (this.phase === 'ready') {
      if (this.link.seat === 0 && this.clock > READY) {
        this.tell({ k: 'gun' })
        this.gun()
      }
      return
    }
    if (this.phase === 'end') {
      if (this.link.seat === 0 && !this.last && this.clock > AUTO) this.next()
      return
    }

    move(m, me, dirs, run, SPEED[role], dt, role === 'guard' && inSmoke(m, me, this.smoke) ? 0.45 : 1)
    // 搭档的下一条位置还没到：先照原来的方向替 TA 走着
    const wasRunning = mate.running
    const going = mate.moving
    move(m, mate, going ? [mate.dir] : [], wasRunning, SPEED[role === 'thief' ? 'guard' : 'thief'], dt)
    mate.running = wasRunning
    mate.moving = going

    this.sentAt += dt
    const key = `${me.dir}:${me.moving}:${me.running}`
    if (this.sentAt > 0.07 || key !== this.lastSent) {
      this.sentAt = 0
      this.lastSent = key
      this.link.fast({ k: 'pos', e: this.epoch, r: this.round, s: this.page, n: ++this.n, p: [me.at, me.to, Math.round(me.t * 1000) / 1000, me.dir], run: me.running, go: me.moving })
    }

    // 对方跑起来的脚步声
    this.stepAt -= dt
    if (mate.running && mate.moving && this.stepAt <= 0) {
      this.stepAt = 0.34
      const [x, y] = where(m, mate)
      const [a, b] = where(m, me)
      if (Math.hypot(x - a, y - b) < HEAR) {
        const blur = role === 'guard' ? 0.8 : 0.3
        this.noises.push({ x: x + (Math.random() - 0.5) * blur, y: y + (Math.random() - 0.5) * blur, age: 0, kind: 'step' })
        this.events.push('heard')
      }
    }

    const lit = spotted(m, this.guard, this.thief, this.smoke)
    if (lit && !this.lit) this.events.push('lit')
    this.lit = lit
    this.left = Math.max(0, this.left - dt)
    this.touch = touching(m, this.guard, this.thief) ? this.touch + dt : 0
    if (role === 'guard') {
      if (this.touch > 0) {
        if (this.touch > 0.04 && this.touch - dt <= 0.04) this.tell({ k: 'grab' })
        if (this.touch > 0.5) this.touch = 0 // 没回音就再报一次
      }
      return
    }

    if (this.touch > 0.12) return this.finish('caught')
    const gem = me.at === me.to ? m.gems.findIndex((g, i) => g === me.at && !(this.gems & (1 << i))) : -1
    if (gem < 0) this.grab = 0
    else if ((this.grab += dt) >= GRAB) {
      this.grab = 0
      this.take(gem)
      this.tell({ k: 'gem', i: gem })
    }
    if (action && this.smokes) {
      const [x, y] = where(m, me)
      this.puff(x, y)
      this.tell({ k: 'smoke', x, y })
    }
    if (this.bag && m.doors.includes(me.at) && me.at === me.to) return this.finish('out')
    if (this.left <= 0) this.finish('time')
  }
}
