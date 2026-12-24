// 《一人一半》接到外壳上：屏幕边的大按键、音效、换手和被撞时的提示。

import type { Dir, Pair } from '../types'
import type { Link, Msg } from '../link'
import type { Game, Play, Scene, Spec, Tools } from '../shell/game'
import { inside, round, text, width, type Rect } from '../shell/ui'
import { drawHalf, drawPad, HALF_THEMES, newHalfView, puff, type HalfView } from './draw'
import { KIND_NAMES, LEVELS } from './levels'
import { allCoins, birdAt, owns, spent, stars, type HalfState } from './rules'
import { HalfSession } from './session'

type Who = 0 | 1
interface Pad {
  who: Who
  dir: Dir
  r: Rect
}

const seconds = (ticks: number) => (ticks / 60).toFixed(1)

export class HalfPlay implements Play {
  readonly session: HalfSession
  theme = HALF_THEMES[0]
  private tools: Tools
  private view: HalfView = newHalfView()
  private time = 0
  private seen: { coins: number; falls: number; swapped: boolean; flag: number; won: boolean; at: number } | null = null
  private flash = 0 // 刚换手：大字提醒

  constructor(spec: Spec, link: Link | null, tools: Tools, o: { epoch: number; announce: boolean }) {
    this.tools = tools
    this.session = new HalfSession(spec, link, o)
  }

  get spec() {
    return this.session.spec
  }
  get epoch() {
    return this.session.epoch
  }
  get won() {
    return this.session.won
  }
  get title() {
    return this.session.level.name
  }
  get tip() {
    return this.session.level.tip
  }
  get back() {
    return this.theme.back
  }
  get ink() {
    return this.theme.ink
  }

  start(spec: Spec) {
    this.session.start(spec)
    this.fresh()
  }
  private fresh() {
    this.view = newHalfView()
    this.seen = null
    this.flash = 0
  }
  receive(m: Msg) {
    const e = this.session.epoch
    const ok = this.session.receive(m)
    if (this.session.epoch !== e) this.fresh()
    return ok
  }
  sendAll() {
    this.session.sendAll()
  }

  readonly rail = true

  private pads(v: Scene): { pads: Pad[]; box: Rect } {
    const s = this.session.state
    const { link, me } = this.session
    const tall = v.h > v.w * 1.05
    const { box } = v
    const out: Pad[] = []
    const level = (who: Who) => owns(s, who, 1) // 这个人现在管左右
    if (tall) {
      const zone = Math.min(230, v.h * 0.3)
      const inner = { x: box.x + 4, y: box.y, w: box.w - 8, h: box.h - zone }
      const top = inner.y + inner.h
      const add = (who: Who, x: number, w: number) => {
        const size = Math.min(link ? 104 : 76, (w - 10) / 2, (zone - 28) / 2)
        const cx = x + w / 2
        const cy = top + zone / 2
        if (level(who)) {
          out.push({ who, dir: 3, r: { x: cx - size - 6, y: cy - size / 2, w: size, h: size } })
          out.push({ who, dir: 1, r: { x: cx + 6, y: cy - size / 2, w: size, h: size } })
        } else {
          out.push({ who, dir: 0, r: { x: cx - size / 2, y: cy - size - 6, w: size, h: size } })
          out.push({ who, dir: 2, r: { x: cx - size / 2, y: cy + 6, w: size, h: size } })
        }
      }
      if (link) add(me, 12, v.w - 24)
      else {
        add(0, 12, v.w / 2 - 20)
        add(1, v.w / 2 + 8, v.w / 2 - 20)
      }
      return { pads: out, box: inner }
    }
    // 横屏：两边各留一条。联机时两边都是自己的键，用哪只手都行。
    const side = v.rail ? v.rail - 2 : Math.max(92, Math.min(v.input.touch ? 190 : 150, v.w * (v.small ? 0.19 : 0.13)))
    const inner = { x: box.x + side, y: box.y + 4, w: box.w - side * 2, h: box.h - 8 }
    const cy = box.y + box.h * (v.rail ? 0.64 : v.input.touch ? 0.62 : 0.5)
    const add = (who: Who, x: number, one: Dir | null) => {
      if (level(who)) {
        if (one !== null) {
          const size = Math.min(side - 24, 124)
          out.push({ who, dir: one, r: { x: x + (side - size) / 2, y: cy - size / 2, w: size, h: size } })
          return
        }
        const size = (side - 26) / 2
        out.push({ who, dir: 3, r: { x: x + 10, y: cy - size * 0.6, w: size, h: size * 1.2 } })
        out.push({ who, dir: 1, r: { x: x + 16 + size, y: cy - size * 0.6, w: size, h: size * 1.2 } })
      } else {
        const size = Math.min(side - 24, 100, box.h * 0.36)
        out.push({ who, dir: 0, r: { x: x + (side - size) / 2, y: cy - size - 6, w: size, h: size } })
        out.push({ who, dir: 2, r: { x: x + (side - size) / 2, y: cy + 6, w: size, h: size } })
      }
    }
    if (link) {
      add(me, box.x, 3)
      add(me, box.x + box.w - side, 1)
    } else {
      add(0, box.x, null)
      add(1, box.x + box.w - side, null)
    }
    return { pads: out, box: inner }
  }

  private keys(v: Scene, pads: Pad[]): Pair<Dir | -1> {
    const { link, me, state } = this.session
    return ([0, 1] as Who[]).map((who) => {
      if (link && who !== me) return -1
      const list = [...(link ? [...v.input.players[0].dirs, ...v.input.players[1].dirs] : v.input.players[who].dirs)]
      for (const f of v.input.fingers) {
        const p = pads.find((q) => q.who === who && inside({ x: q.r.x - 8, y: q.r.y - 8, w: q.r.w + 16, h: q.r.h + 16 }, f.x, f.y))
        if (p) list.unshift(p.dir)
      }
      return list.find((d) => owns(state, who, d)) ?? -1
    }) as Pair<Dir | -1>
  }

  // 声音和小动画看前后两帧有什么不一样；联机倒回重算时也不会重复响。
  private notice(s: HalfState) {
    const { sounds } = this.tools
    const l = this.session.level
    const [x, y] = birdAt(l, s)
    const now = { coins: s.coins, falls: s.falls, swapped: s.swapped, flag: s.flag, won: s.won > 0, at: s.to }
    const was = this.seen
    this.seen = now
    if (!was) return
    if (now.coins & ~was.coins) {
      sounds.star(0)
      puff(this.view, x + 0.5, y + 0.5, '#ffce3a')
    }
    if (now.falls > was.falls) {
      sounds.blocked()
      puff(this.view, x + 0.5, y + 0.5, '#8d86a5', 16)
      if (s.here === 3) this.tools.toast('没事，这一段石头会慢一点')
    }
    if (now.swapped !== was.swapped && s.hold) {
      sounds.gate(true)
      this.flash = 1.1
    }
    if (now.flag !== was.flag) {
      sounds.home(1)
      puff(this.view, x + 0.5, y + 0.5, '#4a90ff')
    }
    if (now.won && !was.won) puff(this.view, x + 0.5, y + 0.5, '#2fbf6a', 26)
    if (now.at !== was.at && now.falls === was.falls) sounds.step(s.dir % 2)
  }

  frame(v: Scene) {
    const g = this.session
    this.time += v.dt
    const { pads, box } = this.pads(v)
    g.frame(v.dt, this.keys(v, pads), v.live)
    this.notice(g.state)
    drawHalf(v.c, g.level, g.state, this.view, box, { scale: v.scale, time: this.time, dt: v.dt, theme: this.theme })
    this.flash = Math.max(0, this.flash - v.dt)
  }

  overlay(v: Scene) {
    const { c } = v
    const g = this.session
    const s = g.state
    const { pads } = this.pads(v)
    for (const p of pads) {
      const w = s.want[p.who]
      drawPad(c, p.r, p.who, p.dir, w.dir === p.dir && w.until === -1, this.theme.ink)
    }
    // 每个人管什么，写在按键上面
    for (const who of [0, 1] as Who[]) {
      const mine = pads.filter((p) => p.who === who)
      if (!mine.length || v.small) continue
      const sides = g.link && mine[0].r.x !== mine[mine.length - 1].r.x && !(v.h > v.w * 1.05) ? [mine[0], mine[mine.length - 1]] : [mine[0]]
      for (const p of sides) {
        const cx = sides.length > 1 ? p.r.x + p.r.w / 2 : (Math.min(...mine.map((q) => q.r.x)) + Math.max(...mine.map((q) => q.r.x + q.r.w))) / 2
        text(c, `${g.link ? '你管' : `玩家 ${who + 1} 管`}${owns(s, who, 1) ? '左右' : '上下'}`, cx, Math.min(...mine.map((q) => q.r.y)) - 22, { size: 16, weight: 800, align: 'center', color: this.theme.ink })
      }
    }
    if (g.waiting) this.banner(v, '准备……')
    else if (this.flash > 0) this.banner(v, g.link ? `换手！你管${owns(s, g.me, 1) ? '左右' : '上下'}` : '换手！')
  }

  private banner(v: Scene, s: string) {
    const { c } = v
    const size = v.small ? 24 : 38
    const w = width(c, s, size, 900) + size * 1.6
    const y = v.box.y + v.box.h * 0.16
    round(c, (v.w - w) / 2, y - size, w, size * 2, size)
    c.fillStyle = '#7a63f1'
    c.fill()
    c.strokeStyle = '#fff'
    c.lineWidth = 3
    c.stroke()
    text(c, s, v.w / 2, y + 2, { size, weight: 900, align: 'center', color: '#fff' })
  }

  marks(): [string, boolean][] {
    const { level, state } = this.session
    return level.coins.map((_, i) => ['#f0a814', (state.coins & (1 << i)) !== 0])
  }
  count() {
    const s = this.session.state
    return { s: `${seconds(spent(s))} 秒 · 摔 ${s.falls} 次`, good: true }
  }
  result() {
    const { level, state } = this.session
    return {
      stars: stars(level, state),
      score: Math.max(1, Math.round(spent(state) / 6)),
      head: '到家了！',
      why: [`${seconds(spent(state))} 秒`, allCoins(level, state) ? '金币捡齐了' : '还有金币没捡', state.falls ? `摔了 ${state.falls} 次` : '一次都没摔'],
    }
  }
  help(who: Who, pad: boolean) {
    const s = this.session.state
    const h = owns(s, who, 1)
    if (pad) return `手柄 ${h ? '← →' : '↑ ↓'}`
    return who ? (h ? '按 ← →' : '按 ↑ ↓') : h ? '按 A D' : '按 W S'
  }
  helpOnline() {
    return owns(this.session.state, this.session.me, 1) ? '按 ← → 或 A D' : '按 ↑ ↓ 或 W S'
  }
}

export const HALF: Game = {
  id: 'half',
  name: '一人一半',
  line: '一个管左右，一个管上下',
  tag: '合作',
  color: '#5cc3df',
  ready: true,
  levels: () => LEVELS,
  kinds: KIND_NAMES,
  open: (spec, link, tools, o) => new HalfPlay(spec, link, tools, o),
}

