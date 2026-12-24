// 电脑对手：看距离出手，掉出去了想办法回来。每一帧给一个按键组合。

import { BELL, DOWN, HALF, JUMP, LEFT, PUSH, RIGHT, pushReach, TALL, type Game, type Side } from './game'

export type Level = 'easy' | 'normal' | 'hard'
const REACT = { easy: 26, normal: 13, hard: 6 }
const NERVE = { easy: 0.02, normal: 0.06, hard: 0.13 } // 够得着时每帧多大机会出手

export class Bot {
  private seen: Game | null = null // 慢半拍看到的局面
  private wait = 0
  private hold = 0 // 还要按住推多少帧
  private jumpAt = 0
  private stray = 0
  private strayFor = 0
  private readonly side: Side
  private readonly level: Level
  private readonly rnd: () => number

  constructor(side: Side, level: Level, rnd: () => number = Math.random) {
    this.side = side
    this.level = level
    this.rnd = rnd
  }

  keys(g: Game): number {
    if (g.phase === 'pick') return g.loser === this.side && g.t >= 70 && g.t % 6 === 0 ? 32 * (1 + Math.floor(this.rnd() * 3)) : 0
    if (g.phase !== 'fight') return 0
    if (--this.wait <= 0 || !this.seen) {
      this.seen = g
      this.wait = REACT[this.level] * (0.6 + this.rnd() * 0.8)
    }
    const me = g.men[this.side]
    const foe = this.seen.men[1 - this.side]
    let k = 0
    if (this.jumpAt > 0) this.jumpAt--

    // 自己脚下还有没有台子：没有就赶紧回来
    const safe = g.floor.filter((p) => p.fall < 0 || g.clock < p.fall - 20)
    const spots = safe.length ? safe : g.floor
    const under = spots.some((p) => Math.abs(me.x - p.x) < p.w / 2 + 10 && p.y >= me.y - 14)
    if (me.move === 'hang') return me.t > 8 + this.rnd() * 20 && this.jumpAt === 0 ? ((this.jumpAt = 12), JUMP) : 0
    if (me.ground < 0 && !under) {
      let best = spots[0]
      for (const p of spots) if (gap(me.x, p) + Math.abs(p.y - me.y) * 0.4 < gap(me.x, best) + Math.abs(best.y - me.y) * 0.4) best = p
      k |= best.x > me.x ? RIGHT : LEFT
      if (me.vy > 2.5 && me.y > best.y - 40 && this.jumpAt === 0 && (this.level !== 'easy' || this.rnd() < 0.3)) {
        k |= JUMP
        this.jumpAt = 14
      } else if (me.vy < 0) k |= JUMP
      return k
    }

    if (this.hold > 0) {
      this.hold--
      return PUSH
    }
    const mine = me.ground >= 0 ? g.floor[me.ground] : null
    // 脚下这块要掉了，换一块
    if (mine && mine.fall >= 0 && spots.length && !spots.includes(mine)) {
      let best = spots[0]
      for (const p of spots) if (Math.abs(p.x - me.x) < Math.abs(best.x - me.x)) best = p
      k |= best.x > me.x ? RIGHT : LEFT
      if (this.jumpAt === 0 && (gap(me.x, mine) > -60 || best.y < me.y - 20)) {
        k |= JUMP
        this.jumpAt = 20
      }
      return k
    }
    const dx = foe.x - me.x
    const far = Math.abs(dx)
    const level = Math.abs(foe.y - me.y) < TALL * 0.75
    const faced = dx * me.face > 0
    if (far < pushReach(g, this.side) + HALF * 1.4 && level && me.move === 'free' && this.rnd() < NERVE[this.level] * (foe.move === 'wind' ? 1.6 : 1)) {
      this.hold = this.rnd() < 0.35 ? 18 + Math.floor(this.rnd() * 26) : 2
      return PUSH | (faced ? 0 : dx > 0 ? RIGHT : LEFT)
    }
    // 对方在蓄力就躲
    if (foe.move === 'wind' && far < 190 && level && this.rnd() < NERVE[this.level] * 1.2 && this.jumpAt === 0) {
      this.jumpAt = 24
      return JUMP | (this.rnd() < 0.5 ? (dx > 0 ? RIGHT : LEFT) : dx > 0 ? LEFT : RIGHT)
    }
    if (--this.strayFor <= 0) {
      this.strayFor = 20 + this.rnd() * 50
      this.stray = this.rnd() < (this.level === 'hard' ? 0.12 : 0.3) ? (this.rnd() < 0.5 ? -1 : 1) : 0
    }
    const want = this.stray || (far > 80 ? (dx > 0 ? 1 : -1) : 0)
    // 别自己走下去：前面没路而且对方不在那边的台子上，就停
    if (mine && want) {
      const edge = mine.x + (want * mine.w) / 2
      const room = (edge - me.x) * want
      if (room < 34) {
        const next = spots.find((p) => p !== mine && (p.x - me.x) * want > 0 && gap(me.x, p) < 240 && p.y > me.y - 150)
        if (next && this.jumpAt === 0 && !this.stray) {
          this.jumpAt = 26
          return JUMP | (want > 0 ? RIGHT : LEFT)
        }
        return k
      }
    }
    if (want) k |= want > 0 ? RIGHT : LEFT
    if (foe.y < me.y - 70 && far < 220 && this.jumpAt === 0 && me.ground >= 0 && this.rnd() < 0.06) {
      k |= JUMP
      this.jumpAt = 24
    } else if (me.vy < 0 && me.ground < 0) k |= JUMP
    if (foe.y > me.y + 90 && mine && mine.y < 60 && g.clock < BELL && this.rnd() < 0.03) k |= DOWN
    return k
  }
}

// 离台子边还有多远，在台子上方是负数
const gap = (x: number, p: { x: number; w: number }) => Math.abs(x - p.x) - p.w / 2
