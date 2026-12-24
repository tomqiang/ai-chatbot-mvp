// 《拐角有人》接到外壳上：走路、跑、烟雾弹，开局前说清楚你是谁，局间报分。

import type { Dir } from '../types'
import type { Link, Msg } from '../link'
import type { Game, Play, Scene, Spec, Tools } from '../shell/game'
import { AMBER, INK, PAPER, round, text, wrap, type Ctx, type Rect } from '../shell/ui'
import { CORNER_THEMES, drawCorner, guardArt, newCornerView, ROLE_COLOR, thiefArt } from './draw'
import { ROUND } from './rules'
import { CornerSession, KINDS } from './session'

const TELL = {
  thief: ['你是小偷', '拿到宝石，从绿色的门溜出去。没出门就不算分，贪多贪少你说了算。', '轻轻走没有声音；跑得快，但是守卫听得见。'],
  guard: ['你是守卫', '小偷就在这栋房子里。用手电找到 TA，碰到就算抓住。', '听见脚步声会冒出圈圈；宝石被拿走，那里会响警报。你跑起来 TA 也听得见。'],
}

export class CornerPlay implements Play {
  readonly session: CornerSession
  theme = CORNER_THEMES[0]
  private tools: Tools
  private view = newCornerView()
  private shown = ''
  private far = false // 摇杆推到底了

  constructor(spec: Spec, link: Link | null, tools: Tools, o: { epoch: number; announce: boolean }) {
    this.tools = tools
    this.session = new CornerSession(spec, link, o)
  }

  get spec() {
    return this.session.spec
  }
  get epoch() {
    return this.session.epoch
  }
  get won() {
    return this.session.over
  }
  get title() {
    return this.session.role === 'thief' ? '你是小偷' : '你是守卫'
  }
  get back() {
    return this.theme.back
  }

  start(spec: Spec) {
    const old = (this.session.spec as { seed: number }).seed
    const s = spec as { kind: 'random'; diff: string; seed: number }
    this.session.start(s.seed === old ? { ...s, seed: (Math.random() * 1e9) | 0 } : s)
  }
  receive(m: Msg) {
    return this.session.receive(m)
  }
  sendAll() {
    this.session.sendAll()
  }

  readonly swipe = true

  private smokeSpot(v: Scene): Rect {
    const size = v.small ? 66 : 92
    return { x: v.w - size - 18, y: v.h - size - (v.small ? 30 : 50), w: size, h: size }
  }

  frame(v: Scene) {
    const s = this.session
    const { input } = v
    const key = `${s.epoch}:${s.round}`
    if (key !== this.shown) {
      this.shown = key
      this.view = newCornerView()
    }
    let dirs: Dir[] = []
    let action = false
    this.far = false
    if (v.live) {
      dirs = [...input.players[0].dirs, ...input.players[1].dirs].slice(0, 2)
      action = input.players[0].action || input.players[1].action
      for (const k of input.sticks) if (k && Math.hypot(k.x - k.ox, k.y - k.oy) > 43) this.far = true
      if (s.role === 'thief' && input.touch && v.ui.button('smoke', this.smokeSpot(v), '', { art: () => {} })) action = true
    }
    if (s.link.mateHere) s.frame(v.dt, dirs, input.shift || this.far, action)
    this.sound()
    drawCorner(v.c, s, this.view, v.box, { scale: v.scale, dt: v.dt, theme: this.theme, small: v.small })
    if (s.phase === 'ready') this.intro(v)
    if (s.phase === 'end' && !s.last && s.clock > 0.9) this.between(v)
    if (s.phase === 'end' && s.last && !s.over) this.shout(v, this.how())
  }

  private sound() {
    const s = this.session
    const { sounds } = this.tools
    for (const e of s.events) {
      if (e === 'gun') sounds.gate(true)
      if (e === 'gem') {
        if (s.role === 'thief') sounds.star(0)
        else sounds.ping(0)
      }
      if (e === 'heard') sounds.step(s.role === 'guard' ? 0 : 1)
      if (e === 'lit') sounds.fog(s.role === 'thief' ? 0 : 1)
      if (e === 'smoke') sounds.gate(false)
      if (e === 'caught') sounds.blocked()
      if (e === 'out') sounds.home(1)
      if (e === 'time') sounds.blocked()
    }
    s.events = []
  }

  private how(): string {
    const s = this.session
    const me = s.role === 'thief'
    if (s.how === 'out') return me ? `溜出去了，带走 ${s.won} 颗！` : `小偷带着 ${s.won} 颗跑了`
    if (s.how === 'caught') return me ? '被抓住了！' : '抓住了！'
    return me ? '时间到，没跑出去' : '时间到，守住了！'
  }

  private shout(v: Scene, s: string) {
    const { c } = v
    const w = Math.min(v.w - 30, 460)
    const y = v.h / 2 - 40
    round(c, (v.w - w) / 2, y, w, 80, 24)
    c.fillStyle = 'rgba(12,14,30,0.9)'
    c.fill()
    text(c, s, v.w / 2, y + 41, { size: 26, weight: 900, align: 'center', max: w - 30 })
  }

  private card(c: Ctx, w: number, h: number, pw: number, ph: number): Rect {
    c.fillStyle = 'rgba(6,8,20,0.62)'
    c.fillRect(0, 0, w, h)
    const r = { x: (w - pw) / 2, y: (h - ph) / 2, w: pw, h: ph }
    round(c, r.x, r.y, r.w, r.h, 26)
    c.fillStyle = '#1d2446'
    c.fill()
    c.strokeStyle = 'rgba(255,255,255,0.16)'
    c.lineWidth = 1.5
    c.stroke()
    return r
  }

  private intro(v: Scene) {
    const { c } = v
    const s = this.session
    const low = v.h < 420
    const pw = Math.min(520, v.w - 24)
    const r = this.card(c, v.w, v.h, pw, low ? 220 : 312)
    const [head, a, b] = TELL[s.role]
    const art = s.role === 'thief' ? (x: number, y: number, k: number) => thiefArt(c, x, y, k, 0, this.view.time * 8, 2) : (x: number, y: number, k: number) => guardArt(c, x, y, k, 0, this.view.time * 8)
    art(v.w / 2, r.y + (low ? 40 : 62), low ? 1 : 1.7)
    text(c, `第 ${s.round + 1} 局 · ${head}`, v.w / 2, r.y + (low ? 82 : 124), { size: low ? 20 : 26, weight: 900, align: 'center', color: ROLE_COLOR[s.role] })
    const size = low ? 14 : 17
    let y = r.y + (low ? 110 : 162)
    y += wrap(c, a, r.x + 28, y, pw - 56, size * 1.55, { size, color: PAPER }) * size * 1.55 + 4
    wrap(c, b, r.x + 28, y, pw - 56, size * 1.55, { size, color: 'rgba(245,240,226,0.72)' })
    const n = Math.max(1, Math.ceil(4.5 - s.clock))
    text(c, String(n), r.x + pw - 34, r.y + 34, { size: 30, weight: 900, align: 'center', color: AMBER })
  }

  private between(v: Scene) {
    const { c, ui } = v
    const s = this.session
    const low = v.h < 420
    const pw = Math.min(460, v.w - 24)
    const r = this.card(c, v.w, v.h, pw, low ? 196 : 262)
    const art = s.how === 'out' ? thiefArt : guardArt
    if (!low) art(c, v.w / 2, r.y + 54, 1.35, 0, this.view.time * 9, s.won)
    text(c, this.how(), v.w / 2, r.y + (low ? 38 : 114), { size: 24, weight: 900, align: 'center', max: pw - 40 })
    text(c, this.tally(), v.w / 2, r.y + (low ? 80 : 152), { size: 18, weight: 700, align: 'center', color: 'rgba(245,240,226,0.8)' })
    const b = { x: r.x + 26, y: r.y + r.h - 74, w: pw - 52, h: 50 }
    if (ui.button('round', b, '', { off: !s.link.mateHere, art: () => {} }) || (s.clock > 1.2 && (v.input.players[0].action || v.input.players[1].action))) s.next()
    round(c, b.x, b.y, b.w, b.h, 14)
    c.fillStyle = AMBER
    c.fill()
    text(c, `换你当${s.role === 'thief' ? '守卫' : '小偷'}（${Math.max(0, Math.ceil(9 - s.clock))}）`, v.w / 2, b.y + 26, { size: 18, weight: 800, align: 'center', color: INK })
  }

  private tally(): string {
    const { score, link } = this.session
    return `你 ${score[link.seat]} 颗 · 搭档 ${score[1 - link.seat]} 颗`
  }

  overlay(v: Scene) {
    const { c, input } = v
    const s = this.session
    if (s.phase !== 'run') return
    const color = ROLE_COLOR[s.role]
    if (s.role === 'thief') {
      const r = this.smokeSpot(v)
      if (input.touch) {
        const cx = r.x + r.w / 2
        const cy = r.y + r.h / 2
        c.globalAlpha = s.smokes ? 0.92 : 0.35
        c.fillStyle = 'rgba(16,19,40,0.85)'
        c.beginPath()
        c.arc(cx, cy, r.w / 2, 0, 7)
        c.fill()
        c.strokeStyle = '#d5d8e8'
        c.lineWidth = 3
        c.stroke()
        text(c, '烟雾弹', cx, cy, { size: r.w * 0.23, weight: 900, align: 'center', color: '#e8eaf4' })
        c.globalAlpha = 1
      }
    }
    input.sticks.forEach((k) => {
      if (!k) return
      c.globalAlpha = 0.5
      c.strokeStyle = this.far ? '#fff' : color
      c.lineWidth = this.far ? 5 : 3
      c.beginPath()
      c.arc(k.ox, k.oy, 52, 0, 7)
      c.stroke()
      c.globalAlpha = 0.8
      c.fillStyle = color
      c.beginPath()
      c.arc(k.x, k.y, 24, 0, 7)
      c.fill()
      c.globalAlpha = 1
      text(c, this.far ? '跑' : '走', k.x, k.y + 1, { size: 16, weight: 900, align: 'center', color: INK })
    })
  }

  marks(): [string, boolean][] {
    const s = this.session
    // 守卫只知道响过几次警报，也就是少了几颗
    return s.house.gems.map((_, i) => ['#ffe066', i < s.bag])
  }
  count(tiny: boolean) {
    const s = this.session
    const t = s.phase === 'ready' ? ROUND : Math.ceil(s.left)
    return { s: tiny ? `${t} 秒` : `${t} 秒 · 第 ${s.round + 1} / ${s.rounds} 局 · ${this.tally()}`, good: true }
  }
  result() {
    const s = this.session
    const [a, b] = s.score
    const winner = a === b ? null : a > b ? (0 as const) : (1 as const)
    return {
      stars: -1,
      score: 1,
      winner,
      head: winner === null ? '打平了！' : winner === s.link.seat ? '你赢了！' : '搭档赢了！',
      why: [`宝石 ${Math.max(a, b)} 比 ${Math.min(a, b)}`, `一共 ${s.rounds} 局`],
    }
  }
  badge(c: Ctx, x: number, y: number, k: number) {
    thiefArt(c, x, y, k, 0, this.view.time * 8, 3)
  }
  help() {
    return ''
  }
  helpOnline() {
    return this.session.role === 'thief' ? '方向键走 · 按住 Shift 跑 · 空格放烟雾弹' : '方向键走 · 按住 Shift 跑'
  }
}

export const CORNER: Game = {
  id: 'corner',
  name: '拐角有人',
  line: '小偷躲守卫，每局互换',
  tag: '一追一逃',
  color: '#a79bff',
  ready: true,
  duo: true,
  levels: () => [],
  kinds: Object.entries(KINDS).map(([id, k]) => [id, k.label]),
  rules: ['要两台设备，两个人看到的不一样，别偷看对方的屏幕。', '小偷看得见整栋房子，拿到宝石再溜出门才算分；守卫只有一支手电，靠光和声音抓人。', '每局 80 秒，下一局在同一栋房子里互换，最后比谁带走的宝石多。'],
  open: (spec, link, tools, o) => new CornerPlay(spec, link, tools, o),
}
