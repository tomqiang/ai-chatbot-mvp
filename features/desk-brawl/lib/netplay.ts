// 让两台设备实时对打不卡手。
//
// 办法叫「回滚」：自己的按键几乎马上生效；对方的按键还没到时，先猜他还按着刚才那几个键，
// 照常往下走。真的按键到了，要是猜错，就退回那一帧重算到现在。出手前有四分之一秒的准备动作，
// 所以一般网络下，对方那一推在打到你之前就已经摆正了。
//
// 每条消息都带着对方还没确认收到的全部按键，丢几条也不要紧。

import type { Msg } from '@/shared/online/link'
import { clone, digest, newGame, step, type Event, type Game, type Side } from './game'

export interface Wire {
  readonly state: string
  readonly seat: 0 | 1
  readonly ping: number
  readonly direct?: boolean
  send(m: Msg): void
  sendFast(m: Msg): void
  take(): Msg[]
}

const DELAY = 2 // 自己的按键晚两帧生效，换来少猜错
const AHEAD = 24 // 最多比对方多走这么多帧，再多就停下等
const CHECK = 60 // 每隔这么多帧对一次数

export class Netplay {
  game: Game = newGame(1)
  me: Side = 0
  match = 0 // 整局的编号：重新发过整局就换一个更大的，旧消息不认
  stalled = false
  rollbacks = 0 // 测试和调试看的
  deepest = 0
  onConfirm: ((g: Game) => void) | null = null // 每确认一帧叫一次，测试用
  // 这一帧里新发生的事；回滚重算时已经报过的不会再报
  private events: { e: Event; tick: number }[] = []
  private told = new Map<string, number>()
  private base: Game = clone(this.game) // 两边按键都到齐的最后一帧
  private mine = new Map<number, number>()
  private theirs = new Map<number, number>()
  private guess = new Map<number, number>()
  private got = 0 // 对方的按键收到哪一帧
  private acked = 0 // 对方说收到我的哪一帧
  private lead = 0 // 我比对方多走几帧（平滑过的）
  private theirLead = 0
  private skip = 0
  private sentAt = -99
  private sums = new Map<number, number>()
  private readonly wire: Wire

  private readonly now: () => number

  constructor(wire: Wire, now: () => number = () => Date.now()) {
    this.wire = wire
    this.now = now
  }

  // 座位 0 开新的一盘
  begin(seed: number, match: number) {
    this.me = this.wire.seat
    this.load(newGame(seed), match)
    this.tell()
  }

  // 等对方把整局发来。ask：自己是刷新或者换游戏回来的，不确定对方手上还有没有，问一声
  wait(ask = false) {
    this.me = this.wire.seat
    this.match = 0
    if (ask) this.ask()
  }

  // 「我这儿没有整局」。对方有就发过来；对方也没有，就由座位 0 重新开一盘，免得两边一直等
  private ask() {
    this.wire.send({ k: 'none' })
  }

  get ready(): boolean {
    return this.match > 0
  }

  private load(g: Game, match: number) {
    this.game = clone(g)
    this.base = clone(g)
    this.match = match
    for (const m of [this.mine, this.theirs, this.guess, this.sums, this.own, this.told]) m.clear()
    this.newest = null
    this.broken = false
    // 头几帧两边都算没按键
    for (let i = 1; i <= DELAY; i++) this.mine.set(g.tick + i, 0)
    this.got = this.acked = g.tick
    this.lead = this.theirLead = this.skip = 0
    this.sentAt = -99
    this.stalled = false
  }

  private tell() {
    this.wire.send({ k: 'full', match: this.match, g: this.base })
  }

  // 重新接上：用两边都确认过的那一帧，换个新编号，数一下再开始
  private resync() {
    const g = clone(this.base)
    if (g.phase === 'fight' || g.phase === 'end' || g.phase === 'ready') g.hold = 75
    g.last = [0, 0]
    this.load(g, this.match + 1)
    this.tell()
  }

  hear(m: Msg) {
    if (m.k === '@mate') {
      // 对方是新开的页面：我这儿有整局就发过去
      if (!this.ready) this.ask()
      else if (m.fresh) this.resync()
    } else if (m.k === 'none') {
      if (this.ready) this.resync()
      else if (this.me === 0) this.begin(this.now(), this.now())
      else this.ask()
    } else if (m.k === 'full') {
      const match = Number(m.match) || 0
      const g = m.g as Game
      if (!g?.men || match < this.match || (match === this.match && this.me === 0)) return
      this.load(g, match)
    } else if (m.k === 'in') {
      if (Number(m.match) !== this.match || !this.ready) return
      const from = Number(m.from)
      const list = m.v as number[]
      for (let i = 0; i < list.length; i++) {
        const t = from + i
        if (t !== this.got + 1) continue
        this.theirs.set(t, list[i] | 0)
        this.got = t
      }
      this.acked = Math.max(this.acked, Number(m.got) || 0)
      this.theirLead = Number(m.lead) || 0
      // 对方现在大概走到哪儿了
      const way = this.wire.ping > 0 ? (this.wire.ping / 2 / 1000) * 60 : 3
      this.lead = this.lead * 0.9 + (this.game.tick - (Number(m.now) + way)) * 0.1
      if (m.sum) {
        const [t, d] = m.sum as [number, number]
        this.sums.set(t, d)
        this.compare(t)
      }
    }
  }

  // 走一帧。返回要播的事件。
  frame(keys: number): Event[] {
    if (!this.ready) return []
    this.fix()
    this.events = []
    // 走得比对方快就偶尔少走一帧，慢慢对齐
    const over = (this.lead - this.theirLead) / 2
    if (over > 0.6 && ++this.skip >= Math.max(4, Math.round(30 / over))) {
      this.skip = 0
      this.post(false)
      return []
    }
    this.stalled = this.game.tick - this.got >= AHEAD
    if (this.stalled || this.wire.state !== 'on') {
      this.post(true)
      return []
    }
    const t = this.game.tick + 1
    if (!this.mine.has(t + DELAY)) this.mine.set(t + DELAY, keys)
    this.walk()
    this.post(false)
    const out = this.events.map((x) => x.e)
    this.events = []
    return out
  }

  // 用知道的或者猜的按键走一帧
  private walk() {
    const t = this.game.tick + 1
    let his = this.theirs.get(t)
    if (his === undefined) {
      // 猜他还按着：但「刚按下」只算一次，所以直接沿用上一帧
      his = this.theirs.get(this.got) ?? this.guess.get(t - 1) ?? 0
      this.guess.set(t, his)
    }
    const my = this.mine.get(t) ?? 0
    const ev = this.me === 0 ? step(this.game, my, his) : step(this.game, his, my)
    for (const e of ev) {
      const key = e.t + ('who' in e ? e.who : 'i' in e ? e.i : '')
      const last = this.told.get(key)
      if (last !== undefined && Math.abs(last - t) < 12) continue
      this.told.set(key, t)
      this.events.push({ e, tick: t })
    }
  }

  // 真的按键到了：把确认过的那一帧往前推，猜错的重算
  private fix() {
    const now = this.game.tick
    const upto = Math.min(this.got, now)
    let wrong = false
    for (let t = this.base.tick + 1; t <= upto; t++) {
      if (this.guess.has(t) && this.guess.get(t) !== this.theirs.get(t)) {
        wrong = true
        break
      }
    }
    if (upto <= this.base.tick) return
    while (this.base.tick < upto) {
      const t = this.base.tick + 1
      const my = this.mine.get(t) ?? 0
      const his = this.theirs.get(t)!
      if (this.me === 0) step(this.base, my, his)
      else step(this.base, his, my)
      this.guess.delete(t)
      this.onConfirm?.(this.base)
      if (t % CHECK === 0) {
        this.newest = [t, digest(this.base)]
        this.own.set(t, this.newest[1])
        this.compare(t)
      }
    }
    if (wrong) {
      this.rollbacks++
      this.deepest = Math.max(this.deepest, now - this.base.tick)
      this.game = clone(this.base)
      while (this.game.tick < now) this.walk()
    }
    for (const m of [this.mine, this.theirs]) for (const t of m.keys()) if (t < this.base.tick - 1 && t <= this.acked) m.delete(t)
  }

  private own = new Map<number, number>()
  private newest: [number, number] | null = null

  // 两边都算过第 t 帧了就比一比。谁先算到都有可能。
  private compare(t: number) {
    const a = this.own.get(t)
    const b = this.sums.get(t)
    if (a === undefined || b === undefined) return
    for (const m of [this.own, this.sums]) for (const k of m.keys()) if (k <= t) m.delete(k)
    // 算出来不一样（不该发生）：座位 0 把整局再发一遍
    if (a !== b && this.me === 0) this.broken = true
  }
  private broken = false

  private post(force: boolean) {
    if (this.broken) {
      this.broken = false
      this.resync()
      return
    }
    const now = this.game.tick
    // 直连时每 2 帧发一次，走中转时每 4 帧发一次
    const gap = this.wire.direct ? 2 : 4
    this.sentAt++
    if (this.sentAt >= 0 && this.sentAt < (force ? 8 : gap)) return
    this.sentAt = 0
    const v: number[] = []
    const last = now + DELAY
    for (let t = this.acked + 1; t <= last && v.length < 120; t++) {
      const k = this.mine.get(t)
      if (k === undefined) break
      v.push(k)
    }
    this.wire.sendFast({ k: 'in', match: this.match, from: this.acked + 1, v, got: this.got, now, lead: Math.round(this.lead * 10) / 10, ...(this.newest ? { sum: this.newest } : {}) })
  }
}
