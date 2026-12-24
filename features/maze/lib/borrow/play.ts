// 《借光》接到外壳上：按键、提示、音效、屏幕上的「照这里」和几句短话。

import type { Link, Msg } from '../link'
import type { InputFrame } from '../shell/input'
import type { Game, Play, Scene, Spec, Tools } from '../shell/game'
import { AMBER, LAMP, round, text, type Rect } from '../shell/ui'
import { burst, drawBorrow, newView, type BorrowView } from './draw'
import { RANDOM, type Who } from './level'
import { levels } from './levels'
import { allStars, rating, showHint, total, type BorrowEvent } from './rules'
import { BorrowSession, SAY } from './session'
import { THEMES } from './themes'

const NONE = { dirs: [], action: false }

export class BorrowPlay implements Play {
  readonly session: BorrowSession
  theme = THEMES[0]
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
        burst(this.view, (g.pos[e.who] % g.level.w) + 0.5, ((g.pos[e.who] / g.level.w) | 0) + 0.5, LAMP[e.who])
      }
      if (e.type === 'blocked') {
        sounds.blocked()
        const gate = e.why === 'gate'
        const n = gate ? ++this.told.gate : ++this.told.fog
        // 前几次撞上时说清楚为什么，之后就不啰嗦了。
        if (n <= 4) this.tools.toast(gate ? '石门关着：要有人踩住同样花纹的石板' : e.why === 'stuck' ? '灯没了，等搭档照回来' : '自己的灯照不开雾，要搭档的灯照到')
      }
      if (e.type === 'win') {
        for (const who of [0, 1] as Who[]) burst(this.view, (g.level.exit[who] % g.level.w) + 0.5, ((g.level.exit[who] / g.level.w) | 0) + 0.5, LAMP[who], 26)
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
    const size = v.small ? 58 : 76
    const y = v.h - size - (v.small ? 30 : 52)
    const right = { x: v.w - size - 18, y, w: size, h: size }
    return this.session.link ? [[this.session.me, right]] : [[0, { ...right, x: 18 }], [1, right]]
  }

  // 联机时的几句短话：不开语音也能商量。
  private phrases(v: Scene): Rect[] {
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
    // 联机时一个人打开菜单，另一个人还能走
    const events = v.live ? s.frame(v.dt, s.link ? this.mine(input) : input.players) : s.link && s.link.mateHere ? s.frame(v.dt, [NONE, NONE]) : []
    this.react(events)
    drawBorrow(v.c, s.game, this.view, v.box, {
      scale: v.scale,
      time: this.time,
      dt: v.dt,
      own: s.link && s.dark && !s.game.won ? s.me : null,
      say: s.say,
      words: SAY,
      theme: this.theme,
    })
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
        text(c, SAY[k + 1], r.x + r.w / 2, r.y + r.h / 2 + 1, { size: v.small ? 13 : 15, weight: 700, align: 'center', color: LAMP[s.me] })
      })
    }
    if (!input.touch) return
    for (const [who, r] of this.pingSpots(v)) {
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
    input.sticks.forEach((k, i) => {
      if (!k) return
      const color = LAMP[s.link ? s.me : i]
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
