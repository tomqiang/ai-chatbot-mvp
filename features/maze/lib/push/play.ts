// 《推墙》接到外壳上：选入口、转砖、走路，每回合限时，搭档的动作一步一步播出来。

import { DX, DY, type Dir } from '../types'
import type { Link, Msg } from '../link'
import type { Game, Play, Scene, Spec, Tools } from '../shell/game'
import { round, text, width, type Ctx, type Rect } from '../shell/ui'
import { arrowArt, drawBoard, gemArt, PUSH_THEMES, seedArt, slotAt, table, TEAM, TileCache } from './draw'
import { linked, N, reach, slotInfo, spin, type Action, type act } from './rules'
import { KINDS, PushSession } from './session'

type Who = 0 | 1
type Out = ReturnType<typeof act>
type Anim = { kind: 'slide'; slot: number; t: number } | { kind: 'walk'; who: Who; path: number[]; got: Out['got']; t: number } | null

const LIMIT = 45
const RING = [0, 1, 2, 3, 4, 5, 8, 7, 6, 11, 10, 9] // 键盘绕着棋盘转一圈的顺序

interface Layout {
  T: number
  x: number
  y: number
  cards: [Rect, Rect]
  keys: Rect[] // 两个操作按钮
  tall: boolean
}

export class PushPlay implements Play {
  readonly session: PushSession
  theme = PUSH_THEMES[0]
  private tools: Tools
  private cache = new TileCache()
  private time = 0
  private anim: Anim = null
  private slot = 1
  private turns = 0
  private twist = false
  private cursor = -1
  private left = LIMIT
  private turnKey = ''
  private held = ''
  private heldAt = 0
  private told = 0
  private seats: [string, string]
  noteY = 0

  constructor(spec: Spec, link: Link | null, tools: Tools, o: { epoch: number; announce: boolean }) {
    this.tools = tools
    this.session = new PushSession(spec, link, o)
    this.seats = link ? (link.seat ? ['搭档', '你'] : ['你', '搭档']) : ['玩家 1', '玩家 2']
  }

  get spec() {
    return this.session.spec
  }
  get epoch() {
    return this.session.epoch
  }
  get won() {
    return this.session.state.phase === 'over' && !this.anim
  }
  get title() {
    return KINDS[(this.spec as { diff: keyof typeof KINDS }).diff].label
  }
  get back() {
    return this.theme.table[1]
  }
  get ink() {
    return '#fff3dc'
  }

  start(spec: Spec) {
    // 重来就是换一盘新的
    const old = this.session.spec as { seed: number }
    const s = spec as { kind: 'random'; diff: string; seed: number }
    this.session.start(s.seed === old.seed ? { ...s, seed: (Math.random() * 1e9) | 0 } : s)
    this.fresh()
  }
  private fresh() {
    this.anim = null
    this.twist = false
    this.cursor = -1
    this.turnKey = ''
  }
  receive(m: Msg) {
    const e = this.session.epoch
    if (m.k === 'lim' && m.e === e) {
      this.session.limit = m.on === true
      this.left = LIMIT
      return true
    }
    const ok = this.session.receive(m)
    if (this.session.epoch !== e) this.fresh()
    return ok
  }
  sendAll() {
    this.session.sendAll()
  }

  readonly rail = true

  private layout(v: Scene): Layout {
    const { box } = v
    const tall = v.h > v.w * 1.02
    if (tall) {
      const card = Math.max(74, Math.min(104, box.h * 0.15))
      const foot = v.small ? 58 : 72
      const T = Math.min(box.w / (N + 1.9), (box.h - card - foot - 22) / (N + 1.9))
      const y = box.y + card + 10 + T + Math.max(0, box.h - card - foot - 22 - T * (N + 1.9)) / 2
      const cw = (box.w - 18) / 2
      const by = Math.min(y + T * (N + 1) + 8, box.y + box.h - foot)
      const kw = Math.min(190, (box.w - 30) / 2)
      return {
        T,
        x: (v.w - T * N) / 2,
        y,
        cards: [
          { x: box.x + 4, y: box.y + 4, w: cw, h: card },
          { x: box.x + 14 + cw, y: box.y + 4, w: cw, h: card },
        ],
        keys: [
          { x: v.w / 2 - kw - 6, y: by, w: kw, h: foot - 10 },
          { x: v.w / 2 + 6, y: by, w: kw, h: foot - 10 },
        ],
        tall,
      }
    }
    const side = Math.max(118, Math.min(230, v.w * 0.17))
    const T = Math.min((box.w - side * 2) / (N + 1.9), (box.h - 6) / (N + 1.9))
    const y = box.y + (box.h - T * N) / 2
    const x = (v.w - T * N) / 2
    const ch = Math.min(box.h * 0.46, 250)
    const cy = v.rail ? box.y + 54 : v.small ? box.y + 2 : Math.max(box.y + 8, y + T * 0.2)
    const cards: [Rect, Rect] = [
      { x: box.x + 10, y: cy, w: side - 16, h: ch },
      { x: v.w - box.x - side + 6, y: cy, w: side - 16, h: ch },
    ]
    const who = this.session.state.turn
    const kh = v.small ? 44 : 60
    const ky = cy + ch + (v.small ? 8 : 18)
    return {
      T,
      x,
      y,
      cards,
      keys: [
        { x: cards[who].x, y: ky, w: cards[who].w, h: kh },
        { x: cards[who].x, y: ky + kh + 8, w: cards[who].w, h: kh },
      ],
      tall,
    }
  }

  private run(a: Action) {
    const slot = this.slot
    const who = this.session.state.turn
    const out = this.session.do(a)
    if (out) this.show(a, out, who, slot)
  }

  private show(a: Action, out: Out, who: Who, slot: number) {
    const { sounds } = this.tools
    this.twist = a.a === 'twist'
    this.cursor = this.session.state.pawns[this.session.state.turn]
    if (a.a === 'push') {
      this.anim = { kind: 'slide', slot: a.slot ?? slot, t: 0 }
      sounds.gate(true)
    }
    if (a.a === 'twist') sounds.tap()
    if (a.a === 'walk') this.anim = { kind: 'walk', who, path: out.path, got: out.got, t: 0 }
    if (a.a === 'skip') this.tools.toast('时间到，换人')
  }

  frame(v: Scene) {
    const { c, ui, input, dt } = v
    const g = this.session
    this.time += dt
    const { sounds } = this.tools

    // 动画走完才轮到下一个动作
    if (this.anim) {
      const a = this.anim
      if (a.kind === 'slide') {
        a.t += dt / 0.42
        if (a.t >= 1) this.anim = null
      } else {
        const was = Math.floor(a.t)
        a.t += dt * 7
        const now = Math.min(Math.floor(a.t), a.path.length - 1)
        for (let i = was + 1; i <= now; i++) {
          sounds.step(a.who)
          if (a.got.some((x) => x.at === a.path[i])) sounds.star(a.who)
        }
        if (a.t >= a.path.length - 1 + (a.got.length ? 1.5 : 0.4)) {
          if (a.path.length === 1 && a.got.length) sounds.star(a.who)
          this.anim = null
        }
      }
    } else if (g.pending.length) {
      const who = g.state.turn
      const n = g.next()
      if (n) this.show(n.a, n.out, who, this.slot)
    }

    const s = g.state
    const key = `${g.epoch}:${s.turns}`
    if (key !== this.turnKey && !this.anim) {
      this.turnKey = key
      this.left = LIMIT
      this.twist = false
      this.turns = 0
      if (this.slot === s.banned) this.slot = RING[(RING.indexOf(this.slot) + 1) % 12]
      this.cursor = s.pawns[s.turn]
      if (g.mine && s.phase !== 'over' && s.turns) sounds.ping(s.turn)
    }
    const may = v.live && g.mine && !this.anim && s.phase !== 'over' && !g.pending.length
    if (!this.anim && s.phase !== 'over' && g.limit && (v.live || (g.link?.mateHere ?? false))) {
      this.left = Math.max(0, this.left - dt)
      if (this.left === 0 && may) this.run({ a: 'skip' })
    }

    const L = this.layout(v)
    if (may) this.control(v, L)
    this.noteY = L.y + L.T * 3.5 - 20

    table(c, v.w, v.h, this.theme)
    const state = g.state
    const aim = this.anim || state.phase !== 'push' ? null : g.mine ? { slot: this.slot, turns: this.turns } : g.aim
    const glow = !this.anim && state.phase === 'walk' && !this.twist ? reach(state.tiles, state.pawns[state.turn]) : null
    const w = state.want
    drawBoard(c, state, {
      T: L.T,
      x: L.x,
      y: L.y,
      slide: this.anim?.kind === 'slide' ? { slot: this.anim.slot, t: this.anim.t } : null,
      walk: this.anim?.kind === 'walk' ? this.anim : null,
      aim: aim && { slot: aim.slot, ways: spin(state.spare.ways, aim.turns), color: TEAM[state.turn].main },
      glow,
      twist: this.twist && state.phase === 'walk',
      wants: [w[0][0] ?? -1, w[0][1] ?? -1, w[1][0] ?? -1, w[1][1] ?? -1],
      time: this.time,
      scale: v.scale,
      glad: state.phase === 'over' && !this.anim ? state.winner : null,
    }, this.theme, this.cache)

    // 入口箭头
    if (state.phase === 'push' && !this.anim) {
      for (let slot = 0; slot < 12; slot++) {
        if (aim?.slot === slot) continue
        const [x, y] = slotAt(slot, L.T)
        const { dir } = slotInfo(slot)
        const no = slot === state.banned
        arrowArt(c, L.x + x + DX[dir] * L.T * 0.2, L.y + y + DY[dir] * L.T * 0.2, dir, L.T * (no ? 0.1 : 0.17), no ? 'rgba(255,255,255,0.18)' : g.mine ? 'rgba(255,245,210,0.92)' : 'rgba(255,245,210,0.35)')
      }
    }
    // 键盘走路时的光标
    if (may && state.phase === 'walk' && input.usingKeys && this.cursor >= 0) {
      c.strokeStyle = '#fff'
      c.lineWidth = 3.5
      round(c, L.x + (this.cursor % N) * L.T + 3, L.y + Math.floor(this.cursor / N) * L.T + 3, L.T - 6, L.T - 6, L.T * 0.12)
      c.stroke()
    }
    this.card(c, L.cards[0], 0, v.small)
    this.card(c, L.cards[1], 1, v.small)
    if (!may && !g.mine && state.phase !== 'over' && v.live) this.note(c, L, `${this.seats[state.turn]}在${state.phase === 'push' ? '推' : '走'}……`)
    void ui
  }

  private control(v: Scene, L: Layout) {
    const { ui, input } = v
    const g = this.session
    const s = g.state
    const noArt = { art: () => {} }
    // 键盘和手柄：按一下动一下，按住会连着动
    const dirs = [...input.players[0].dirs, ...input.players[1].dirs]
    const now = dirs.length ? String(dirs[0]) : ''
    let d: Dir | null = null
    if (now !== this.held) {
      this.held = now
      this.heldAt = this.time + 0.32
      if (now) d = dirs[0]
    } else if (now && this.time > this.heldAt) {
      this.heldAt = this.time + 0.13
      d = dirs[0]
    }
    if (!input.usingKeys) d = null
    const ok = input.players[0].action || input.players[1].action
    const cell = (i: number): Rect => ({ x: L.x + (i % N) * L.T, y: L.y + Math.floor(i / N) * L.T, w: L.T, h: L.T })

    if (s.phase === 'push') {
      const pick = (slot: number, turns: number) => {
        this.slot = slot
        this.turns = turns
        g.point(slot, ((turns % 4) + 4) % 4)
        this.tools.sounds.tap()
      }
      for (let slot = 0; slot < 12; slot++) {
        const [x, y] = slotAt(slot, L.T)
        const r = { x: L.x + x - L.T / 2, y: L.y + y - L.T / 2, w: L.T, h: L.T }
        if (!ui.button(`slot:${slot}`, r, '', noArt)) continue
        if (slot === s.banned) this.tools.toast('不能马上推回去，换个入口')
        else if (slot === this.slot) pick(slot, this.turns + 1)
        else pick(slot, this.turns)
      }
      if (d === 1 || d === 3) {
        let i = RING.indexOf(this.slot)
        do i = (i + (d === 1 ? 1 : 11)) % 12
        while (RING[i] === s.banned)
        pick(RING[i], this.turns)
      }
      if (d === 0 || d === 2) pick(this.slot, this.turns + (d === 2 ? 1 : 3))
      const turn = this.key(v, 'spin', L.keys[0], '转一下', false)
      const push = this.key(v, 'push', L.keys[1], '推！', true)
      if (turn) pick(this.slot, this.turns + 1)
      else if (push || ok) this.run({ a: 'push', slot: this.slot, turns: ((this.turns % 4) + 4) % 4 })
      return
    }

    const near = reach(s.tiles, s.pawns[s.turn])
    for (let i = 0; i < N * N; i++) {
      if (!ui.button(`cell:${i}`, cell(i), '', noArt)) continue
      if (this.twist) return this.turnTile(i)
      if (near.has(i)) return this.run({ a: 'walk', to: i })
      if (++this.told < 4) this.tools.toast('这里走不到，亮着的格子才能去')
    }
    if (d !== null) {
      const x = (this.cursor % N) + DX[d]
      const y = Math.floor(this.cursor / N) + DY[d]
      const to = this.twist ? (x >= 0 && y >= 0 && x < N && y < N ? y * N + x : null) : linked(s.tiles, this.cursor, d)
      if (to !== null) this.cursor = to
    }
    const n = s.twists[s.turn]
    const can = n > 0 || s.twisting >= 0
    const twist = this.key(v, 'twist', L.keys[0], this.twist ? '转好了' : `转砖 ×${n}`, false, !can) || (input.menu.hint && can)
    const stay = this.key(v, 'stay', L.keys[1], '停在这里', true)
    if (twist) {
      this.twist = !this.twist
      if (this.twist) this.tools.toast('点一块砖，点一下转一下')
      else this.cursor = s.pawns[s.turn]
    } else if (stay) this.run({ a: 'walk', to: s.pawns[s.turn] })
    else if (ok) {
      if (this.twist) this.turnTile(this.cursor)
      else if (near.has(this.cursor)) this.run({ a: 'walk', to: this.cursor })
    }
  }

  private turnTile(at: number) {
    const s = this.session.state
    if (at !== s.twisting && s.twists[s.turn] <= 0) return this.tools.toast('转砖用完了，只能接着转刚才那块')
    this.run({ a: 'twist', at })
  }

  private wantKeys: { r: Rect; label: string; main: boolean; off: boolean }[] = []
  private key(v: Scene, id: string, r: Rect, label: string, main: boolean, off = false): boolean {
    this.wantKeys.push({ r, label, main, off })
    return v.ui.button(`key:${id}`, r, label, { off, art: () => {} })
  }

  overlay(v: Scene) {
    const { c } = v
    const color = TEAM[this.session.state.turn].main
    for (const { r, label, main, off } of this.wantKeys) {
      c.globalAlpha = off ? 0.4 : 1
      round(c, r.x, r.y + 4, r.w, r.h, 16)
      c.fillStyle = 'rgba(40,20,10,0.35)'
      c.fill()
      round(c, r.x, r.y, r.w, r.h, 16)
      c.fillStyle = main ? color : '#fff6df'
      c.fill()
      c.strokeStyle = main ? 'rgba(255,255,255,0.65)' : color
      c.lineWidth = 2.5
      c.stroke()
      text(c, label, r.x + r.w / 2, r.y + r.h / 2 + 1, { size: v.small ? 16 : 20, weight: 900, align: 'center', color: main ? '#fff' : color, max: r.w - 12 })
      c.globalAlpha = 1
    }
    this.wantKeys = []
  }

  private note(c: Ctx, L: Layout, s: string) {
    const r = L.keys[0]
    text(c, s, L.tall ? (L.keys[0].x + L.keys[1].x + L.keys[1].w) / 2 : r.x + r.w / 2, r.y + r.h / 2, { size: 17, weight: 800, align: 'center', color: '#fff3dc', max: L.tall ? 300 : r.w })
  }

  private card(c: Ctx, r: Rect, who: Who, small: boolean) {
    const g = this.session
    const s = g.state
    const t = TEAM[who]
    const on = s.turn === who && s.phase !== 'over'
    c.globalAlpha = on || s.phase === 'over' ? 1 : 0.78
    round(c, r.x, r.y + 5, r.w, r.h, 18)
    c.fillStyle = 'rgba(40,20,10,0.3)'
    c.fill()
    round(c, r.x, r.y, r.w, r.h, 18)
    c.fillStyle = '#fff6df'
    c.fill()
    c.strokeStyle = t.main
    c.lineWidth = on ? 5 : 2.5
    c.stroke()
    const flat = r.w > r.h * 1.2 // 竖屏或矮屏：横着排
    const goal = s.goal
    const dots = (x: number, y: number, gap: number, k: number) => {
      for (let i = 0; i < goal; i++) {
        c.fillStyle = i < s.score[who] ? t.main : 'rgba(120,80,50,0.2)'
        c.beginPath()
        c.arc(x + (i - (goal - 1) / 2) * gap, y, k, 0, 7)
        c.fill()
      }
    }
    const want = s.want[who]
    if (flat) {
      seedArt(c, r.x + 24, r.y + r.h * 0.36, 0.8, who)
      text(c, this.seats[who], r.x + 24, r.y + r.h - 16, { size: 12, weight: 800, align: 'center', color: t.main, max: 44 })
      const cx = r.x + 46 + (r.w - 52) / 2
      const k = Math.min(1.35, r.h / 62, (r.w - 56) / 74)
      want.forEach((id, i) => gemArt(c, cx + (i - (want.length - 1) / 2) * 36 * k, r.y + r.h * 0.4, k, id))
      dots(cx, r.y + r.h - 17, 15, 5)
    } else {
      const big = !small && r.h > 190
      text(c, this.seats[who], r.x + r.w / 2 + 14, r.y + (big ? 30 : 20), { size: big ? 20 : 15, weight: 900, align: 'center', color: t.main })
      const nw = width(c, this.seats[who], big ? 20 : 15, 900)
      seedArt(c, r.x + r.w / 2 - nw / 2 - 8, r.y + (big ? 30 : 20), big ? 0.72 : 0.52, who)
      if (big) text(c, '要找', r.x + r.w / 2, r.y + 62, { size: 14, align: 'center', color: '#8a6748' })
      const k = Math.min(big ? 1.9 : 1.25, (r.w - 16) / 74)
      want.forEach((id, i) => gemArt(c, r.x + r.w / 2 + (i - (want.length - 1) / 2) * 38 * k, r.y + r.h * (big ? 0.5 : 0.46), k, id))
      dots(r.x + r.w / 2, r.y + r.h * 0.74, Math.min(24, (r.w - 24) / goal), big ? 7.5 : 5)
      if (big) text(c, `还能转砖 ${s.twists[who]} 次`, r.x + r.w / 2, r.y + r.h - 24, { size: 13, align: 'center', color: '#8a6748' })
    }
    if (on && g.limit) {
      const k = this.left / LIMIT
      c.fillStyle = 'rgba(120,80,50,0.16)'
      round(c, r.x + 14, r.y + r.h - 8, r.w - 28, 4, 2)
      c.fill()
      c.fillStyle = this.left < 10 ? '#e0392b' : t.main
      round(c, r.x + 14, r.y + r.h - 8, Math.max(4, (r.w - 28) * k), 4, 2)
      c.fill()
    }
    c.globalAlpha = 1
  }

  marks(): [string, boolean][] {
    return []
  }
  count(tiny: boolean) {
    const s = this.session.state
    const time = this.session.limit && s.phase !== 'over' ? ` · ${Math.ceil(this.left)} 秒` : ''
    return { s: `第 ${Math.floor(s.turns / 2) + 1} 回合${tiny && time ? time : time}`, good: true }
  }
  result() {
    const s = this.session.state
    const w = s.winner ?? 0
    const { link } = this.session
    return {
      stars: -1,
      score: 1,
      winner: w,
      head: link ? (w === link.seat ? '你赢了！' : '搭档赢了！') : `玩家 ${w + 1} 赢了！`,
      why: [`宝贝 ${s.score[w]} 比 ${s.score[1 - w]}`, `一共 ${Math.ceil((s.turns + 1) / 2)} 回合`],
    }
  }
  badge(c: Ctx, x: number, y: number, k: number) {
    seedArt(c, x, y, k, this.session.state.winner ?? 0, Math.abs(Math.sin(this.time * 5)) * 6, true)
  }
  help() {
    return this.session.state.phase === 'push' ? '← → 换入口 · ↑ ↓ 转 · 回车推' : '方向键走 · 回车停下'
  }
  helpOnline() {
    return this.session.state.phase === 'push' ? '← → 换入口 · ↑ ↓ 转 · 空格推' : '方向键走 · 空格停下'
  }
  rows(): [string, string, () => void][] {
    const g = this.session
    return [
      [
        'limit',
        `每回合限时：${g.limit ? '45 秒' : '不限'}`,
        () => {
          g.limit = !g.limit
          this.left = LIMIT
          g.link?.send({ k: 'lim', e: g.epoch, on: g.limit })
        },
      ],
    ]
  }
}

export const PUSH: Game = {
  id: 'push',
  name: '推墙',
  line: '推动整行整列，抢先拿宝',
  tag: '对战',
  color: '#7fcf6a',
  ready: true,
  levels: () => [],
  kinds: Object.entries(KINDS).map(([id, k]) => [id, k.label]),
  rules: ['轮到你：先选一个箭头，把手上的砖推进去，整行跟着挪。', '再沿着通的路走。路过自己要的宝贝就捡到，不用走回家。', '两件目标随便先拿哪件；每人还有两次机会转一块砖。'],
  open: (spec, link, tools, o) => new PushPlay(spec, link, tools, o),
}
