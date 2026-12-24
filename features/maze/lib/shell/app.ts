// 双人迷宫的外壳：主页、选关、一局、暂停和过关。只管“这一帧画什么、按了什么”，
// 不碰浏览器，所以测试里可以一帧一帧地跑，也可以把每个画面存成图片看。

import type { Link } from '../link'
import { drawBorrow, burst, drawLamp, newView, type BorrowView } from '../borrow/draw'
import { levels } from '../borrow/levels'
import { allStars, rating, showHint, total, type BorrowEvent } from '../borrow/rules'
import { BorrowSession, SAY, saveKey, type Spec } from '../borrow/session'
import { RANDOM, type Who } from '../borrow/level'
import { THEMES } from '../borrow/themes'
import type { InputFrame } from './input'
import type { Progress } from './progress'
import { AMBER, JADE, LAMP, PAPER, UI, round, star, text, width, type Ctx, type Rect } from './ui'

const MUTE = 'rgba(245,240,226,0.66)'
const FAINT = 'rgba(245,240,226,0.42)'

type Screen = 'home' | 'levels' | 'play'

export interface Sounds {
  on: boolean
  tap(): void
  step(who: number): void
  fog(who: number): void
  star(who: number): void
  blocked(): void
  ping(who: number): void
  gate(open: boolean): void
  home(who: number): void
  win(): void
}

export interface Card {
  id: string
  name: string
  line: string
  tag: string
  color: string
  ready: boolean
}

export const CARDS: Card[] = [
  { id: 'borrow', name: '借光', line: '你的灯只能给搭档开路', tag: '合作', color: AMBER, ready: true },
  { id: 'half', name: '一人一半', line: '一个管左右，一个管上下', tag: '合作', color: '#ff7f9e', ready: false },
  { id: 'push', name: '推墙', line: '推动整行整列，抢先拿宝', tag: '对战', color: '#7fcf6a', ready: false },
  { id: 'corner', name: '拐角有人', line: '小偷躲守卫，每局互换', tag: '一追一逃', color: '#a79bff', ready: false },
]

export class MazeApp {
  ui = new UI()
  screen: Screen = 'home'
  theme = THEMES[0]
  session: BorrowSession | null = null
  paused = false
  link: Link | null = null
  progress: Progress
  sounds: Sounds
  today: () => string
  random: () => number
  private view: BorrowView = newView()
  private wonAt = 0
  private best = { stars: 0, record: false }
  private toast: { s: string; until: number } | null = null
  private told = { fog: 0, gate: 0 }
  private lastFrame: InputFrame | null = null

  constructor(o: { progress: Progress; sounds: Sounds; today: () => string; random?: () => number }) {
    this.progress = o.progress
    this.sounds = o.sounds
    this.today = o.today
    this.random = o.random ?? Math.random
    this.sounds.on = this.progress.settings.sound
    this.ui.sounds = o.sounds
    this.ui.focus = 'card:borrow'
  }

  // 在一局里（没暂停、没过关）：方向键和摇杆归玩家。
  get playing(): boolean {
    return this.screen === 'play' && !this.paused && !!this.session && !this.session.game.won
  }

  start(spec: Spec) {
    if (this.session) this.session.start(spec)
    else this.session = new BorrowSession(spec, this.link, { dark: this.progress.settings.dark })
    this.enter()
  }

  private enter() {
    this.screen = 'play'
    this.paused = false
    this.wonAt = 0
    this.view = newView()
    this.toast = null
    this.ui.focus = ''
  }

  private quit() {
    this.session = null
    this.paused = false
    this.toLevels()
  }

  // 用键盘或手柄时，先停在第一个还没过的关上。
  private toLevels() {
    this.screen = 'levels'
    const i = levels().findIndex((_, k) => !this.progress.scores[`borrow:${k + 1}`])
    this.ui.focus = `level:${Math.max(0, i)}`
  }

  frame(c: Ctx, w: number, h: number, scale: number, dt: number, input: InputFrame) {
    this.lastFrame = input
    this.ui.begin(c, w, h, dt, input)
    c.fillStyle = this.screen === 'play' ? this.theme.back : '#14172b'
    c.fillRect(0, 0, w, h)
    if (this.screen === 'home') this.home(c, w, h)
    else if (this.screen === 'levels') this.levelMenu(c, w, h)
    else this.play(c, w, h, scale, dt, input)
  }

  private sky(c: Ctx, w: number, h: number) {
    const t = this.ui.time
    for (const [who, x] of [[0, 0.16], [1, 0.86]] as [Who, number][]) {
      const g = c.createRadialGradient(w * x, h * 0.2, 0, w * x, h * 0.2, Math.max(w, h) * 0.5)
      g.addColorStop(0, who ? 'rgba(79,227,193,0.13)' : 'rgba(255,182,72,0.15)')
      g.addColorStop(1, 'rgba(0,0,0,0)')
      c.fillStyle = g
      c.fillRect(0, 0, w, h)
    }
    for (let i = 0; i < 26; i++) {
      const x = ((i * 0.6180339 + t * 0.004 * (1 + (i % 3))) % 1) * w
      const y = ((i * 0.7548776 + Math.sin(t * 0.3 + i) * 0.01) % 1) * h
      c.fillStyle = i % 2 ? 'rgba(255,225,150,0.5)' : 'rgba(180,255,230,0.42)'
      c.globalAlpha = 0.5 + 0.5 * Math.sin(t * 1.4 + i * 1.7)
      c.beginPath()
      c.arc(x, y, 1.7, 0, 7)
      c.fill()
    }
    c.globalAlpha = 1
  }

  private home(c: Ctx, w: number, h: number) {
    this.sky(c, w, h)
    const narrow = w < 720
    const pad = narrow ? 18 : Math.max(28, w * 0.05)
    const top = narrow ? 34 : Math.max(44, h * 0.09)
    text(c, '双人迷宫', w / 2, top, { size: narrow ? 30 : 44, weight: 900, align: 'center' })
    text(c, '四个迷宫，都要两个人才走得出去', w / 2, top + (narrow ? 32 : 46), { size: narrow ? 14 : 17, color: MUTE, align: 'center' })
    const y0 = top + (narrow ? 62 : 86)
    const cols = narrow ? 1 : w < 1080 ? 2 : 4
    const rows = Math.ceil(CARDS.length / cols)
    const gap = narrow ? 12 : 20
    const cw = Math.min(cols === 4 ? 300 : 460, (w - pad * 2 - gap * (cols - 1)) / cols)
    const ch = Math.min(cols === 4 ? 380 : 260, (h - y0 - 26 - gap * (rows - 1)) / rows)
    const x0 = (w - cw * cols - gap * (cols - 1)) / 2
    const lift = Math.max(0, (h - y0 - 26 - ch * rows - gap * (rows - 1)) / 3)
    CARDS.forEach((card, i) => {
      const r = { x: x0 + (i % cols) * (cw + gap), y: y0 + lift + Math.floor(i / cols) * (ch + gap), w: cw, h: ch }
      const go = this.ui.button(`card:${card.id}`, r, card.name, { off: !card.ready, art: (cc, rr) => this.card(cc, rr, card) })
      if (go && card.id === 'borrow') this.toLevels()
    })
  }

  private card(c: Ctx, r: Rect, card: Card) {
    const flat = r.h < 150
    c.save()
    c.globalAlpha = card.ready ? 1 : 0.62
    round(c, r.x, r.y, r.w, r.h, 22)
    c.fillStyle = '#1e2340'
    c.fill()
    c.save()
    c.clip()
    const art = flat ? { x: r.x, y: r.y, w: r.h * 1.1, h: r.h } : { x: r.x, y: r.y, w: r.w, h: r.h - 108 }
    c.beginPath()
    c.rect(art.x, art.y, art.w, art.h)
    c.clip()
    this.cardArt(c, art, card.id)
    c.restore()
    c.strokeStyle = card.ready ? `${card.color}88` : 'rgba(255,255,255,0.1)'
    c.lineWidth = 1.5
    round(c, r.x, r.y, r.w, r.h, 22)
    c.stroke()
    const x = flat ? r.x + r.h * 1.1 + 16 : r.x + 20
    const y = flat ? r.y + r.h / 2 - 14 : r.y + r.h - 74
    const room = r.x + r.w - x - 14
    text(c, card.name, x, y, { size: flat ? 20 : 26, weight: 900 })
    const tw = width(c, card.name, flat ? 20 : 26, 900)
    const tag = card.ready ? card.tag : '正在做'
    const pw = width(c, tag, 12, 700) + 16
    round(c, x + tw + 10, y - 11, pw, 22, 11)
    c.fillStyle = `${card.color}2e`
    c.fill()
    text(c, tag, x + tw + 18, y + 1, { size: 12, weight: 700, color: card.color })
    text(c, card.line, x, y + (flat ? 28 : 34), { size: flat ? 13 : 15, color: MUTE, max: room })
    c.restore()
  }

  private cardArt(c: Ctx, a: Rect, id: string) {
    const t = this.ui.time
    const cx = a.x + a.w / 2
    const cy = a.y + a.h / 2
    const s = Math.min(a.w / 260, a.h / 200)
    if (id === 'borrow') {
      c.fillStyle = '#232a55'
      c.fillRect(a.x, a.y, a.w, a.h)
      for (const [who, dx] of [[0, -56], [1, 56]] as [Who, number][]) {
        const g = c.createRadialGradient(cx + dx * s, cy, 0, cx + dx * s, cy, 120 * s)
        g.addColorStop(0, who ? 'rgba(79,227,193,0.75)' : 'rgba(255,182,72,0.8)')
        g.addColorStop(1, 'rgba(0,0,0,0)')
        c.fillStyle = g
        c.fillRect(a.x, a.y, a.w, a.h)
      }
      c.fillStyle = '#5b659c'
      const T = 44 * s
      c.fillRect(cx - T / 2, a.y, T, cy - T * 0.7 - a.y)
      c.fillRect(cx - T / 2, cy + T * 0.7, T, a.y + a.h - cy)
      c.strokeStyle = PAPER
      c.lineWidth = 3 * s
      c.setLineDash([8 * s, 7 * s])
      c.lineDashOffset = -t * 14
      round(c, cx - T / 2, cy - T / 2, T, T, 8 * s)
      c.stroke()
      c.setLineDash([])
      drawLamp(c, cx - 60 * s, cy, 1.5 * s, 0, [1, 0], 1 + Math.sin(t * 2.2))
      drawLamp(c, cx + 60 * s, cy, 1.5 * s, 1, [-1, 0], 1 + Math.sin(t * 2.2 + 1))
      return
    }
    const color = CARDS.find((k) => k.id === id)!.color
    c.fillStyle = `${color}24`
    c.fillRect(a.x, a.y, a.w, a.h)
    c.strokeStyle = color
    c.lineWidth = 7 * s
    c.lineCap = 'round'
    c.lineJoin = 'round'
    c.beginPath()
    const P = (x: number, y: number) => [cx + x * s, cy + y * s] as const
    if (id === 'half') {
      for (const [x, y, dx, dy] of [[-46, 0, -1, 0], [46, 0, 1, 0], [0, -46, 0, -1], [0, 46, 0, 1]]) {
        c.moveTo(...P(x * 0.45, y * 0.45))
        c.lineTo(...P(x, y))
        c.moveTo(...P(x - dx * 14 + dy * 13, y - dy * 14 + dx * 13))
        c.lineTo(...P(x, y))
        c.lineTo(...P(x - dx * 14 - dy * 13, y - dy * 14 - dx * 13))
      }
    } else if (id === 'push') {
      for (let y = -1; y < 2; y++) for (let x = -1; x < 2; x++) {
        const o = y === 0 ? 16 : 0
        c.moveTo(...P(x * 38 - 13 + o, y * 38 - 13))
        c.lineTo(...P(x * 38 + 13 + o, y * 38 - 13))
        c.lineTo(...P(x * 38 + 13 + o, y * 38 + 13))
        c.lineTo(...P(x * 38 - 13 + o, y * 38 + 13))
        c.lineTo(...P(x * 38 - 13 + o, y * 38 - 13))
      }
    } else {
      c.moveTo(...P(-60, -34))
      c.lineTo(...P(-6, -34))
      c.lineTo(...P(-6, 44))
      c.moveTo(...P(26, -34))
      c.lineTo(...P(26, 10))
      c.lineTo(...P(64, 10))
    }
    c.stroke()
  }

  private header(c: Ctx, w: number, title: string): boolean {
    const back = this.ui.button('back', { x: 16, y: 14, w: 84, h: 42 }, '← 返回', { kind: 'ghost', size: 15 })
    text(c, title, w / 2, 36, { size: 24, weight: 900, align: 'center' })
    return back || this.ui.input.menu.back
  }

  private levelMenu(c: Ctx, w: number, h: number) {
    this.sky(c, w, h)
    if (this.header(c, w, '借光')) {
      this.screen = 'home'
      this.ui.focus = 'card:borrow'
      return
    }
    const list = levels()
    const wide = w >= 900 || (w >= 640 && w > h * 1.35)
    const pad = wide ? Math.max(w >= 900 ? 28 : 16, (w - 1160) / 2) : 16
    const side = wide ? Math.min(300, w * 0.28) : 0
    const gap = w >= 900 ? 16 : 10
    const cols = w < 520 ? 3 : 4
    const rows = Math.ceil(list.length / cols)
    const gw = w - pad * 2 - (wide ? side + 32 : 0)
    const bw = (gw - gap * (cols - 1)) / cols
    const below = wide ? 16 : 176
    const bh = Math.min(wide ? 150 : 110, (h - (wide ? 72 : 84) - below - gap * (rows - 1)) / rows)
    const y0 = wide ? 72 + Math.max(0, (h - 72 - 24 - bh * rows - gap * (rows - 1)) / 3) : 80
    list.forEach((level, i) => {
      const r = { x: pad + (i % cols) * (bw + gap), y: y0 + Math.floor(i / cols) * (bh + gap), w: bw, h: bh }
      const got = this.progress.scores[`borrow:${i + 1}`]?.stars ?? 0
      const hit = this.ui.button(`level:${i}`, r, level.name, {
        art: (cc) => {
          round(cc, r.x, r.y, r.w, r.h, 16)
          cc.fillStyle = got ? '#2a3160' : '#1e2340'
          cc.fill()
          cc.strokeStyle = got === 3 ? `${AMBER}aa` : 'rgba(255,255,255,0.1)'
          cc.lineWidth = 1.5
          cc.stroke()
          const m = r.y + r.h / 2
          const k = Math.min(1, r.h / 110)
          text(cc, String(i + 1), r.x + r.w / 2, m - 30 * k, { size: 26 * k, weight: 900, align: 'center', color: got ? PAPER : MUTE })
          text(cc, level.name, r.x + r.w / 2, m + 2 * k, { size: 15 * Math.max(0.8, k), weight: 700, align: 'center', max: r.w - 12, color: got ? PAPER : MUTE })
          for (let s = 0; s < 3; s++) star(cc, r.x + r.w / 2 + (s - 1) * 24 * k, m + 33 * k, 9 * k, s < got ? AMBER : 'rgba(255,255,255,0.14)')
        },
      })
      if (hit) this.start({ kind: 'level', i })
    })
    const date = this.today()
    const done = this.progress.scores[`borrow:${date}`]
    const daily = (r: Rect) => {
      const hit = this.ui.button('daily', r, '今日迷宫', {
        art: (cc) => {
          round(cc, r.x, r.y, r.w, r.h, 18)
          const g = cc.createLinearGradient(r.x, r.y, r.x + r.w, r.y + r.h)
          g.addColorStop(0, '#5a3a24')
          g.addColorStop(1, '#1d4a48')
          cc.fillStyle = g
          cc.fill()
          const two = r.h > 74
          text(cc, '今日迷宫', r.x + 18, r.y + (two ? 32 : r.h / 2), { size: 20, weight: 900 })
          const s = done ? `最少 ${done.steps} 步` : '每天一张新的'
          if (two) text(cc, s, r.x + 18, r.y + 62, { size: 14, color: MUTE, max: r.w - 30 })
          if (two && done) for (let k = 0; k < 3; k++) star(cc, r.x + r.w - 72 + k * 24, r.y + 32, 9, k < done.stars ? AMBER : 'rgba(255,255,255,0.18)')
        },
      })
      if (hit) this.start({ kind: 'daily', date })
    }
    const kinds = Object.keys(RANDOM) as (keyof typeof RANDOM)[]
    const roll = (diff: keyof typeof RANDOM) => this.start({ kind: 'random', diff, seed: (this.random() * 1e9) | 0 })
    if (wide) {
      const x = w - pad - side
      const all = bh * rows + gap * (rows - 1)
      const low = all < 330 // 横着的手机：矮，挤一点
      const dh = low ? Math.min(76, all * 0.3) : 92
      daily({ x, y: y0, w: side, h: dh })
      const from = y0 + dh + (low ? 10 : 52)
      if (!low) text(c, '随机迷宫', x + 2, y0 + dh + 30, { size: 16, weight: 800, color: MUTE })
      const step = Math.min(62, (y0 + all - from + 8) / 3)
      kinds.forEach((k, i) => {
        if (this.ui.button(`rnd:${k}`, { x, y: from + i * step, w: side, h: step - 10 }, low ? `随机 ${RANDOM[k].label}` : RANDOM[k].label, { size: low ? 14 : 16 })) roll(k)
      })
    } else {
      const y = y0 + rows * (bh + gap) + 4
      daily({ x: pad, y, w: w - pad * 2, h: 64 })
      const rw = (w - pad * 2 - gap * 2) / 3
      kinds.forEach((k, i) => {
        if (this.ui.button(`rnd:${k}`, { x: pad + i * (rw + gap), y: y + 74, w: rw, h: 46 }, `随机 ${RANDOM[k].label}`, { size: 14 })) roll(k)
      })
    }
  }

  private react(events: BorrowEvent[]) {
    const s = this.session!
    const g = s.game
    const at = (who: Who) => [(g.pos[who] % g.level.w) + 0.5, ((g.pos[who] / g.level.w) | 0) + 0.5] as const
    for (const e of events) {
      if (e.type === 'step') this.sounds.step(e.who)
      if (e.type === 'fog') this.sounds.fog(e.who)
      if (e.type === 'ping') this.sounds.ping(e.who)
      if (e.type === 'gate') this.sounds.gate(e.open)
      if (e.type === 'home') this.sounds.home(e.who)
      if (e.type === 'star') {
        this.sounds.star(e.who)
        const [x, y] = at(e.who)
        burst(this.view, x, y, LAMP[e.who])
      }
      if (e.type === 'blocked') {
        this.sounds.blocked()
        const gate = e.why === 'gate'
        const n = gate ? ++this.told.gate : ++this.told.fog
        // 前几次撞上时说清楚为什么，之后就不啰嗦了。
        if (n <= 4) this.say(gate ? '石门关着：要有人踩住同样花纹的石板' : e.why === 'stuck' ? '灯没了，等搭档照回来' : '自己的灯照不开雾，要搭档的灯照到')
      }
      if (e.type === 'win') this.finish()
    }
  }

  private say(s: string) {
    this.toast = { s, until: this.ui.time + 2.6 }
  }

  private finish() {
    const s = this.session!
    const g = s.game
    this.wonAt = this.ui.time
    this.sounds.win()
    for (const who of [0, 1] as Who[]) burst(this.view, (g.level.exit[who] % g.level.w) + 0.5, ((g.level.exit[who] / g.level.w) | 0) + 0.5, LAMP[who], 26)
    const key = saveKey(s.spec)
    const stars = rating(g)
    const old = key ? this.progress.scores[key] : undefined
    this.best = { stars, record: !!old && total(g) < old.steps }
    if (key) this.progress.record(key, { stars, steps: total(g) })
    this.ui.focus = 'next'
  }

  private play(c: Ctx, w: number, h: number, scale: number, dt: number, input: InputFrame) {
    const s = this.session!
    const online = !!s.link
    if (input.menu.back && !s.game.won) {
      this.paused = !this.paused
      this.ui.focus = this.paused ? 'resume' : ''
      input.menu.back = false
    }
    const small = w < 720 || h < 480
    const top = small ? 44 : 56
    const bottom = small ? 26 : 44

    // 触屏的动作键
    const touch = input.touch
    if (this.playing && touch) {
      const size = small ? 58 : 76
      const spots: [Who, number][] = online ? [[s.me, w - size - 18]] : [[0, 18], [1, w - size - 18]]
      for (const [who, x] of spots) {
        const r = { x, y: h - size - (small ? 30 : 52), w: size, h: size }
        if (this.ui.button(`ping:${who}`, r, '', { art: () => {} })) input.players[who].action = true
      }
    }
    if (this.playing) {
      if (input.menu.restart) s.start(s.spec)
      if (input.menu.hint) this.hint()
    }
    const idle = { dirs: [], action: false }
    const live = !this.paused || online // 联机时一个人打开菜单，另一个人还能走
    const events = live ? s.frame(dt, this.paused ? [idle, idle] : online ? this.mine(input) : input.players) : []
    this.react(events)

    const box = { x: 4, y: top, w: w - 8, h: h - top - bottom }
    drawBorrow(c, s.game, this.view, box, {
      scale,
      time: this.ui.time,
      dt,
      own: online && s.dark && !s.game.won ? s.me : null,
      say: s.say,
      words: SAY,
      theme: this.theme,
    })
    this.bar(c, w, top, small)
    this.foot(c, w, h, bottom, small, online)
    if (this.playing && touch) this.touchArt(c, w, h, small, online, input)
    if (this.toast && this.toast.until > this.ui.time) {
      const tw = Math.min(w - 24, width(c, this.toast.s, 16, 700) + 36)
      const y = h - bottom - 52
      round(c, (w - tw) / 2, y, tw, 40, 20)
      c.fillStyle = 'rgba(10,12,28,0.9)'
      c.fill()
      text(c, this.toast.s, w / 2, y + 21, { size: 16, weight: 700, align: 'center', max: tw - 24 })
    }
    if (s.game.won) this.won(c, w, h)
    else if (this.paused) this.pause(c, w, h, online)
  }

  // 联机时这台设备只有一个人：两边的键、哪一只手柄、哪半边屏幕都算他的。
  private mine(input: InputFrame): InputFrame['players'] {
    const me = this.session!.me
    const both = { dirs: [...input.players[0].dirs, ...input.players[1].dirs].slice(0, 2), action: input.players[0].action || input.players[1].action }
    const none = { dirs: [], action: false }
    return me === 0 ? [both, none] : [none, both]
  }

  private hint() {
    if (showHint(this.session!.game)) this.say('照着数字走')
    else this.say('现在没有提示')
  }

  private bar(c: Ctx, w: number, top: number, small: boolean) {
    const s = this.session!
    const g = s.game
    const y = top / 2
    const tiny = w < 480
    const name = s.spec.kind !== 'level' ? g.level.name : tiny ? String(s.spec.i + 1) : `${s.spec.i + 1}  ${g.level.name}`
    const ns = small ? 15 : 19
    const nw = Math.min(w * 0.26, width(c, name, ns, 800))
    text(c, name, 14, y, { size: ns, weight: 800, max: w * 0.26 })
    const bw = small ? 44 : 72
    const bh = small ? 34 : 40
    // 中间：星星和步数，夹在名字和按钮之间
    const n = g.level.stars.length
    const gap = small ? 18 : 24
    const steps = tiny ? `${total(g)}/${g.level.par}` : `${total(g)} / ${g.level.par} 步`
    const size = small ? 14 : 17
    const all = n * gap + 12 + width(c, steps, size, 800)
    const lo = 14 + nw + 10
    const hi = w - 10 - 3 * bw - 26
    let x = Math.max(lo, Math.min(w / 2 - all / 2, hi - all))
    g.level.stars.forEach((st, i) => {
      const got = g.got & (1 << i)
      star(c, x + gap / 2, y, small ? 7 : 9, got ? LAMP[st.who] : 'rgba(255,255,255,0.16)')
      if (!got) {
        c.strokeStyle = LAMP[st.who]
        c.globalAlpha = 0.5
        c.lineWidth = 1.2
        c.stroke()
        c.globalAlpha = 1
      }
      x += gap
    })
    text(c, steps, x + 12, y, { size, weight: 800, color: total(g) <= g.level.par ? PAPER : FAINT })
    const items: [string, string, () => void][] = [
      ['pause', small ? '☰' : '菜单', () => { this.paused = true; this.ui.focus = 'resume' }],
      ['again', small ? '↺' : '重来', () => s.start(s.spec)],
      ['hint', small ? '?' : '提示', () => this.hint()],
    ]
    items.forEach(([id, label, run], i) => {
      const r = { x: w - 10 - (i + 1) * bw - i * 8, y: y - bh / 2, w: bw, h: bh }
      if (this.ui.button(id, r, label, { kind: 'ghost', size: small ? 16 : 15, off: !this.playing }) && this.playing) run()
    })
  }

  private foot(c: Ctx, w: number, h: number, bottom: number, small: boolean, online: boolean) {
    const s = this.session!
    const y = h - bottom / 2
    const tip = s.game.level.tip
    const touch = this.lastFrame?.touch
    const pads = this.lastFrame?.pads ?? 0
    if (tip) text(c, tip, w / 2, y, { size: small ? 12 : 16, weight: 600, align: 'center', color: PAPER, max: small || touch ? w - 24 : w * 0.46 })
    if (touch || small) return
    if (online) {
      text(c, 'WASD 或方向键走路 · 空格喊「照这里」', 14, y, { size: 13, color: LAMP[s.me], max: w * 0.26 })
      return
    }
    const swap = this.progress.settings.swapPads
    const left = pads >= 2 || (pads === 1 && swap) ? '手柄走路 · ✕ 喊「照这里」' : 'WASD 走路 · E 喊「照这里」'
    const right = pads >= 2 || (pads === 1 && !swap) ? '手柄走路 · ✕ 喊「照这里」' : '方向键走路 · 回车喊「照这里」'
    text(c, left, 14, y, { size: 13, color: AMBER, max: w * 0.25 })
    text(c, right, w - 14, y, { size: 13, color: JADE, align: 'right', max: w * 0.25 })
  }

  private touchArt(c: Ctx, w: number, h: number, small: boolean, online: boolean, input: InputFrame) {
    const s = this.session!
    const size = small ? 58 : 76
    const spots: [Who, number][] = online ? [[s.me, w - size - 18]] : [[0, 18], [1, w - size - 18]]
    for (const [who, x] of spots) {
      const cx = x + size / 2
      const cy = h - size / 2 - (small ? 30 : 52)
      c.globalAlpha = 0.85
      c.fillStyle = 'rgba(16,19,40,0.8)'
      c.beginPath()
      c.arc(cx, cy, size / 2, 0, 7)
      c.fill()
      c.strokeStyle = LAMP[who]
      c.lineWidth = 2.5
      c.stroke()
      c.globalAlpha = 1
      text(c, '照', cx, cy - size * 0.13, { size: size * 0.27, weight: 900, align: 'center', color: LAMP[who] })
      text(c, '这里', cx, cy + size * 0.17, { size: size * 0.22, weight: 800, align: 'center', color: LAMP[who] })
    }
    input.sticks.forEach((k, i) => {
      if (!k) return
      const color = LAMP[online ? s.me : i]
      c.globalAlpha = 0.5
      c.strokeStyle = color
      c.lineWidth = 3
      c.beginPath()
      c.arc(k.ox, k.oy, 52, 0, 7)
      c.stroke()
      c.globalAlpha = 0.75
      c.fillStyle = color
      c.beginPath()
      c.arc(k.x, k.y, 24, 0, 7)
      c.fill()
      c.globalAlpha = 1
    })
  }

  private panel(c: Ctx, w: number, h: number, pw: number, ph: number): Rect {
    c.fillStyle = 'rgba(8,10,24,0.66)'
    c.fillRect(0, 0, w, h)
    const r = { x: (w - pw) / 2, y: (h - ph) / 2, w: pw, h: ph }
    round(c, r.x, r.y, r.w, r.h, 26)
    c.fillStyle = '#20264a'
    c.fill()
    c.strokeStyle = 'rgba(255,255,255,0.14)'
    c.lineWidth = 1.5
    c.stroke()
    return r
  }

  private pause(c: Ctx, w: number, h: number, online: boolean) {
    const s = this.session!
    const set = this.progress.settings
    const pads = this.lastFrame?.pads ?? 0
    const rows: [string, string, () => void][] = [
      ['resume', '继续', () => { this.paused = false }],
      ['restart', '重来这一关', () => { s.start(s.spec); this.enter() }],
      ['quit', '选别的关', () => this.quit()],
      ['sound', `声音：${set.sound ? '开' : '关'}`, () => { set.sound = !set.sound; this.sounds.on = set.sound; this.progress.keep() }],
    ]
    if (online) rows.push(['dark', `视野：${s.dark ? '只看自己的灯光' : '看见整张图'}`, () => { s.setDark(!s.dark); set.dark = s.dark; this.progress.keep() }])
    else if (pads) rows.push(['pads', pads > 1 ? '两只手柄对调' : `手柄给：玩家 ${set.swapPads ? 1 : 2}`, () => { set.swapPads = !set.swapPads; this.progress.keep() }])
    const step = Math.min(62, (h - 110) / rows.length)
    const r = this.panel(c, w, h, Math.min(380, w - 32), 74 + rows.length * step + 12)
    text(c, '暂停', w / 2, r.y + 40, { size: 24, weight: 900, align: 'center' })
    rows.forEach(([id, label, run], i) => {
      if (this.ui.button(id, { x: r.x + 26, y: r.y + 74 + i * step, w: r.w - 52, h: step - 12 }, label, { kind: i ? 'plain' : 'main', size: 17 })) run()
    })
  }

  private won(c: Ctx, w: number, h: number) {
    const s = this.session!
    const g = s.game
    const age = this.ui.time - this.wonAt
    if (age < 0.7) return
    const pw = Math.min(460, w - 28)
    const r = this.panel(c, w, h, pw, 306)
    text(c, '两个人都到了！', w / 2, r.y + 44, { size: 26, weight: 900, align: 'center' })
    for (let k = 0; k < 3; k++) {
      const pop = Math.max(0, Math.min(1, (age - 0.8 - k * 0.22) / 0.2))
      const on = k < this.best.stars
      star(c, w / 2 + (k - 1) * 74, r.y + 104, 28, 'rgba(255,255,255,0.12)')
      if (on && pop > 0) star(c, w / 2 + (k - 1) * 74, r.y + 104, 28 * (pop < 1 ? pop * 1.25 : 1), AMBER)
    }
    const why = [
      allStars(g) ? '星星捡齐了' : '还有星星没捡',
      total(g) <= g.level.par ? `${total(g)} 步，没超过目标 ${g.level.par}` : `${total(g)} 步，目标是 ${g.level.par}`,
    ]
    text(c, why.join(' · ') + (this.best.record ? ' · 新纪录' : ''), w / 2, r.y + 158, { size: 16, align: 'center', color: MUTE, max: pw - 36 })
    const next = this.next()
    const bw = (pw - 52 - 12) / 2
    const y = r.y + 192
    if (this.ui.button('next', { x: r.x + 26, y, w: pw - 52, h: 48 }, next.label, { kind: 'main', size: 18 })) next.run()
    if (this.ui.button('redo', { x: r.x + 26, y: y + 58, w: bw, h: 40 }, '再来一次', { size: 15 })) {
      s.start(s.spec)
      this.enter()
    }
    if (this.ui.button('list', { x: r.x + 38 + bw, y: y + 58, w: bw, h: 40 }, '选关', { size: 15 })) this.quit()
  }

  private next(): { label: string; run: () => void } {
    const spec = this.session!.spec
    if (spec.kind === 'level' && spec.i + 1 < levels().length) return { label: '下一关', run: () => this.start({ kind: 'level', i: spec.i + 1 }) }
    if (spec.kind === 'random') return { label: '再来一张', run: () => this.start({ kind: 'random', diff: spec.diff, seed: (this.random() * 1e9) | 0 }) }
    return { label: '来一张随机迷宫', run: () => this.start({ kind: 'random', diff: 'normal', seed: (this.random() * 1e9) | 0 }) }
  }
}

