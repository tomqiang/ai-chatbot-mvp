// 一盘弹橡皮从头到尾：谁来弹、动画走到哪、两台设备怎么对齐。不碰 DOM，也不管画面。
//
// 联机的办法：两边跑同一套规则，只互相告诉「做了什么」。规则算出来的结果两边一模一样
// （见 physics.ts 开头），每弹完一下再对一次数；万一对不上，以座位 0 为准，整局发过去。

import type { Msg } from '@/shared/online/link'
import { act, digest, legal, newGame, tick, TURN_SECONDS, type Action, type Game, type Side } from './game'
import { think, type Level } from './bot'
import type { StepEvents } from './physics'

export type Mode = 'menu' | 'bot' | 'pass' | 'online'

// OnlineLink 里用得到的那几样，测试时可以换成假的
export interface Wire {
  readonly state: string
  readonly seat: 0 | 1
  send(m: Msg): void
  sendFast(m: Msg): void
  take(): Msg[]
}

export interface Hooks {
  event(ev: StepEvents): void
  acted(a: Action, side: Side): void
  changed(): void // 局面到了新的阶段，界面该重画
  before(): void // 物理要走一步了
}

export interface AimMsg {
  id: number
  dx: number
  dy: number
  hop: boolean
}

const STEP = 1 / 60

export class Session {
  mode: Mode = 'menu'
  game: Game = newGame(1)
  match = 0 // 这一盘的编号，新的一盘更大
  counts = false // 这一盘是看着打完的。在结束画面刷新，不能把同一盘的输赢再记一次
  me: Side = 0
  level: Level = 'normal'
  mateAim: AimMsg | null = null
  clock = TURN_SECONDS
  alpha = 1
  slow = 0 // 决定胜负的那一下放慢看
  private acc = 0
  private waitBot = 0
  private queue: { n: number; a: Action; side: Side }[] = []
  private sums = new Map<number, number>()
  private lastAim = ''
  private aimAt = 0
  private drawAt = 0

  private readonly wire: Wire
  private readonly hooks: Hooks
  private readonly now: () => number

  constructor(wire: Wire, hooks: Hooks, now: () => number = () => Date.now()) {
    this.wire = wire
    this.hooks = hooks
    this.now = now
  }

  // 轮到谁：自己能不能动
  get mine(): boolean {
    if (this.mode === 'pass') return true
    return this.actor === this.me
  }

  // 现在等谁做决定
  get actor(): Side {
    return this.game.phase === 'pick' ? (this.game.loser ?? 0) : this.game.turn
  }

  get paused(): boolean {
    return this.mode === 'online' && (this.wire.state !== 'on' || !this.match)
  }

  private fresh(mode: Mode, seed: number) {
    this.mode = mode
    this.game = newGame(seed)
    this.acc = 0
    this.alpha = 1
    this.slow = 0
    this.queue = []
    this.sums.clear()
    this.mateAim = null
    this.counts = false
    this.stage()
  }

  startBot(level: Level) {
    this.level = level
    this.me = 0
    this.fresh('bot', this.now())
  }

  startPass() {
    this.me = 0
    this.fresh('pass', this.now())
  }

  // 大厅叫「开始」。fresh 时由座位 0 开一盘新的发给对方；不然等对方把整局发来。
  startOnline(fresh: boolean) {
    this.me = this.wire.seat
    if (this.mode !== 'online') {
      this.mode = 'online'
      if (!fresh) this.match = 0
    }
    if (fresh) {
      const at = this.now()
      this.fresh('online', this.me === 0 ? at : 1)
      // 座位 1 先摆着，收到座位 0 的整局就换掉
      this.match = this.me === 0 ? Math.max(at, this.match + 1) : 0
      if (this.me === 0) this.tellAll()
    } else {
      // 刷新或者换游戏回来的，不确定对方手上还有没有这一盘，问一声
      if (!this.match) this.ask()
      this.stage()
    }
  }

  // 「我这儿没有整局」。对方有就发过来；对方也没有，就由座位 0 重新开一盘
  private ask() {
    this.wire.send({ k: 'none' })
  }

  quit() {
    this.mode = 'menu'
    this.match = 0
    this.queue = []
    this.mateAim = null
    this.hooks.changed()
  }

  private tellAll() {
    this.wire.send({ k: 'full', match: this.match, g: this.game })
  }

  private stage() {
    if (this.game.phase !== 'over' && (this.mode !== 'online' || this.match)) this.counts = true
    this.clock = TURN_SECONDS
    this.waitBot = 0.9
    this.drawAt = 1.6
    this.mateAim = null
    this.hooks.changed()
  }

  // 自己做一个操作
  do(a: Action): boolean {
    if (this.mode === 'menu' || this.paused) return false
    const side = a.t === 'next' || a.t === 'again' ? this.me : this.actor
    if (!this.mine && a.t !== 'next' && a.t !== 'again') return false
    if (!legal(this.game, a, side)) return false
    if (this.mode === 'online') this.wire.send({ k: 'do', match: this.match, n: this.game.n, a, side })
    this.apply(a, side)
    return true
  }

  private apply(a: Action, side: Side) {
    this.game = act(this.game, a, side)
    this.acc = 0
    this.alpha = 1
    this.hooks.acted(a, side)
    this.stage()
  }

  // 自己瞄准时每帧叫一次，让对方也看得到
  showAim(aim: AimMsg | null) {
    if (this.mode !== 'online' || !this.mine) return
    const t = this.now()
    if (aim && t - this.aimAt < 70) return
    const key = aim ? `${aim.id},${aim.dx},${aim.dy},${aim.hop}` : ''
    if (key === this.lastAim) return
    this.lastAim = key
    this.aimAt = t
    this.wire.sendFast({ k: 'aim', n: this.game.n, aim })
  }

  private hear(m: Msg) {
    if (m.k === '@mate') {
      // 只有真有一盘在玩时才发；座位 1 刚开始还没收到时 match 是 0
      if (this.mode !== 'online') return
      if (!this.match) this.ask()
      else if (m.fresh) this.tellAll()
    } else if (m.k === 'none') {
      if (this.mode !== 'online') return
      if (this.match) this.tellAll()
      else if (this.me === 0) this.startOnline(true)
      else this.ask()
    } else if (m.k === 'full') {
      if (this.mode !== 'online') return
      const g = m.g as Game
      const match = Number(m.match) || 0
      if (!g?.world || match < this.match) return
      const newer = match > this.match || g.n > this.game.n || (g.n === this.game.n && this.me === 1)
      if (!newer) return
      this.match = match
      this.game = g
      this.queue = this.queue.filter((q) => q.n >= g.n)
      this.sums.clear()
      this.acc = 0
      this.stage()
    } else if (m.k === 'do') {
      if (this.mode !== 'online' || Number(m.match) !== this.match) return
      const side = m.side as Side
      if (side !== 1 - this.me) return
      this.queue.push({ n: Number(m.n), a: m.a as Action, side })
    } else if (m.k === 'aim') {
      if (Number(m.n) === this.game.n && !this.mine) this.mateAim = (m.aim as AimMsg | null) ?? null
    } else if (m.k === 'sum') {
      if (Number(m.match) !== this.match) return
      this.sums.set(Number(m.n), Number(m.d))
      this.compare()
    }
  }

  private compare() {
    const theirs = this.sums.get(this.game.n)
    if (theirs === undefined || this.game.phase === 'moving') return
    this.sums.delete(this.game.n)
    if (theirs !== digest(this.game) && this.me === 0) this.tellAll()
  }

  // 每一帧叫一次。dt 是秒。
  update(dt: number) {
    for (const m of this.wire.take()) this.hear(m)
    if (this.mode === 'menu') return
    // 动画走完了才轮到对方的下一个操作
    while (this.queue.length && this.game.phase !== 'moving') {
      const q = this.queue[0]
      if (q.n > this.game.n) {
        // 中间漏了：等整局发来
        break
      }
      this.queue.shift()
      if (q.n === this.game.n && legal(this.game, q.a, q.side)) this.apply(q.a, q.side)
    }
    if (this.game.phase === 'moving') return this.roll(dt)
    this.alpha = 1
    if (this.paused) return
    if (this.mode === 'online' && this.game.phase === 'aim') {
      this.clock = Math.max(0, this.clock - dt)
      if (this.clock === 0 && this.mine) this.do({ t: 'skip' })
    }
    if (this.game.phase === 'draw' && (this.mode !== 'online' || this.me === 0)) {
      this.drawAt -= dt
      if (this.drawAt <= 0) this.do({ t: 'next' })
    }
    if (this.mode === 'bot' && this.actor === 1 && (this.game.phase === 'aim' || this.game.phase === 'pick')) this.bot(dt)
  }

  private bot(dt: number) {
    this.waitBot -= dt
    if (this.game.phase === 'pick') {
      if (this.waitBot < -0.6) this.apply({ t: 'pick', card: this.game.offer[Math.floor(Math.random() * this.game.offer.length)] }, 1)
      return
    }
    if (this.waitBot > 0) return
    if (!this.plan) this.plan = think(this.game, 1, this.level)
    const a = this.plan
    if (a.t === 'flick') {
      const k = Math.min(1, -this.waitBot / 0.7)
      this.mateAim = { id: a.id, dx: a.dx * k, dy: a.dy * k, hop: a.hop }
      if (-this.waitBot < 0.95) return
    }
    this.plan = null
    this.apply(a, 1)
  }
  private plan: Action | null = null

  private roll(dt: number) {
    const pace = this.slow > 0 ? 0.32 : 1
    this.slow = Math.max(0, this.slow - dt)
    this.acc += Math.min(dt, 0.1) * pace
    while (this.acc >= STEP && this.game.phase === 'moving') {
      this.acc -= STEP
      this.hooks.before()
      const ev = tick(this.game)
      const last = [0, 1].some((s) => this.game.world.bodies.every((b) => b.side !== s || b.out))
      if (ev.outs.length && last) this.slow = 0.7
      this.hooks.event(ev)
    }
    this.alpha = Math.min(1, this.acc / STEP)
    if (this.game.phase === 'moving') return
    this.alpha = 1
    if (this.mode === 'online') {
      this.wire.send({ k: 'sum', match: this.match, n: this.game.n, d: digest(this.game) })
      this.compare()
    }
    this.stage()
  }
}
