// 《借光》接到外壳上：按键、提示、音效、屏幕上的「照这里」和几句短话。

import type { Link, Msg } from '../link'
import { DX, DY, type Dir } from '../types'
import type { InputFrame } from '../shell/input'
import type { Game, Play, Scene, Spec, Tools } from '../shell/game'
import { AMBER, LAMP, round, text, type Rect } from '../shell/ui'
import { burst, drawBorrow, newView, type BorrowView } from './draw'
import { flipAt, flipDir, flipGame, flipLevel } from './flip'
import { RANDOM, tryMove, walkTo, type Who } from './level'
import { levels } from './levels'
import { allStars, goTo, rating, showHint, total, type Borrow, type BorrowEvent } from './rules'
import { BorrowSession, SAY } from './session'
import { THEMES } from './themes'

const NONE = { dirs: [], action: false }

interface Layout {
  box: Rect
  clip: Rect
  flip: boolean // 竖屏：地图沿对角线翻过来画
  T: number
  x: number
  y: number
  w: number
  h: number
}

export class BorrowPlay implements Play {
  readonly session: BorrowSession
  theme = THEMES[0]
  readonly swipe = true
  readonly rail = true
  private flip = false
  private tools: Tools
  private view: BorrowView = newView()
  private time = 0
  private told = { fog: 0, gate: 0 }

  constructor(spec: Spec, link: Link | null, tools: Tools, o: { epoch: number; announce: boolean }) {
    this.tools = tools
    this.session = new BorrowSession(spec, link, { ...o, dark: !!link && tools.settings.dark })
  }

  get spec() {
    return this.session.spec
  }
  get epoch() {
    return this.session.epoch
  }
  get won() {
    return this.session.game.won
  }
  get title() {
    return this.session.game.level.name
  }
  get tip() {
    return this.session.game.level.tip
  }
  get back() {
    return this.theme.back
  }

  start(spec: Spec) {
    this.session.start(spec)
    this.view = newView()
  }
  receive(m: Msg) {
    const level = this.session.game.level
    const ok = this.session.receive(m)
    if (this.session.game.level !== level) this.view = newView()
    return ok
  }
  sendAll() {
    this.session.sendAll()
  }

  // 某一格的中心画在地图的哪里（格子坐标）
  private spot(at: number): [number, number] {
    const { w, h } = this.session.game.level
    const x = (at % w) + 0.5
    const y = ((at / w) | 0) + 0.5
    return this.flip && h ? [y, x] : [x, y]
  }

  // 地图能放多大就放多大。横着的手机：两边各留一条放按钮；竖着的：底下留一排。
  private layout(v: Scene): Layout {
    const l = this.session.game.level
    let { box } = v
    if (v.rail) box = { ...box, x: box.x + v.rail, w: box.w - v.rail * 2 }
    else if (this.strip(v)) box = { ...box, h: box.h - 58 }
    // 手机上最外面那圈墙只露半格，里面的路就能再大一点。
    const cut = v.small ? 1 : 0
    const a = Math.min(box.w / (l.w - cut), box.h / (l.h - cut))
    const b = Math.min(box.w / (l.h - cut), box.h / (l.w - cut))
    const flip = b > a * 1.12
    const T = flip ? b : a
    const w = (flip ? l.h : l.w) * T
    const h = (flip ? l.w : l.h) * T
    const x = box.x + (box.w - w) / 2
    const y = box.y + (box.h - h) / 2
    const edge = (cut * T) / 2
    return { box: { x, y, w, h }, clip: { x: x + edge, y: y + edge, w: w - edge * 2, h: h - edge * 2 }, flip, T, w, h, x, y }
  }
  private strip(v: Scene) {
    return v.small && v.input.touch && v.h > v.w
  }

  private turn(flip: boolean) {
    if (flip === this.flip) return
    // 转了一下屏幕：记得走过的地方跟着翻，不用重新探路。
    const l = this.session.game.level
    const now = this.flip ? flipLevel(l) : l
    const next = newView()
    if (this.view.level === now) {
      next.level = flip ? flipLevel(l) : l
      next.mist = new Float32Array(l.cells.length)
      next.known = new Float32Array(l.cells.length)
      for (let i = 0; i < l.cells.length; i++) {
        const to = flipAt(i, now.w, now.h)
        next.mist[to] = this.view.mist[i]
        next.known[to] = this.view.known[i]
      }
    }
    this.view = next
    this.flip = flip
  }

  // 点了地图上的一格：灯自己走过去。点在墙上就算最近的那一格。
  private poke(L: Layout, p: { x: number; y: number }, v: Scene) {
    const s = this.session
    const g = s.game
    const l = g.level
    if (p.x < L.x || p.y < L.y || p.x > L.x + L.w || p.y > L.y + L.h) return
    let x = (p.x - L.x) / L.T
    let y = (p.y - L.y) / L.T
    if (L.flip) [x, y] = [y, x]
    let at = -1
    let near = 1.2
    for (let b = Math.floor(y) - 1; b <= y + 1; b++) {
      for (let a = Math.floor(x) - 1; a <= x + 1; a++) {
        if (a < 0 || b < 0 || a >= l.w || b >= l.h || l.cells[b * l.w + a] === '#') continue
        const inside = a === Math.floor(x) && b === Math.floor(y)
        const d = inside ? 0 : Math.hypot(a + 0.5 - x, b + 0.5 - y)
        if (d < near) {
          near = d
          at = b * l.w + a
        }
      }
    }
    if (at < 0) return
    if (s.link) {
      goTo(g, s.me, at)
      return
    }
    // 一台设备两个人：谁走过去近就算谁的，一样近看点在哪半边。
    const half = (p.x < v.w / 2 ? 0 : 1) as Who
    const far = (who: Who) => reach(g, who, at) + (who === half ? 0 : 0.5)
    const who = far(0) <= far(1) ? 0 : 1
    goTo(g, who, at)
  }

  private react(events: BorrowEvent[]) {
    const g = this.session.game
    const { sounds } = this.tools
    for (const e of events) {
      if (e.type === 'step') sounds.step(e.who)
      if (e.type === 'fog') sounds.fog(e.who)
      if (e.type === 'ping') sounds.ping(e.who)
      if (e.type === 'gate') sounds.gate(e.open)
      if (e.type === 'home') sounds.home(e.who)
      if (e.type === 'star') {
        sounds.star(e.who)
        burst(this.view, ...this.spot(g.pos[e.who]), LAMP[e.who])
      }
      if (e.type === 'blocked') {
        sounds.blocked()
        const gate = e.why === 'gate'
        const n = gate ? ++this.told.gate : ++this.told.fog
        // 前几次撞上时说清楚为什么，之后就不啰嗦了。
        if (n <= 4) this.tools.toast(gate ? '石门关着：要有人踩住同样花纹的石板' : e.why === 'stuck' ? '灯没了，等搭档照回来' : '自己的灯照不开雾，要搭档的灯照到')
      }
      if (e.type === 'win') {
        for (const who of [0, 1] as Who[]) burst(this.view, ...this.spot(g.level.exit[who]), LAMP[who], 26)
      }
    }
  }

  // 联机时这台设备只有一个人：两边的键、哪一只手柄、哪半边屏幕都算他的。
  private mine(input: InputFrame): InputFrame['players'] {
    const [a, b] = input.players
    const both = { dirs: [...a.dirs, ...b.dirs].slice(0, 2), action: a.action || b.action }
    return this.session.me === 0 ? [both, NONE] : [NONE, both]
  }

  private pingSpots(v: Scene): [Who, Rect][] {
    if (this.strip(v)) {
      const y = v.h - 58 + (58 - 46) / 2
      const w = (v.w - 16 - 8 * 3) / 4
      if (this.session.link) return [[this.session.me, { x: 8, y, w, h: 46 }]]
      return [[0, { x: 8, y, w: w * 1.4, h: 46 }], [1, { x: v.w - 8 - w * 1.4, y, w: w * 1.4, h: 46 }]]
    }
    if (v.rail) {
      const size = Math.min(72, v.rail - 14)
      const y = v.h - size - 10
      const right = { x: v.w - (v.rail + size) / 2 - 2, y, w: size, h: size }
      return this.session.link ? [[this.session.me, right]] : [[0, { ...right, x: (v.rail - size) / 2 + 2 }], [1, right]]
    }
    const size = v.small ? 58 : 76
    const y = v.h - size - (v.small ? 30 : 52)
    const right = { x: v.w - size - 18, y, w: size, h: size }
    return this.session.link ? [[this.session.me, right]] : [[0, { ...right, x: 18 }], [1, right]]
  }

  // 联机时的几句短话：不开语音也能商量。
  private phrases(v: Scene): Rect[] {
    if (this.strip(v)) {
      const [, a] = this.pingSpots(v)[0]
      return [1, 2, 3].map((i) => ({ ...a, x: a.x + i * (a.w + 8) }))
    }
    if (v.rail) {
      const [, p] = this.pingSpots(v)[0]
      const w = Math.min(76, v.rail - 12)
      return [1, 2, 3].map((i) => ({ x: v.w - (v.rail + w) / 2 - 2, y: p.y - 10 - (4 - i) * 44 + 6, w, h: 38 }))
    }
    const w = v.small ? 58 : 76
    const h = v.small ? 34 : 38
    const touch = v.input.touch
    const base = touch ? v.h - (v.small ? 58 : 76) - (v.small ? 30 : 52) - 12 : v.h - v.bottom - 10
    return [1, 2, 3].map((i) => ({ x: v.w - w - 18, y: base - (4 - i) * (h + 8) + 8, w, h }))
  }

  frame(v: Scene) {
    const s = this.session
    const { input, ui } = v
    this.time += v.dt
    if (v.live && input.touch) {
      for (const [who, r] of this.pingSpots(v)) if (ui.button(`ping:${who}`, r, '', { art: () => {} })) input.players[who].action = true
    }
    if (v.live && s.link) {
      this.phrases(v).forEach((r, k) => {
        if (ui.button(`say:${k + 1}`, r, '', { art: () => {} }) || input.digit === k + 1) s.shout(k + 1)
      })
    }
    const L = this.layout(v)
    this.turn(L.flip)
    if (v.live) for (const p of input.pokes) this.poke(L, p, v)
    // 画面翻过来时，按的方向也要翻回去。
    const real = (d: Dir) => (L.flip ? flipDir(d) : d)
    const mine = (s.link ? this.mine(input) : input.players).map((p) => ({ ...p, dirs: p.dirs.map(real) })) as InputFrame['players']
    // 联机时一个人打开菜单，另一个人还能走
    const events = v.live ? s.frame(v.dt, mine) : s.link && s.link.mateHere ? s.frame(v.dt, [NONE, NONE]) : []
    this.react(events)
    v.c.save()
    v.c.beginPath()
    v.c.rect(L.clip.x, L.clip.y, L.clip.w, L.clip.h)
    v.c.clip()
    drawBorrow(v.c, L.flip ? flipGame(s.game) : s.game, this.view, L.box, {
      scale: v.scale,
      time: this.time,
      dt: v.dt,
      own: s.link && s.dark && !s.game.won ? s.me : null,
      say: s.say,
      words: SAY,
      theme: this.theme,
    })
    v.c.restore()
  }

  overlay(v: Scene) {
    const { c, input } = v
    const s = this.session
    if (s.link) {
      this.phrases(v).forEach((r, k) => {
        c.globalAlpha = 0.85
        round(c, r.x, r.y, r.w, r.h, r.h / 2)
        c.fillStyle = 'rgba(16,19,40,0.8)'
        c.fill()
        c.strokeStyle = `${LAMP[s.me]}88`
        c.lineWidth = 1.5
        c.stroke()
        c.globalAlpha = 1
        text(c, SAY[k + 1], r.x + r.w / 2, r.y + r.h / 2 + 1, { size: v.rail || this.strip(v) ? 15 : v.small ? 13 : 15, weight: 700, align: 'center', color: LAMP[s.me] })
      })
    }
    if (!input.touch) return
    for (const [who, r] of this.pingSpots(v)) {
      if (r.h < r.w) {
        c.globalAlpha = 0.9
        round(c, r.x, r.y, r.w, r.h, r.h / 2)
        c.fillStyle = LAMP[who]
        c.fill()
        c.globalAlpha = 1
        text(c, '照这里', r.x + r.w / 2, r.y + r.h / 2 + 1, { size: 15, weight: 900, align: 'center', color: '#12152a' })
        continue
      }
      const size = r.w
      const cx = r.x + size / 2
      const cy = r.y + size / 2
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
    // 手指旁边画一个小箭头：现在在往哪边走
    input.sticks.forEach((k, i) => {
      const dir = input.players[i].dirs[0]
      if (!k || dir === undefined) return
      c.save()
      c.translate(k.x + DX[dir] * 46, k.y + DY[dir] * 46)
      c.rotate((dir * Math.PI) / 2)
      c.fillStyle = LAMP[s.link ? s.me : i]
      c.strokeStyle = '#12152a'
      c.lineWidth = 3
      c.lineJoin = 'round'
      c.beginPath()
      c.moveTo(0, -13)
      c.lineTo(13, 9)
      c.lineTo(-13, 9)
      c.closePath()
      c.stroke()
      c.fill()
      c.restore()
    })
  }

  marks(): [string, boolean][] {
    const g = this.session.game
    return g.level.stars.map((st, i) => [LAMP[st.who], (g.got & (1 << i)) !== 0])
  }

  count(tiny: boolean) {
    const g = this.session.game
    return { s: tiny ? `${total(g)}/${g.level.par}` : `${total(g)} / ${g.level.par} 步`, good: total(g) <= g.level.par }
  }

  result() {
    const g = this.session.game
    const n = total(g)
    return {
      stars: rating(g),
      score: n,
      head: '两个人都到了！',
      why: [allStars(g) ? '星星捡齐了' : '还有星星没捡', n <= g.level.par ? `${n} 步，没超过目标 ${g.level.par}` : `${n} 步，目标是 ${g.level.par}`],
    }
  }

  help(who: Who, pad: boolean) {
    if (pad) return '手柄走路 · ✕ 喊「照这里」'
    return who ? '方向键走路 · 回车喊「照这里」' : 'WASD 走路 · E 喊「照这里」'
  }
  readonly touchHelp = '点哪里就走到哪里，按住滑动也能走'
  helpOnline() {
    return '方向键走路 · 空格「照这里」· 1 2 3 说话'
  }

  hint() {
    return showHint(this.session.game) ? '照着数字走' : '现在没有提示'
  }

  rows(): [string, string, () => void][] {
    const s = this.session
    if (!s.link) return []
    return [
      [
        'dark',
        `视野：${s.dark ? '只看自己的灯光' : '看见整张图'}`,
        () => {
          s.setDark(!s.dark)
          this.tools.settings.dark = s.dark
        },
      ],
    ]
  }
}

// 走到那一格要几步；要搭档帮忙才走得到的，算远很多。
function reach(g: Borrow, who: Who, at: number): number {
  if (g.pos[who] === at) return 0
  const path = walkTo(g.level, g.pos, who, at)
  if (!path) return 9999
  let pos = g.pos
  for (const to of path) {
    const dir = ([0, 1, 2, 3] as Dir[]).find((d) => pos[who] + DX[d] + DY[d] * g.level.w === to)!
    if (typeof tryMove(g.level, pos, who, dir) !== 'number') return 500 + path.length
    pos = who ? [pos[0], to] : [to, pos[1]]
  }
  return path.length
}

export const BORROW: Game = {
  id: 'borrow',
  name: '借光',
  line: '你的灯只能给搭档开路',
  tag: '合作',
  color: AMBER,
  ready: true,
  levels,
  kinds: Object.entries(RANDOM).map(([id, r]) => [id, r.label]),
  open: (spec, link, tools, o) => new BorrowPlay(spec, link, tools, o),
}
