// 一局怎么在两台设备之间保持一样。
// 座位 0 那台说了算。另一台做了动作先在自己这边算出来（不用等），同时发过去；
// 收到主机的整局以后，把主机还没算进去的动作再接着算一遍。

import { newState, step, validState, type Action, type State, type Who } from './rules'

export type Msg = { k: string } & Record<string, unknown>
export interface Wire {
  readonly seat: 0 | 1
  readonly mateHere: boolean
  send(m: Msg): void
}

export const newSeed = () => 1 + Math.floor(Math.random() * 0x7ffffffe)

export class Session {
  state: State
  who: Who
  readonly wire: Wire | null
  ready: boolean // 手上这一局是真的；另一台、和换了浏览器的主机要先等对方发过来
  onChange: (before: State, after: State) => void = () => {}
  private base: State // 主机最后告诉我们的样子
  private pending: { n: number; a: Action }[] = []
  private n = 0
  private readonly now: () => number

  constructor(o: { who: Who; wire?: Wire | null; state?: State | null; seed?: number; ready?: boolean; now?: () => number }) {
    this.now = o.now ?? Date.now
    this.who = o.who
    this.wire = o.wire ?? null
    this.state = this.base = o.state ?? newState(o.seed ?? newSeed(), this.now())
    this.ready = o.ready ?? true
    this.n = this.base.ack
  }

  get host(): boolean {
    return !this.wire || this.wire.seat === 0
  }
  get playing(): boolean {
    return this.ready && (!this.wire || this.wire.mateHere)
  }

  // 返回这个动作有没有用。
  act(a: Action): boolean {
    if (!this.playing) return false
    const next = step(this.state, this.who, a, this.now())
    if (next === this.state) return false
    if (this.host) {
      this.base = next
      this.set(next)
      this.share()
    } else {
      const n = ++this.n
      this.pending.push({ n, a })
      this.wire!.send({ k: 'act', n, a })
      this.set(next)
    }
    return true
  }

  // 搭档刚来：互相把手上的整局给对方看，谁走得远听谁的。
  greet() {
    if (this.ready) this.wire?.send({ k: this.host ? 'state' : 'have', s: this.base })
    else this.wire?.send({ k: 'ask' })
  }

  share() {
    this.wire?.send({ k: 'state', s: this.base })
  }

  // 主机手上没有这一局，搭档也没有：就开一局新的。
  fallback() {
    if (this.ready || !this.host) return
    this.ready = true
    this.share()
  }

  receive(m: Msg) {
    if (m.k === '@mate' && m.fresh) this.greet()
    else if (m.k === 'ask') this.greet()
    else if (m.k === 'have' && this.host && validState(m.s)) {
      if (!this.ready || (m.s.seed === this.base.seed && m.s.v > this.base.v)) {
        this.ready = true
        this.base = m.s
        this.set(m.s)
      }
      this.share()
    } else if (m.k === 'state' && !this.host && validState(m.s)) {
      const got = m.s
      this.ready = true
      if (got.seed !== this.base.seed) this.pending = []
      this.base = got
      this.n = Math.max(this.n, got.ack)
      this.pending = this.pending.filter((p) => p.n > got.ack)
      let s: State = got
      for (const p of this.pending) s = step(s, this.who, p.a, this.now())
      this.set(s)
    } else if (m.k === 'act' && this.host && this.ready && typeof m.n === 'number' && m.n > this.base.ack && m.a && typeof m.a === 'object') {
      const next = step(this.base, (1 - this.who) as Who, m.a as Action, this.now())
      this.base = { ...next, ack: m.n, v: next.v + (next === this.base ? 1 : 0) }
      this.set(this.base)
      this.share()
    }
  }

  private set(s: State) {
    const before = this.state
    this.state = s
    if (before !== s) this.onChange(before, s)
  }
}
