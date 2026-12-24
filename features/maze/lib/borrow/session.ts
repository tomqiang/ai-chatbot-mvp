// 《借光》的一局，单机和联机共用。联机时每台设备只管自己的灯，把自己走到哪里告诉对方；
// 位置都是绝对的，丢了、重复了或者晚到了都能对上。

import type { Pair, PlayerInput } from '../types'
import type { Link, Msg } from '../link'
import { randomLevel, type Level, type RANDOM, type Who } from './level'
import { levels } from './levels'
import { moveTo, newBorrow, PING_TIME, stepBorrow, type Borrow, type BorrowEvent } from './rules'

export type Spec = { kind: 'level'; i: number } | { kind: 'random'; diff: keyof typeof RANDOM; seed: number } | { kind: 'daily'; date: string }

export const SAY = ['照这里', '等我', '过来', '好！'] as const

export function validSpec(v: unknown): v is Spec {
  if (!v || typeof v !== 'object') return false
  const s = v as { kind?: unknown; i?: unknown; diff?: unknown; seed?: unknown; date?: unknown }
  if (s.kind === 'level') return Number.isInteger(s.i) && (s.i as number) >= 0 && (s.i as number) < levels().length
  if (s.kind === 'random') return ['easy', 'normal', 'hard'].includes(s.diff as string) && Number.isInteger(s.seed)
  return s.kind === 'daily' && typeof s.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.date)
}

export function levelOf(spec: Spec): Level {
  if (spec.kind === 'level') return levels()[spec.i]
  if (spec.kind === 'random') return randomLevel(spec.seed, spec.diff, '随机迷宫')
  return randomLevel(dailySeed(spec.date), 'normal', '今日迷宫')
}

function dailySeed(date: string): number {
  return Number(date.replaceAll('-', '')) * 13
}

// 存成绩用的名字；随机图不存。
export function saveKey(spec: Spec): string | null {
  if (spec.kind === 'level') return `borrow:${spec.i + 1}`
  return spec.kind === 'daily' ? `borrow:${spec.date}` : null
}

export class BorrowSession {
  readonly link: Link | null
  game!: Borrow
  spec!: Spec
  epoch = 0
  dark: boolean // 只看得清自己灯照到的地方
  say: Pair<{ i: number; until: number } | null> = [null, null]
  private path: number[] = [] // 对方走过、还没播完的格子
  private seen = 0
  private n = 0

  constructor(spec: Spec, link: Link | null, o: { epoch?: number; dark?: boolean; announce?: boolean } = {}) {
    this.link = link
    this.dark = o.dark ?? !!link
    this.begin(spec, o.epoch ?? 1)
    if (link && o.announce !== false) this.announce()
  }

  get me(): Who {
    return this.link?.seat ?? 0
  }

  private begin(spec: Spec, epoch: number) {
    this.spec = spec
    this.epoch = epoch
    this.game = newBorrow(levelOf(spec), this.link ? [this.link.seat === 0, this.link.seat === 1] : [true, true])
    this.path = []
    this.seen = 0
    this.n = 0
    this.say = [null, null]
  }

  private announce() {
    this.link?.send({ k: 'go', game: 'borrow', e: this.epoch, spec: this.spec, dark: this.dark })
  }

  // 重来、下一关、换关：谁按都行，另一台跟着换。
  start(spec: Spec) {
    this.begin(spec, this.epoch + 1)
    this.announce()
  }

  setDark(dark: boolean) {
    this.dark = dark
    this.link?.send({ k: 'dark', dark })
  }

  shout(i: number) {
    const g = this.game
    const who = this.me
    this.say[who] = { i, until: g.time + PING_TIME }
    if (i === 0) g.ping[who] = { at: g.pos[who], until: g.time + PING_TIME }
    this.link?.send({ k: 'say', e: this.epoch, i, at: g.pos[who] })
  }

  private where(who: Who) {
    const g = this.game
    // 对方还没播完的走法也算走到了。
    const at = who !== this.me && this.path.length ? this.path[this.path.length - 1] : g.pos[who]
    return { at, steps: g.steps[who], got: g.got }
  }

  // 刚连上或者刷新回来：把整局的样子发给对方。
  sendAll() {
    this.link?.send({ k: 'full', game: 'borrow', e: this.epoch, spec: this.spec, dark: this.dark, all: [this.where(0), this.where(1)], won: this.game.won, n: this.n, yours: this.seen })
  }

  // 收到一条消息。返回 false 表示不是给这一局的。
  receive(m: Msg): boolean {
    const g = this.game
    const mate = (1 - this.me) as Who
    if (m.k === 'go' || m.k === 'full') {
      if (m.game !== 'borrow' || !validSpec(m.spec) || typeof m.e !== 'number') return false
      // 两个人同时换关时，轮次大的算数；一样大就听玩家 1 的。
      if (m.k === 'go' && (m.e > this.epoch || (m.e === this.epoch && this.me === 1))) {
        this.begin(m.spec, m.e)
        this.dark = m.dark !== false
      }
      if (m.k === 'full') this.restore(m)
      return true
    }
    if (m.k === 'need') {
      this.sendAll()
      return true
    }
    if (m.k === 'dark') {
      this.dark = m.dark === true
      return true
    }
    if (m.e !== this.epoch) return true
    const at = m.at
    if (typeof at !== 'number' || !Number.isInteger(at) || g.level.cells[at] === undefined || g.level.cells[at] === '#') return true
    if (m.k === 'mv' && typeof m.n === 'number' && m.n > this.seen) {
      this.seen = m.n
      this.path.push(at)
      if (typeof m.steps === 'number') g.steps[mate] = Math.max(g.steps[mate], m.steps)
      if (typeof m.got === 'number') this.merge(m.got)
    }
    if (m.k === 'say' && typeof m.i === 'number' && SAY[m.i]) {
      this.say[mate] = { i: m.i, until: g.time + PING_TIME }
      if (m.i === 0) g.ping[mate] = { at, until: g.time + PING_TIME }
    }
    if (m.k === 'won' && !g.won) {
      this.path = []
      for (const who of [0, 1] as Who[]) {
        g.pos[who] = g.from[who] = g.level.exit[who]
        g.t[who] = 1
      }
      if (typeof m.got === 'number') this.merge(m.got)
    }
    return true
  }

  private merge(got: number) {
    this.game.got |= got & ((1 << this.game.level.stars.length) - 1)
  }

  private restore(m: Msg) {
    const e = m.e as number
    if (e < this.epoch) return
    const all = m.all as { at?: unknown; steps?: unknown; got?: unknown }[] | undefined
    if (!Array.isArray(all) || all.length !== 2) return
    const fresh = e > this.epoch
    if (fresh) this.begin(m.spec as Spec, e)
    this.dark = m.dark !== false
    const g = this.game
    for (const who of [0, 1] as Who[]) {
      // 自己这边已经在玩了，就只听对方关于对方的那一半。
      if (who === this.me && !fresh) continue
      const { at, steps, got } = all[who]
      if (typeof at !== 'number' || g.level.cells[at] === undefined || g.level.cells[at] === '#') continue
      g.pos[who] = g.from[who] = g.safe[who] = at
      g.t[who] = 1
      if (typeof steps === 'number') g.steps[who] = steps
      if (typeof got === 'number') this.merge(got)
    }
    this.path = []
    // 接着原来的编号数，不然刷新后的走法会被当成旧消息。
    if (typeof m.n === 'number') this.seen = Math.max(this.seen, m.n)
    if (typeof m.yours === 'number') this.n = Math.max(this.n, m.yours)
    g.won = m.won === true || g.won
  }

  frame(dt: number, input: Pair<PlayerInput>): BorrowEvent[] {
    const g = this.game
    const me = this.me
    const events: BorrowEvent[] = []
    if (this.link) {
      const mate = (1 - me) as Who
      if (this.path.length && g.t[mate] === 1) {
        const to = this.path.shift()!
        // 正常是走到隔壁一格；差得远（刚重连）就直接放过去。
        const dx = Math.abs((to % g.level.w) - (g.pos[mate] % g.level.w))
        const dy = Math.abs(((to / g.level.w) | 0) - ((g.pos[mate] / g.level.w) | 0))
        if (dx + dy === 1) moveTo(g, mate, to, events)
        else {
          g.pos[mate] = g.from[mate] = to
        }
      }
      g.rush[mate] = 1 + this.path.length * 0.6
      if (input[me].action && !g.won) this.shout(0)
      input = me === 0 ? [{ ...input[0], action: false }, { dirs: [], action: false }] : [{ dirs: [], action: false }, { ...input[1], action: false }]
    }
    const before = g.pos[me]
    const steps = g.steps[me]
    const was = g.won
    events.push(...stepBorrow(g, dt, input))
    for (const who of [0, 1] as Who[]) {
      const s = this.say[who]
      if (s && s.until < g.time) this.say[who] = null
    }
    if (this.link && (g.pos[me] !== before || g.steps[me] !== steps)) {
      this.link.send({ k: 'mv', e: this.epoch, n: ++this.n, at: g.pos[me], steps: g.steps[me], got: g.got })
    }
    if (this.link && g.won && !was) this.link.send({ k: 'won', e: this.epoch, at: g.pos[me], got: g.got })
    return events
  }
}

