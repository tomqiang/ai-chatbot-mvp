// 一盘课桌乱斗从头到尾：和电脑、同一台电脑两个人、两台设备。不碰 DOM，也不管画面。

import { Bot, type Level } from './bot'
import { clone, newGame, step, type Event, type Fighter, type Game, type Side } from './game'
import { Netplay, type Wire } from './netplay'

export type Mode = 'menu' | 'bot' | 'pass' | 'online'

const TICK = 1 / 60

export interface Pose {
  x: number
  y: number
}

export class Session {
  mode: Mode = 'menu'
  me: Side = 0
  level: Level = 'normal'
  net: Netplay
  alpha = 1
  before: { men: Pose[]; floor: Pose[] } = { men: [], floor: [] }
  stuck = 0 // 等对方等了几秒
  counts = false // 这一盘是看着打完的。在结束画面刷新，不能把同一盘的输赢再记一次
  private solo: Game = newGame(1)
  private bot: Bot | null = null
  private acc = 0
  private slow = 0
  private readonly wire: Wire
  private readonly now: () => number

  constructor(wire: Wire, now: () => number = () => Date.now()) {
    this.wire = wire
    this.now = now
    this.net = new Netplay(wire, now)
    this.mark()
  }

  get game(): Game {
    return this.mode === 'online' ? this.net.game : this.solo
  }

  get paused(): boolean {
    return this.mode === 'online' && (this.wire.state !== 'on' || !this.net.ready)
  }

  startBot(level: Level) {
    this.mode = 'bot'
    this.me = 0
    this.level = level
    this.bot = new Bot(1, level)
    this.solo = newGame(this.now())
    this.reset()
  }

  startPass() {
    this.mode = 'pass'
    this.me = 0
    this.bot = null
    this.solo = newGame(this.now())
    this.reset()
  }

  startOnline(fresh: boolean) {
    this.me = this.wire.seat
    const was = this.mode
    this.mode = 'online'
    this.bot = null
    if (fresh) {
      if (this.me === 0) this.net.begin(this.now(), Math.max(this.now(), this.net.match + 1))
      else this.net.wait()
    } else if (was !== 'online') this.net.wait(true) // 刷新回来：等对方把整局发过来
    this.reset()
  }

  quit() {
    this.mode = 'menu'
    this.net = new Netplay(this.wire, this.now)
    this.solo = newGame(1)
    this.reset()
  }

  private reset() {
    this.counts = false
    this.acc = 0
    this.alpha = 1
    this.slow = 0
    this.stuck = 0
    this.mark()
  }

  private mark() {
    const pose = (p: Pose) => ({ x: p.x, y: p.y })
    this.before = { men: this.game.men.map((m: Fighter) => pose(m)), floor: this.game.floor.map(pose) }
  }

  // 每一帧画面叫一次。keys：自己的按键；second：同一台电脑上第二个人的按键。
  update(dt: number, keys: number, second: number): Event[] {
    for (const m of this.wire.take()) if (this.mode === 'online') this.net.hear(m)
    if (this.mode === 'menu') return []
    if (this.game.phase !== 'over' && !(this.mode === 'online' && !this.net.ready)) this.counts = true
    // 分出胜负的那一下慢一点看，两台设备都这么慢，不影响对齐
    this.slow = Math.max(0, this.slow - dt)
    this.acc += Math.min(dt, 0.1) * (this.slow > 0 ? 0.4 : 1)
    const out: Event[] = []
    let moved = false
    while (this.acc >= TICK) {
      this.acc -= TICK
      const t = this.game.tick
      const round = this.game.round
      this.mark()
      let ev: Event[]
      if (this.mode === 'online') ev = this.net.frame(keys)
      else {
        const b = this.bot ? this.bot.keys(this.solo.phase === 'fight' ? clone(this.solo) : this.solo) : second
        ev = step(this.solo, keys, b)
      }
      if (this.game.round !== round) this.mark()
      moved = moved || this.game.tick !== t
      for (const e of ev) if (e.t === 'out') this.slow = 0.55
      out.push(...ev)
    }
    this.stuck = moved || this.mode !== 'online' ? 0 : this.stuck + dt
    this.alpha = Math.min(1, this.acc / TICK)
    return out
  }
}
