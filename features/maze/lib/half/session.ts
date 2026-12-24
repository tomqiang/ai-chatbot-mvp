// 《一人一半》的一局。两台设备各自都把整局算一遍，自己的按键马上生效；
// 搭档的按键晚一点到，就倒回按下的那一刻重算，所以两边总是同一局。

import type { Dir, Pair } from '../types'
import type { Link, Msg } from '../link'
import { dailySeed, validBase, type Spec } from '../shell/game'
import { makeLevel, type HalfLevel } from './level'
import { KINDS, LEVELS } from './levels'
import { copy, newHalf, press, step, TICK, type HalfState, type Press } from './rules'

type Who = 0 | 1
interface Logged extends Press {
  n: number // 这个人的第几下
}

const MS = 1000 / TICK
const SNAP = 30

export function validSpec(v: unknown): v is Spec {
  return validBase(v, LEVELS.length, Object.keys(KINDS))
}

export function levelOf(spec: Spec): HalfLevel {
  if (spec.kind === 'level') {
    const l = LEVELS[spec.i]
    return makeLevel(l.seed, l, l.name, l.tip)
  }
  if (spec.kind === 'random') return makeLevel(spec.seed, KINDS[spec.diff as keyof typeof KINDS], '随机迷宫')
  return makeLevel(dailySeed(spec.date), KINDS.normal, '今日迷宫')
}

export class HalfSession {
  readonly link: Link | null
  spec!: Spec
  level!: HalfLevel
  state!: HalfState
  epoch = 0
  private log: Logged[] = []
  private snaps: HalfState[] = []
  private count: Pair<number> = [0, 0]
  private last: Pair<Dir | -1> = [-1, -1]
  private spare = 0 // 单机时没凑满一小步的时间
  // 联机：玩家 1 的钟说了算。base 是第 0 步对应的时刻（玩家 1 的钟），null 是停着等。
  private base: number | null = null
  private stuck = 0
  private offset = 0 // 玩家 1 的钟减去这台的钟
  private samples: { rtt: number; off: number }[] = []
  private askAt = 0
  private now: () => number

  constructor(spec: Spec, link: Link | null, o: { epoch?: number; announce?: boolean; now?: () => number } = {}) {
    if (!validSpec(spec)) throw new Error('没有这一关')
    this.link = link
    this.now = o.now ?? (() => performance.now())
    this.begin(spec, o.epoch ?? 1)
    if (link && o.announce !== false) this.announce()
  }

  get me(): Who {
    return this.link?.seat ?? 0
  }
  // 还没开跑：联机时在等两边对好时间
  get waiting(): boolean {
    return !!this.link && (this.base === null || this.state.tick === 0) && !this.state.won
  }
  get won(): boolean {
    const w = this.state.won
    return w > 0 && this.state.tick - w > (this.link ? 40 : 12)
  }

  private begin(spec: Spec, epoch: number) {
    if (!this.spec || JSON.stringify(spec) !== JSON.stringify(this.spec)) this.level = levelOf(spec)
    this.spec = spec
    this.epoch = epoch
    this.state = newHalf(this.level)
    this.log = []
    this.snaps = [copy(this.state)]
    this.count = [0, 0]
    this.last = [-1, -1]
    this.spare = 0
    this.base = null
    this.stuck = 0
  }

  start(spec: Spec) {
    this.begin(spec, this.epoch + 1)
    this.announce()
  }

  private announce() {
    if (!this.link) return
    this.link.send({ k: 'go', game: 'half', e: this.epoch, spec: this.spec })
    if (this.me === 0) this.anchor(0)
  }

  // 玩家 1 宣布：第 tick 步在一秒以后开始。
  private anchor(tick: number) {
    const h = this.now()
    this.base = h + 1000 - tick * MS
    this.link?.send({ k: 'at', e: this.epoch, at: this.base, h })
  }

  sendAll() {
    this.link?.send({ k: 'full', game: 'half', e: this.epoch, spec: this.spec, tick: this.state.tick, log: this.log.map((p) => [p.tick, p.who, p.dir, p.n]) })
  }

  receive(m: Msg): boolean {
    if (m.k === 'tp') {
      this.link?.fast({ k: 'tq', a: m.a, h: this.now() })
      return true
    }
    if (m.k === 'tq') {
      this.clock(m)
      return true
    }
    if (m.k === 'go' || m.k === 'full') {
      if (m.game !== 'half' || !validSpec(m.spec) || typeof m.e !== 'number') return false
      const newer = m.e > this.epoch || (m.k === 'go' && m.e === this.epoch && this.me === 1)
      if (newer) this.begin(m.spec, m.e)
      if (m.e !== this.epoch) return true
      if (m.k === 'full' && Array.isArray(m.log)) {
        for (const p of m.log as unknown[]) if (Array.isArray(p)) this.hear({ tick: p[0], who: p[1], dir: p[2], n: p[3] })
        const tick = typeof m.tick === 'number' ? Math.min(m.tick, 60 * 60 * TICK) : 0
        if (tick > this.state.tick) this.run(tick)
      }
      if (this.me === 0) this.anchor(this.state.tick)
      return true
    }
    if (m.e !== this.epoch) return true
    if (m.k === 'at' && typeof m.at === 'number' && typeof m.h === 'number') {
      if (!this.samples.length) this.offset = m.h - this.now()
      this.base = m.at
    }
    if (m.k === 'pr') this.hear({ tick: m.t, who: 1 - this.me, dir: m.d, n: m.n })
    return true
  }

  private clock(m: Msg) {
    if (typeof m.a !== 'number' || typeof m.h !== 'number') return
    const now = this.now()
    this.samples.push({ rtt: now - m.a, off: m.h - (now + m.a) / 2 })
    if (this.samples.length > 16) this.samples.shift()
    // 来回最快的那一次最准
    this.offset = this.samples.reduce((a, b) => (b.rtt < a.rtt ? b : a)).off
  }

  private hear(p: { tick: unknown; who: unknown; dir: unknown; n: unknown }) {
    const { tick, who, dir, n } = p
    if (!Number.isInteger(tick) || (tick as number) < 0 || (who !== 0 && who !== 1) || !Number.isInteger(n)) return
    if (dir !== -1 && dir !== 0 && dir !== 1 && dir !== 2 && dir !== 3) return
    this.put({ tick: tick as number, who, dir, n: n as number })
  }

  private put(p: Logged) {
    if (this.log.some((q) => q.who === p.who && q.n === p.n)) return
    this.count[p.who] = Math.max(this.count[p.who], p.n)
    const after = (a: Logged, b: Logged) => a.tick - b.tick || a.who - b.who || a.n - b.n
    let i = this.log.length
    while (i > 0 && after(this.log[i - 1], p) > 0) i--
    this.log.splice(i, 0, p)
    if (p.tick < this.state.tick) {
      const to = this.state.tick
      while (this.snaps.length > 1 && this.snaps[this.snaps.length - 1].tick > p.tick) this.snaps.pop()
      this.state = copy(this.snaps[this.snaps.length - 1])
      this.run(to)
    }
  }

  private run(to: number) {
    const s = this.state
    let i = this.log.findIndex((p) => p.tick >= s.tick)
    if (i < 0) i = this.log.length
    while (s.tick < to) {
      while (i < this.log.length && this.log[i].tick === s.tick) press(s, this.log[i++])
      step(this.level, s)
      if (s.tick % SNAP === 0) this.snaps.push(copy(s))
    }
  }

  // keys：每个人现在按着哪个方向（联机时只看自己的）。
  frame(dt: number, keys: Pair<Dir | -1>, live: boolean) {
    const s = this.state
    if (this.link) this.follow(dt)
    else if (live) this.spare += dt * TICK
    for (const who of [0, 1] as Who[]) {
      if (this.link && who !== this.me) continue
      const k = live ? keys[who] : -1
      if (k === this.last[who] || (this.link && this.waiting)) continue
      this.last[who] = k
      const p = { tick: s.tick, who, dir: k, n: this.count[who] + 1 }
      this.put(p)
      this.link?.send({ k: 'pr', e: this.epoch, t: p.tick, d: k, n: p.n })
    }
    if (!this.link) {
      const n = Math.floor(this.spare)
      this.spare -= n
      this.run(this.state.tick + n)
    } else if (this.base !== null) {
      const to = Math.floor((this.now() + (this.me ? this.offset : 0) - this.base) / MS)
      if (to > this.state.tick) this.run(Math.min(to, this.state.tick + 900))
    }
  }

  private follow(dt: number) {
    const link = this.link!
    if (!link.mateHere) {
      this.base = null
      this.stuck = 0
      return
    }
    if (this.me === 1 && this.now() >= this.askAt) {
      link.fast({ k: 'tp', a: this.now() })
      this.askAt = this.now() + (this.samples.length < 6 ? 150 : 1500)
    }
    if (this.base === null && !this.state.won) {
      // 该来的开跑消息没来：再对一次
      this.stuck += dt
      if (this.stuck > 2.5) {
        this.stuck = 0
        if (this.me === 0) this.anchor(this.state.tick)
        else this.sendAll()
      }
    } else this.stuck = 0
  }
}
