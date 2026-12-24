// 双人迷宫的外壳：主页、选关、一局、暂停和过关。只管“这一帧画什么、按了什么”，
// 不碰浏览器，所以测试里可以一帧一帧地跑，也可以把每个画面存成图片看。

import type { Link, Msg } from '../link'
import { drawLamp } from '../borrow/draw'
import { BORROW } from '../borrow/play'
import { guardArt, thiefArt } from '../corner/draw'
import { CORNER } from '../corner/play'
import { drawBird } from '../half/draw'
import { HALF } from '../half/play'
import { gemArt, seedArt } from '../push/draw'
import { PUSH } from '../push/play'
import type { Who } from '../borrow/level'
import type { Game, Play, Scene, Sounds, Spec, Tools } from './game'
import type { InputFrame } from './input'
import type { Progress } from './progress'
import { AMBER, JADE, LAMP, PAPER, UI, round, star, text, width, wrap, type Ctx, type Rect } from './ui'

const MUTE = 'rgba(245,240,226,0.66)'
const FAINT = 'rgba(245,240,226,0.42)'

type Screen = 'home' | 'levels' | 'play'

export const GAMES: Game[] = [
  BORROW,
  HALF,
  PUSH,
  CORNER,
]

export function saveKey(game: string, spec: Spec): string | null {
  if (spec.kind === 'level') return `${game}:${spec.i + 1}`
  return spec.kind === 'daily' ? `${game}:${spec.date}` : null
}

export class MazeApp {
  ui = new UI()
  screen: Screen = 'home'
  game: Game = GAMES[0]
  current: Play | null = null
  paused = false
  link: Link | null = null
  progress: Progress
  sounds: Sounds
  today: () => string
  random: () => number
  pairUp: (() => void) | null = null // 「两台设备一起玩」按钮；没有就不显示
  private tools: Tools
  private epoch = 0
  private wonAt = 0
  private best = { stars: 0, record: false }
  private tally: [number, number] = [0, 0] // 对战：这次一共各赢几局
  private note: { s: string; until: number } | null = null
  private taught = 0 // 用手指玩时教过几次怎么走
  private lastFrame: InputFrame | null = null

  constructor(o: { progress: Progress; sounds: Sounds; today: () => string; random?: () => number }) {
    this.progress = o.progress
    this.sounds = o.sounds
    this.today = o.today
    this.random = o.random ?? Math.random
    this.sounds.on = this.progress.settings.sound
    this.ui.sounds = o.sounds
    this.ui.focus = 'card:borrow'
    this.tools = { sounds: o.sounds, settings: o.progress.settings, toast: (s) => this.toast(s) }
  }

  // 在一局里（没暂停、没过关）：方向键和摇杆归玩家。
  get playing(): boolean {
    return this.screen === 'play' && !this.paused && !!this.current && !this.current.won && (!this.link || this.link.mateHere)
  }
  get online(): boolean {
    return !!this.link
  }

  start(spec: Spec) {
    if (this.game.duo && !this.link) {
      this.toast('这个游戏要两台设备，先叫搭档来')
      this.pairUp?.()
      return
    }
    if (this.current) this.current.start(spec)
    else this.current = this.game.open(spec, this.link, this.tools, { epoch: this.epoch + 1, announce: true })
    this.enter()
  }

  private enter() {
    this.epoch = Math.max(this.epoch, this.current!.epoch)
    this.screen = 'play'
    this.paused = false
    this.wonAt = 0
    this.note = null
    this.ui.focus = ''
    // 手机上没有底下那行字：开局时把这一关的提示和走法说一遍。
    const p = this.current!
    if (this.lastFrame?.touch) {
      const how = this.taught < 2 ? p.touchHelp : ''
      if (how) this.taught++
      const s = [how, this.compact ? p.tip : ''].filter(Boolean).join('。\n').replaceAll('。。', '。')
      if (s) this.note = { s, until: this.ui.time + 5 }
    }
  }

  private get compact() {
    return this.ui.w < 720 || this.ui.h < 480
  }

  private quit(tell = true) {
    if (tell) this.link?.send({ k: 'quit', e: this.current?.epoch ?? 0 })
    this.epoch = Math.max(this.epoch, this.current?.epoch ?? 0)
    this.current = null
    this.paused = false
    this.toLevels()
  }

  // 用键盘或手柄时，先停在第一个还没过的关上。
  private toLevels() {
    if (!this.current) this.tally = [0, 0]
    this.screen = 'levels'
    const i = this.game.levels().findIndex((_, k) => !this.progress.scores[`${this.game.id}:${k + 1}`])
    this.ui.focus = this.game.rules ? `mode:${this.game.kinds[1][0]}` : `level:${Math.max(0, i)}`
  }

  // ---- 联机 ----

  // 两边都点了开始（或者刷新回来接上）。手上单机的一局先收起来。
  connect(link: Link) {
    if (this.link === link) return
    this.link = link
    if (this.current) {
      this.current = null
      this.toLevels()
    }
    this.toast(link.seat ? '连上了，你是绿灯' : '连上了，你是橙灯')
  }

  disconnect() {
    if (!this.link) return
    this.link = null
    this.epoch = 0
    if (this.current) {
      this.current = null
      this.paused = false
      this.toLevels()
    }
  }

  receive(m: Msg) {
    if (m.k === '@mate') {
      if (m.fresh) this.current?.sendAll()
      return
    }
    if (m.k[0] === '@') return
    if (m.k === 'quit') {
      if (this.current && m.e === this.current.epoch) {
        this.quit(false)
        this.toast('搭档回到了选关')
      }
      return
    }
    if (m.k === 'go' || m.k === 'full') {
      const game = GAMES.find((g) => g.id === m.game && g.ready)
      if (!game || typeof m.e !== 'number') return
      if (!this.current || this.game !== game) {
        // 这边还没进游戏：跟着搭档进去。
        if (this.current && m.e <= this.current.epoch) return
        try {
          this.current = game.open(m.spec as Spec, this.link, this.tools, { epoch: m.k === 'go' ? m.e : 0, announce: false })
        } catch {
          return
        }
        this.game = game
      }
      const before = this.current.epoch
      const same = this.screen === 'play' && m.k === 'full'
      this.current.receive(m)
      if (!same || this.current.epoch !== before) this.enter()
      return
    }
    this.current?.receive(m)
  }

  toast(s: string) {
    this.note = { s, until: this.ui.time + 2.6 }
  }

  frame(c: Ctx, w: number, h: number, scale: number, dt: number, input: InputFrame) {
    if (this.link) for (const m of this.link.take()) this.receive(m)
    this.lastFrame = input
    this.ui.begin(c, w, h, dt, input)
    c.fillStyle = this.screen === 'play' ? this.current!.back : '#14172b'
    c.fillRect(0, 0, w, h)
    if (this.screen === 'home') this.home(c, w, h)
    else if (this.screen === 'levels') this.levelMenu(c, w, h)
    else this.play(c, w, h, scale, dt, input)
    this.noteArt(c, w, h)
  }

  private noteArt(c: Ctx, w: number, h: number) {
    if (!this.note || this.note.until < this.ui.time) return
    const lines = this.note.s.split('\n')
    const size = w < 480 ? 15 : 16
    const tw = Math.min(w - 16, Math.max(...lines.map((s) => width(c, s, size, 700))) + 36)
    const th = 16 + lines.length * 24
    const y = Math.min((this.screen === 'play' && this.current?.noteY) || h - 96, h - 56 - th)
    round(c, (w - tw) / 2, y, tw, th, 20)
    c.fillStyle = 'rgba(10,12,28,0.9)'
    c.fill()
    lines.forEach((s, i) => text(c, s, w / 2, y + 21 + i * 24, { size, weight: 700, align: 'center', max: tw - 24 }))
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

  // 「两台设备一起玩」：连上以后变成绿点。
  private pairButton(r: Rect, short = false) {
    if (!this.pairUp) return
    const on = !!this.link
    const label = on ? (this.link!.mateHere ? '已和搭档连上' : '搭档不在') : short ? '两台设备' : '两台设备一起玩'
    if (this.ui.button('pair', r, label, on ? { kind: 'ghost', size: short ? 14 : 16 } : { kind: 'main', color: JADE, size: short ? 14 : 18 })) this.pairUp()
  }

  private home(c: Ctx, w: number, h: number) {
    this.sky(c, w, h)
    const narrow = w < 720
    const low = h < 440
    const pad = narrow ? 18 : Math.max(28, w * 0.05)
    const top = narrow ? 34 : low ? 34 : Math.max(44, h * 0.09)
    text(c, '双人迷宫', w / 2, top, { size: narrow || low ? 30 : 44, weight: 900, align: 'center' })
    if (!low) text(c, '四个迷宫，都要两个人才走得出去', w / 2, top + (narrow ? 32 : 46), { size: narrow ? 14 : 17, color: MUTE, align: 'center' })
    let y0 = top + (low ? 34 : narrow ? 62 : 86)
    if (this.pairUp) {
      if (low) this.pairButton({ x: w - pad - 150, y: top - 20, w: 150, h: 40 }, true)
      else {
        const bw = Math.min(260, w - pad * 2)
        this.pairButton({ x: (w - bw) / 2, y: y0 - (narrow ? 10 : 12), w: bw, h: narrow ? 46 : 52 })
        y0 += narrow ? 50 : 62
      }
    }
    const cols = narrow ? 1 : w < 1080 ? 2 : 4
    const rows = Math.ceil(GAMES.length / cols)
    const gap = narrow ? 12 : 20
    const cw = Math.min(cols === 4 ? 300 : 460, (w - pad * 2 - gap * (cols - 1)) / cols)
    const ch = Math.min(cols === 4 ? 380 : 260, (h - y0 - 26 - gap * (rows - 1)) / rows)
    const x0 = (w - cw * cols - gap * (cols - 1)) / 2
    const lift = Math.max(0, (h - y0 - 26 - ch * rows - gap * (rows - 1)) / 3)
    GAMES.forEach((game, i) => {
      const r = { x: x0 + (i % cols) * (cw + gap), y: y0 + lift + Math.floor(i / cols) * (ch + gap), w: cw, h: ch }
      if (this.ui.button(`card:${game.id}`, r, game.name, { off: !game.ready, art: (cc, rr) => this.card(cc, rr, game) })) {
        this.game = game
        this.toLevels()
      }
    })
  }

  private card(c: Ctx, r: Rect, card: Game) {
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
    if (id === 'half') {
      c.fillStyle = '#fdf0cf'
      c.fillRect(a.x, a.y, a.w, a.h)
      c.fillStyle = '#2f9fc0'
      const T = 46 * s
      round(c, a.x - T, a.y - T, a.w * 0.5 - T * 0.2, a.h * 0.5 - T * 0.1 + T, T * 0.4)
      c.fill()
      round(c, cx + T * 0.9, cy + T * 0.6, a.w, a.h, T * 0.4)
      c.fill()
      const pose = ([1, 2, 3, 0] as const)[Math.floor(t * 0.7) % 4]
      drawBird(c, cx, cy, 1.9 * s, pose, (t * 2.4) % 1, 0)
      for (const [x, y, dx, dy, k] of [[-1, 0, -1, 0, 0], [1, 0, 1, 0, 0], [0, -1, 0, -1, 1], [0, 1, 0, 1, 1]]) {
        c.fillStyle = k ? '#0b9a83' : '#e07a12'
        c.beginPath()
        c.moveTo(cx + x * 66 * s + dx * 13 * s, cy + y * 66 * s + dy * 13 * s)
        c.lineTo(cx + x * 66 * s + dy * 12 * s - dx * 6 * s, cy + y * 66 * s + dx * 12 * s - dy * 6 * s)
        c.lineTo(cx + x * 66 * s - dy * 12 * s - dx * 6 * s, cy + y * 66 * s - dx * 12 * s - dy * 6 * s)
        c.fill()
      }
      return
    }
    if (id === 'push') {
      const g = c.createLinearGradient(a.x, a.y, a.x + a.w, a.y + a.h)
      g.addColorStop(0, '#c98a5b')
      g.addColorStop(1, '#a9683f')
      c.fillStyle = g
      c.fillRect(a.x, a.y, a.w, a.h)
      const T = 58 * s
      const slide = Math.max(0, Math.min(1, ((t % 4) - 1.4) * 1.6)) * T
      const ways = [[6, 10, 12, 5, 6], [10, 10, 14, 10, 10, 10], [3, 12, 5, 3, 9]]
      ways.forEach((row, y) => row.forEach((m, x) => {
        const X = cx + (x - 2.5) * T + (y === 1 ? slide - T : 0)
        const Y = cy + (y - 1.5) * T
        c.fillStyle = '#2f6b3d'
        round(c, X + 1, Y + 1, T - 2, T - 2, 8 * s)
        c.fill()
        c.fillStyle = '#4a9150'
        round(c, X + 1, Y + 1, T - 2, T - 5, 8 * s)
        c.fill()
        c.fillStyle = '#f1dcae'
        const k = T * 0.34
        const h = (T - k) / 2
        c.fillRect(X + h, Y + h, k, k)
        if (m & 1) c.fillRect(X + h, Y, k, h + 1)
        if (m & 2) c.fillRect(X + h + k - 1, Y + h, h + 1, k)
        if (m & 4) c.fillRect(X + h, Y + h + k - 1, k, h + 1)
        if (m & 8) c.fillRect(X, Y + h, h + 1, k)
      }))
      gemArt(c, cx + T * 1, cy - T, 1.1 * s, 0)
      seedArt(c, cx - T * 0.5 + slide - T * 0.5, cy - 4 * s, 1.05 * s, 0)
      seedArt(c, cx + T * 1.5, cy + T - 4 * s, 1.05 * s, 1)
      return
    }
    // 拐角有人：一束光扫过拐角，小偷贴着墙
    c.fillStyle = '#143a63'
    c.fillRect(a.x, a.y, a.w, a.h)
    c.strokeStyle = 'rgba(150,205,255,0.14)'
    c.lineWidth = 1
    const G = 30 * s
    c.beginPath()
    for (let x = a.x; x < a.x + a.w; x += G) {
      c.moveTo(x, a.y)
      c.lineTo(x, a.y + a.h)
    }
    for (let y = a.y; y < a.y + a.h; y += G) {
      c.moveTo(a.x, y)
      c.lineTo(a.x + a.w, y)
    }
    c.stroke()
    const look = 0.12 + Math.sin(t * 0.9) * 0.22
    const [gx, gy] = [cx - 78 * s, cy + 44 * s]
    const ray = c.createRadialGradient(gx, gy, 0, gx, gy, 200 * s)
    ray.addColorStop(0, 'rgba(255,238,170,0.8)')
    ray.addColorStop(1, 'rgba(255,205,90,0)')
    c.fillStyle = ray
    c.beginPath()
    c.moveTo(gx, gy)
    c.arc(gx, gy, 200 * s, look - 0.34, look + 0.34)
    c.fill()
    c.fillStyle = '#4f8fd0'
    round(c, cx - 14 * s, a.y - 20, 44 * s, cy + 14 * s - a.y + 20, 8 * s)
    c.fill()
    c.strokeStyle = 'rgba(215,240,255,0.7)'
    c.lineWidth = 2 * s
    c.stroke()
    guardArt(c, gx, gy, 1.5 * s, look, t * 6)
    thiefArt(c, cx + 60 * s, cy - 22 * s, 1.5 * s, Math.PI, 0, 2)
  }

  // 没有关卡的对战游戏：几句规则，再选打几件。
  private modeMenu(c: Ctx, w: number, h: number) {
    const { game } = this
    const narrow = w < 720
    const low = h < 440
    const top = low ? 74 : 96
    const size = narrow ? 14 : low ? 15 : 18
    const bw = Math.min(narrow ? 420 : 760, w - 32)
    const line = size * 1.9
    const rows = game.rules!.map((r) => Math.ceil(width(c, r, size, 500) / (bw - 60)))
    const ph = rows.reduce((a, b) => a + b, 0) * line + 28
    const x0 = (w - bw) / 2
    round(c, x0, top, bw, ph, 20)
    c.fillStyle = 'rgba(30,35,64,0.9)'
    c.fill()
    let y = top + 14 + line / 2
    game.rules!.forEach((r, i) => {
      text(c, String(i + 1), x0 + 24, y, { size, weight: 900, color: game.color, align: 'center' })
      y += wrap(c, r, x0 + 44, y, bw - 60, line, { size, color: PAPER }) * line
    })
    const cols = narrow && !low ? 1 : game.kinds.length
    const gap = 16
    const cw = (bw - gap * (cols - 1)) / cols
    const y0 = top + ph + (low ? 14 : 28)
    const ch = Math.min(narrow ? 84 : 150, (h - y0 - 20 - gap * (cols === 1 ? 2 : 0)) / (cols === 1 ? 3 : 1))
    game.kinds.forEach(([id, label], i) => {
      const r = { x: x0 + (i % cols) * (cw + gap), y: y0 + (cols === 1 ? i * (ch + gap) : 0), w: cw, h: ch }
      const [name, note] = label.split(' · ')
      const hit = this.ui.button(`mode:${id}`, r, label, {
        art: (cc) => {
          round(cc, r.x, r.y, r.w, r.h, 20)
          cc.fillStyle = i === 1 ? '#2a3160' : '#1e2340'
          cc.fill()
          cc.strokeStyle = i === 1 ? `${game.color}aa` : 'rgba(255,255,255,0.12)'
          cc.lineWidth = 1.5
          cc.stroke()
          text(cc, name, r.x + r.w / 2, r.y + r.h / 2 - 14, { size: 24, weight: 900, align: 'center' })
          text(cc, note ?? '', r.x + r.w / 2, r.y + r.h / 2 + 18, { size: 15, color: MUTE, align: 'center' })
        },
      })
      if (hit) this.start({ kind: 'random', diff: id, seed: (this.random() * 1e9) | 0 })
    })
  }

  private header(c: Ctx, w: number, title: string): boolean {
    const back = this.ui.button('back', { x: 16, y: 14, w: 84, h: 42 }, '← 返回', { kind: 'ghost', size: 15 })
    text(c, title, w / 2, 36, { size: 24, weight: 900, align: 'center' })
    this.pairButton({ x: w - 156, y: 14, w: 140, h: 42 }, true)
    return back || this.ui.input.menu.back
  }

  private levelMenu(c: Ctx, w: number, h: number) {
    const game = this.game
    this.sky(c, w, h)
    if (this.header(c, w, game.name)) {
      this.screen = 'home'
      this.ui.focus = `card:${game.id}`
      return
    }
    if (game.rules) return this.modeMenu(c, w, h)
    const list = game.levels()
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
      const got = this.progress.scores[`${game.id}:${i + 1}`]?.stars ?? 0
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
    const done = this.progress.scores[`${game.id}:${date}`]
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
          const s = done ? game.id === 'half' ? `最快 ${(done.steps / 10).toFixed(1)} 秒` : `最少 ${done.steps} 步` : '每天一张新的'
          if (two) text(cc, s, r.x + 18, r.y + 62, { size: 14, color: MUTE, max: r.w - 30 })
          if (two && done) for (let k = 0; k < 3; k++) star(cc, r.x + r.w - 72 + k * 24, r.y + 32, 9, k < done.stars ? AMBER : 'rgba(255,255,255,0.18)')
        },
      })
      if (hit) this.start({ kind: 'daily', date })
    }
    const kinds = game.kinds
    const roll = (diff: string) => this.start({ kind: 'random', diff, seed: (this.random() * 1e9) | 0 })
    if (wide) {
      const x = w - pad - side
      const all = bh * rows + gap * (rows - 1)
      const low = all < 330 // 横着的手机：矮，挤一点
      const dh = low ? Math.min(76, all * 0.3) : 92
      daily({ x, y: y0, w: side, h: dh })
      const from = y0 + dh + (low ? 10 : 52)
      if (!low) text(c, '随机迷宫', x + 2, y0 + dh + 30, { size: 16, weight: 800, color: MUTE })
      const step = Math.min(62, (y0 + all - from + 8) / 3)
      kinds.forEach(([k, label], i) => {
        if (this.ui.button(`rnd:${k}`, { x, y: from + i * step, w: side, h: step - 10 }, low ? `随机 ${label}` : label, { size: low ? 14 : 16 })) roll(k)
      })
    } else {
      const y = y0 + rows * (bh + gap) + 4
      daily({ x: pad, y, w: w - pad * 2, h: 64 })
      const rw = (w - pad * 2 - gap * 2) / 3
      kinds.forEach(([k, label], i) => {
        if (this.ui.button(`rnd:${k}`, { x: pad + i * (rw + gap), y: y + 74, w: rw, h: 46 }, `随机 ${label}`, { size: 14 })) roll(k)
      })
    }
  }

  private finish() {
    const p = this.current!
    this.wonAt = this.ui.time
    this.sounds.win()
    const { stars, score, winner } = p.result()
    if (winner === 0 || winner === 1) this.tally[winner]++
    const key = saveKey(this.game.id, p.spec)
    const old = key ? this.progress.scores[key] : undefined
    this.best = { stars, record: !!old && score < old.steps }
    if (key) this.progress.record(key, { stars, steps: score })
    this.ui.focus = 'next'
  }

  private play(c: Ctx, w: number, h: number, scale: number, dt: number, input: InputFrame) {
    const p = this.current!
    if (input.menu.back && !p.won) {
      this.paused = !this.paused
      this.ui.focus = this.paused ? 'resume' : ''
      input.menu.back = false
    }
    const small = w < 720 || h < 480
    // 横着的手机最缺高度：字和按钮挪到左右两边，迷宫从顶到底。
    const rail = p.rail && h < 480 && w > h * 1.4 ? Math.max(96, Math.min(150, (w - h * 1.6) / 2)) : 0
    const thumb = small && input.touch
    const top = rail ? 3 : small ? 44 : 56
    const bottom = rail ? 3 : thumb ? 4 : small ? 26 : 44
    if (this.playing) {
      if (input.menu.restart) p.start(p.spec)
      if (input.menu.hint && p.hint) this.toast(p.hint())
    }
    const live = this.playing
    const scene: Scene = { c, ui: this.ui, w, h, box: { x: 4, y: top, w: w - 8, h: h - top - bottom }, scale, dt, input, live, small, bottom, rail }
    p.frame(scene)
    if (!p.won) this.wonAt = 0
    else if (!this.wonAt) this.finish()
    if (rail) this.rails(c, w, rail)
    else {
      this.bar(c, w, top, small)
      if (!thumb) this.foot(c, w, h, bottom, small)
    }
    if (live && this.playing) p.overlay(scene)
    if (p.won) this.won(c, w, h)
    else if (this.paused) this.pause(c, w, h)
  }

  // 横着的手机：左上角写第几关和步数，右上角放按钮。
  private rails(c: Ctx, w: number, rail: number) {
    const p = this.current!
    const ink = p.ink ?? PAPER
    text(c, p.spec.kind === 'level' ? `${p.spec.i + 1} ${p.title}` : p.title, 10, 20, { size: 15, weight: 800, max: rail - 14, color: ink })
    const count = p.count(true)
    text(c, count.s, 10, 44, { size: 14, weight: 800, max: rail - 14, color: count.good ? ink : FAINT })
    const marks = p.marks()
    const gap = Math.min(19, (rail - 16) / Math.max(1, marks.length))
    marks.forEach(([color, got], i) => this.mark(c, 10 + gap * (i + 0.5), 68, 7, color, got))
    const bw = (rail - 18) / 2
    this.buttons(true).forEach(([id, label, run], i) => {
      const r = { x: w - rail + 5 + (i % 2) * (bw + 8), y: 6 + (i >> 1) * 42, w: bw, h: 36 }
      if (this.ui.button(id, r, label, { kind: 'ghost', size: 16, off: !this.playing, ink: p.ink }) && this.playing) run()
    })
  }

  private mark(c: Ctx, x: number, y: number, r: number, color: string, got: boolean) {
    star(c, x, y, r, got ? color : this.current!.ink ? 'rgba(60,30,40,0.1)' : 'rgba(255,255,255,0.16)')
    if (got) return
    c.strokeStyle = color
    c.globalAlpha = 0.5
    c.lineWidth = 1.2
    c.stroke()
    c.globalAlpha = 1
  }

  private buttons(small: boolean): [string, string, () => void][] {
    const p = this.current!
    const items: [string, string, () => void][] = [
      ['pause', small ? '☰' : '菜单', () => { this.paused = true; this.ui.focus = 'resume' }],
      ['again', small ? '↺' : '重来', () => p.start(p.spec)],
    ]
    if (p.hint) items.push(['hint', small ? '?' : '提示', () => this.toast(p.hint!())])
    return items
  }

  private bar(c: Ctx, w: number, top: number, small: boolean) {
    const p = this.current!
    const y = top / 2
    const tiny = w < 480
    const name = p.spec.kind !== 'level' ? p.title : tiny ? String(p.spec.i + 1) : `${p.spec.i + 1}  ${p.title}`
    const ns = small ? 15 : 19
    const nw = Math.min(w * 0.26, width(c, name, ns, 800))
    const ink = p.ink ?? PAPER
    text(c, name, 14, y, { size: ns, weight: 800, max: w * 0.26, color: ink })
    const bw = small ? 44 : 72
    const bh = small ? 34 : 40
    const items = this.buttons(small)
    // 中间：星星和计数，夹在名字和按钮之间
    const marks = p.marks()
    const n = marks.length
    const gap = small ? 18 : 24
    const count = p.count(tiny)
    const size = small ? 14 : 17
    const all = n * gap + 12 + width(c, count.s, size, 800)
    const lo = 14 + nw + 10
    const hi = w - 10 - items.length * bw - 26
    let x = Math.max(lo, Math.min(w / 2 - all / 2, hi - all))
    for (const [color, got] of marks) {
      this.mark(c, x + gap / 2, y, small ? 7 : 9, color, got)
      x += gap
    }
    text(c, count.s, x + 12, y, { size, weight: 800, color: count.good ? ink : FAINT })
    items.forEach(([id, label, run], i) => {
      const r = { x: w - 10 - (i + 1) * bw - i * 8, y: y - bh / 2, w: bw, h: bh }
      if (this.ui.button(id, r, label, { kind: 'ghost', size: small ? 16 : 15, off: !this.playing, ink: p.ink }) && this.playing) run()
    })
  }

  private foot(c: Ctx, w: number, h: number, bottom: number, small: boolean) {
    const p = this.current!
    const y = h - bottom / 2
    const touch = this.lastFrame?.touch
    const pads = this.lastFrame?.pads ?? 0
    if (p.tip) text(c, p.tip, w / 2, y, { size: small ? 12 : 16, weight: 600, align: 'center', color: p.ink ?? PAPER, max: small || touch ? w - 24 : w * 0.46 })
    if (touch || small) return
    if (this.link) {
      text(c, p.helpOnline(), 14, y, { size: 13, color: p.ink ?? LAMP[this.link.seat], max: w * 0.26 })
      return
    }
    const swap = this.progress.settings.swapPads
    const pad = (who: Who) => pads >= 2 || (pads === 1 && swap === (who === 0))
    text(c, p.help(0, pad(0)), 14, y, { size: 13, color: p.ink ?? AMBER, max: w * 0.25 })
    text(c, p.help(1, pad(1)), w - 14, y, { size: 13, color: p.ink ?? JADE, align: 'right', max: w * 0.25 })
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

  private pause(c: Ctx, w: number, h: number) {
    const p = this.current!
    const set = this.progress.settings
    const pads = this.lastFrame?.pads ?? 0
    const rows: [string, string, () => void][] = [
      ['resume', '继续', () => { this.paused = false }],
      ['restart', this.game.rules ? '换一盘新的' : '重来这一关', () => { p.start(p.spec); this.enter() }],
      ['quit', this.game.rules ? '回到选择' : '选别的关', () => this.quit()],
      ['sound', `声音：${set.sound ? '开' : '关'}`, () => { set.sound = !set.sound; this.sounds.on = set.sound }],
      ...(p.rows?.() ?? []),
    ]
    if (!this.link && pads) rows.push(['pads', pads > 1 ? '两只手柄对调' : `手柄给：玩家 ${set.swapPads ? 1 : 2}`, () => { set.swapPads = !set.swapPads }])
    const step = Math.min(62, (h - 110) / rows.length)
    const r = this.panel(c, w, h, Math.min(380, w - 32), 74 + rows.length * step + 12)
    text(c, '暂停', w / 2, r.y + 40, { size: 24, weight: 900, align: 'center' })
    rows.forEach(([id, label, run], i) => {
      if (this.ui.button(id, { x: r.x + 26, y: r.y + 74 + i * step, w: r.w - 52, h: step - 12 }, label, { kind: i ? 'plain' : 'main', size: 17 })) {
        run()
        this.progress.keep()
      }
    })
  }

  private won(c: Ctx, w: number, h: number) {
    const p = this.current!
    const age = this.ui.time - this.wonAt
    if (age < 0.7) return
    const pw = Math.min(460, w - 28)
    const r = this.panel(c, w, h, pw, 306)
    const { head, why, winner } = p.result()
    text(c, head, w / 2, r.y + 44, { size: 26, weight: 900, align: 'center' })
    if (winner !== undefined) {
      p.badge?.(c, w / 2, r.y + 112, 1.35)
      const mate = this.link ? (this.link.seat ? ['搭档', '你'] : ['你', '搭档']) : ['玩家 1', '玩家 2']
      why.push(`这次一共 ${mate[0]} ${this.tally[0]} : ${this.tally[1]} ${mate[1]}`)
    }
    for (let k = 0; k < 3 && winner === undefined; k++) {
      const pop = Math.max(0, Math.min(1, (age - 0.8 - k * 0.22) / 0.2))
      const on = k < this.best.stars
      star(c, w / 2 + (k - 1) * 74, r.y + 104, 28, 'rgba(255,255,255,0.12)')
      if (on && pop > 0) star(c, w / 2 + (k - 1) * 74, r.y + 104, 28 * (pop < 1 ? pop * 1.25 : 1), AMBER)
    }
    text(c, why.join(' · ') + (this.best.record ? ' · 新纪录' : ''), w / 2, r.y + 158, { size: 16, align: 'center', color: MUTE, max: pw - 36 })
    const next = this.next()
    const bw = (pw - 52 - 12) / 2
    const y = r.y + 192
    const off = !!this.link && !this.link.mateHere
    if (this.ui.button('next', { x: r.x + 26, y, w: pw - 52, h: 48 }, next.label, { kind: 'main', size: 18, off })) this.start(next.spec)
    const duel = winner !== undefined
    if (!duel && this.ui.button('redo', { x: r.x + 26, y: y + 58, w: bw, h: 40 }, '再来一次', { size: 15, off })) {
      p.start(p.spec)
      this.enter()
    }
    if (this.ui.button('list', { x: duel ? r.x + 26 : r.x + 38 + bw, y: y + 58, w: duel ? pw - 52 : bw, h: 40 }, duel ? '回到选择' : '选关', { size: 15 })) this.quit()
  }

  private next(): { label: string; spec: Spec } {
    const spec = this.current!.spec
    const seed = (this.random() * 1e9) | 0
    if (spec.kind === 'level' && spec.i + 1 < this.game.levels().length) return { label: '下一关', spec: { kind: 'level', i: spec.i + 1 } }
    if (spec.kind === 'random') return { label: this.game.rules ? '再来一局' : '再来一张', spec: { kind: 'random', diff: spec.diff, seed } }
    return { label: '来一张随机迷宫', spec: { kind: 'random', diff: 'normal', seed } }
  }
}
