// 「打烊以后」的外壳：标题、两间房、走近看、提示、笔记、结尾。只管这一帧画什么、点了什么，不碰浏览器。

import { ITEM, PUZZLE, ROOM, blueOpen, hint, news, open, redOpen, yellowOpen, type Action, type Item, type Puzzle, type State, type Who } from '../rules'
import { Session, newSeed, type Msg, type Wire } from '../session'
import { setupOf, walk, type Walk } from '../setup'
import { cover, plate, sprite, type Pics } from './pics'
import { drawRoom } from './room'
import { CLUES, SCENES, type SceneId } from './scenes'
import type { Sounds } from './sounds'
import { CREAM, GOLD, NIGHT, SOFT, UI, card, ease, inset, para, paraHeight, round, text, textWidth, type Ctx, type Input, type Rect } from './ui'

export interface Saved {
  state: State
  who: Who
  seen: string[]
}
export interface Deps {
  pics: Pics
  sounds: Sounds
  load(): Saved | null
  save(d: Saved | null): void
  soundOn?: (on: boolean) => void
}

type Screen = 'title' | 'play' | 'end'
type Modal = 'intro' | 'hint' | 'notes' | 'menu' | 'again'

export const TRAIN_TIME = 1.7
export const BEAT = 0.42
const STEP = 0.3

export class ToyshopApp {
  readonly ui = new UI()
  readonly pics: Pics
  readonly sounds: Sounds
  screen: Screen = 'title'
  session: Session | null = null
  scene: SceneId | null = null
  modal: Modal | null = null
  pairUp: (() => void) | null = null // 「两台设备一起玩」；没有联机就不显示
  again: (() => void) | null = null // 联机时一局完了，两边一起回到换角色
  small = false // 屏幕小，字和按钮要省着放
  compact = false // 横着拿的手机
  // 走近看的时候手上的东西，走开就清掉
  typed = ''
  seq: number[] = []
  sel = -1
  face = 0
  shake = { id: '', until: 0 }
  seen = new Set<SceneId>()
  noteTab: SceneId | null = null
  hintTab: Puzzle | null = null
  train = { n: 0, t: -99 }
  duck: { t: number; walk: Walk } | null = null
  tune: { t: number; pins: number[]; ok: boolean; beat: number } | null = null
  private pushing = false
  private talk: { s: string; at: number }[] = []
  private saying = { s: '', until: 0, from: -9 }
  private outAt = 0
  private sparks: { x: number; y: number; vx: number; vy: number; c: string; t: number }[] = []
  private readonly deps: Deps

  constructor(deps: Deps) {
    this.deps = deps
    this.pics = deps.pics
    this.sounds = deps.sounds
    this.ui.tapSound = () => this.sounds.tap()
  }

  get s(): State {
    return this.session!.state
  }
  get who(): Who {
    return this.session!.who
  }
  get online(): boolean {
    return !!this.session?.wire
  }
  get playing(): boolean {
    return this.screen === 'play'
  }

  // ---- 开局、接上、离开 ----

  private enter(session: Session, seen: string[] = []) {
    this.session = session
    this.screen = 'play'
    this.scene = null
    this.modal = null
    this.seen = new Set(seen as SceneId[])
    this.talk = []
    this.saying = { s: '', until: 0, from: -9 }
    this.duck = null
    this.tune = null
    this.outAt = 0
    this.train = { n: session.state.train.n, t: -99 }
    this.sparks = []
    this.clearHand()
    session.onChange = (a, b) => this.changed(a, b)
  }

  solo(saved?: Saved | null) {
    this.enter(new Session({ who: saved?.who ?? 0, state: saved?.state }), saved?.seen)
    if (!saved) this.modal = 'intro'
    this.keep()
  }

  connect(o: { wire: Wire; who: Who; fresh: boolean; saved?: Saved | null }) {
    const kept = o.fresh ? null : (o.saved ?? null)
    const host = o.wire.seat === 0
    this.enter(new Session({ who: o.who, wire: o.wire, state: kept?.state, seed: newSeed(), ready: o.fresh ? host : !!kept }), kept?.seen)
    if (o.fresh) this.modal = 'intro'
    this.session!.greet()
    this.keep()
  }

  disconnect() {
    if (!this.online) return
    this.session = null
    this.screen = 'title'
    this.scene = null
    this.modal = null
  }

  receive(m: Msg) {
    this.session?.receive(m)
  }

  private keep() {
    if (this.session?.ready) this.deps.save({ state: this.s, who: this.who, seen: [...this.seen] })
  }

  act(a: Action): boolean {
    return this.session!.act(a)
  }

  go(id: SceneId | null) {
    this.scene = id
    this.clearHand()
    if (id && CLUES[this.who].includes(id) && !this.seen.has(id)) {
      this.seen.add(id)
      this.keep()
    }
  }

  private clearHand() {
    this.typed = ''
    this.seq = []
    this.sel = -1
  }

  wrong(id: string) {
    this.shake = { id, until: this.ui.time + 0.45 }
    this.sounds.wrong()
  }
  jitter(id: string): number {
    const left = this.shake.id === id ? this.shake.until - this.ui.time : 0
    return left > 0 ? Math.sin(left * 60) * left * 18 : 0
  }

  // 局面变了：该动的动起来，该说的说一声。
  private changed(a: State, b: State) {
    const now = this.ui.time
    const same = a.seed === b.seed && b.v - a.v < 40
    if (!same) {
      this.train = { n: b.train.n, t: -99 }
      this.duck = null
      this.tune = null
      this.keep()
      return
    }
    let wait = 0
    if (b.train.n > a.train.n) {
      this.train = { n: b.train.n, t: now }
      this.sounds.whistle()
    }
    if (b.duck.n > a.duck.n && this.who) {
      this.duck = { t: now, walk: walk(setupOf(b.seed).maze, b.duck.furn) }
      wait = this.duck.walk.path.length * STEP
    }
    if (b.tune.n > a.tune.n) {
      this.tune = { t: now, pins: b.tune.pins, ok: b.tune.ok, beat: -1 }
      wait = Math.max(wait, BEAT * 6.5)
    }
    for (const p of ['till', 'drawer', 'bot', 'pack', 'map'] as const) if ((b.bad[p] ?? 0) > (a.bad[p] ?? 0)) this.wrong(p)
    const list = news(a, b, this.who)
    list.forEach((s, i) => this.talk.push({ s, at: now + wait + (b.train.n > a.train.n ? TRAIN_TIME : 0) + i * 0.1 }))
    const opened = [redOpen, blueOpen, yellowOpen].some((f) => !f(a) && f(b)) || (!a.found && b.found)
    if (opened) this.talk.push({ s: '*', at: now + wait })
    if (b.furn !== a.furn && b.furn.some((f, i) => f !== a.furn[i])) this.sounds.slide()
    if (b.out && !a.out) {
      this.outAt = now + 1.1
      this.sounds.win()
    }
    this.keep()
  }

  // 眼下手里看得见的东西：还在路上的先不算。
  get hand(): Item[] {
    const { s, who } = this
    let list = s.items[who]
    if (this.duck && who) list = list.filter((i) => i !== 'battery')
    if (s.train.item && s.train.at === who && this.ui.time - this.train.t < TRAIN_TIME) list = list.filter((i) => i !== s.train.item)
    return list
  }

  // ---- 每一帧 ----

  frame(c: Ctx, w: number, h: number, dt: number, input: Input) {
    const { ui } = this
    ui.begin(c, w, h, dt, input)
    this.compact = h < 500 && w > h
    this.small = Math.min(w, h) < 560
    const bg = c.createRadialGradient(w / 2, h * 0.42, 40, w / 2, h * 0.5, Math.max(w, h) * 0.75)
    bg.addColorStop(0, '#94706b')
    bg.addColorStop(1, NIGHT)
    c.fillStyle = bg
    c.fillRect(0, 0, w, h)
    this.tick()
    if (this.screen === 'title' || !this.session) this.title(c, w, h)
    else if (this.screen === 'end') this.ending(c, w, h)
    else this.play(c, w, h)
    this.drawSparks(c, dt)
  }

  private tick() {
    const now = this.ui.time
    if (this.duck && now - this.duck.t > this.duck.walk.path.length * STEP) {
      if (!this.duck.walk.found) this.say(this.duck.walk.got.length ? '只捡到一节，鸭子绕了一圈，又放回去了' : '鸭子绕了一圈，空着嘴回来了')
      this.duck = null
    }
    if (this.tune) {
      const beat = Math.floor((now - this.tune.t) / BEAT)
      if (beat !== this.tune.beat && beat < 6) {
        this.tune.beat = beat
        if (this.tune.pins[beat] >= 0) this.sounds.note(this.tune.pins[beat])
      }
      if (beat >= 7) {
        if (!this.tune.ok && this.who) this.say('曲子听着不对，盖子上的鸭子没有动')
        this.tune = null
      }
    }
    // 一句一句说，前一句至少留两秒
    this.talk.sort((a, b) => a.at - b.at)
    while (this.talk.length && this.talk[0].at <= now && (this.talk[0].s === '*' || now - this.saying.from > 2)) {
      const { s } = this.talk.shift()!
      if (s === '*') {
        this.sounds.open()
        this.burst()
      } else this.say(s)
    }
    if (this.outAt && now > this.outAt) {
      this.outAt = 0
      this.screen = 'end'
      this.scene = null
      this.modal = null
      this.burst(90)
    }
  }

  say(s: string) {
    this.saying = { s, until: this.ui.time + 3 + s.length * 0.12, from: this.ui.time }
    if (/送来了|开了：|弹开|叼回/.test(s)) this.sounds.item()
  }

  duckAt(): { cell: number; dir: number; next: number; k: number; got: number } | null {
    if (!this.duck) return null
    const { path, got } = this.duck.walk
    const t = (this.ui.time - this.duck.t) / STEP
    const i = Math.min(path.length - 1, Math.floor(t))
    const j = Math.min(path.length - 1, i + 1)
    return { cell: path[i].cell, dir: path[j].dir, next: path[j].cell, k: Math.min(1, t - i), got: got.filter((g) => g <= i).length }
  }

  // ---- 标题 ----

  private title(c: Ctx, w: number, h: number) {
    const { ui } = this
    cover(c, this.pics, 'title', { x: 0, y: 0, w, h })
    const wide = w > h * 1.1
    const g = wide ? c.createLinearGradient(0, 0, w * 0.75, 0) : c.createLinearGradient(0, h, 0, h * 0.2)
    g.addColorStop(0, 'rgba(48,26,34,0.94)')
    g.addColorStop(0.55, 'rgba(48,26,34,0.72)')
    g.addColorStop(1, 'rgba(48,26,34,0)')
    c.fillStyle = g
    c.fillRect(0, 0, w, h)
    const bw = Math.min(330, w - 48)
    const x = wide ? Math.max(28, w * 0.07) : (w - bw) / 2
    const big = this.compact ? 40 : Math.min(64, w * 0.15)
    const saved = this.deps.load()
    const n = 1 + (saved && !saved.state.out ? 1 : 0) + (this.pairUp ? 1 : 0)
    const bh = this.compact ? 46 : 54
    const total = big * 1.3 + (this.compact ? 58 : 84) + n * (bh + 12)
    let y = wide ? Math.max(18, (h - total) / 2) : h - total - 26
    text(c, '打烊以后', x, y + big * 0.55, { size: big, weight: 800, color: CREAM })
    y += big * 1.3
    y = para(c, '玩具店明天搬走，玩具们把门锁了。两个人，两间房，把线索说给对方听。', x, y, bw, { size: this.compact ? 14 : 16, color: 'rgba(251,241,222,0.86)' }) + (this.compact ? 12 : 22)
    const row = (label: string, kind: 'main' | 'plain') => {
      const hit = ui.button({ x, y, w: bw, h: bh }, label, { kind, size: 18 })
      y += bh + 12
      return hit
    }
    if (this.pairUp && row('两台设备一起玩', 'main')) this.pairUp()
    if (saved && !saved.state.out && row('接着上次一台设备的那局', this.pairUp ? 'plain' : 'main')) return this.solo(saved)
    if (row('一台设备，来回换房间', saved || this.pairUp ? 'plain' : 'main')) {
      if (saved && !saved.state.out) this.modal = 'again'
      else this.solo()
    }
    if (this.modal === 'again') {
      const r = this.panel(c, w, h, 340, 190)
      if (!r) return
      const at = para(c, '上次那局还没玩完。开新的，旧的就没有了。', r.x, r.y, r.w, { size: 17, weight: 600 })
      const b = { x: r.x, y: Math.max(at + 14, r.y + r.h - 50), w: (r.w - 10) / 2, h: 50 }
      if (ui.button(b, '先不开')) this.modal = null
      if (ui.button({ ...b, x: b.x + b.w + 10 }, '开新的', { kind: 'main' })) this.solo()
    }
  }

  // ---- 玩的时候 ----

  private play(c: Ctx, w: number, h: number) {
    const { ui } = this
    const wide = w > h * 1.05
    const top = this.compact ? 10 : 12
    // 弹出来的东西盖在上面时，下面的点按先收起来
    const over = !!this.modal || !!this.scene
    const taps = ui.taps
    const dropped = ui.dropped
    if (over) ui.block()

    const bar = this.small ? 40 : 46
    let room: Rect
    let bag: Rect
    let col: Rect
    let chips: Rect | null = null
    if (wide) {
      const rw = Math.min((h - 8) * 1.2, w - 2 * (this.compact ? 118 : 128))
      room = { x: (w - rw) / 2, y: (h - rw * 0.85) / 2, w: rw, h: rw * 0.85 }
      const cw = Math.max(108, Math.min(230, room.x + rw * 0.08))
      col = { x: 14, y: top, w: cw - 14, h: h - top * 2 }
      bag = { x: w - (this.small ? 72 : 88) - 12, y: top + bar + 14, w: this.small ? 72 : 88, h: h - top * 2 - bar - 14 }
    } else {
      const rw = Math.min(w * 1.05, (h - (this.small ? 330 : 250)) * 1.18)
      const rh = rw * 0.85
      col = { x: 14, y: top, w: w - 28, h: 92 }
      const y0 = top + bar + (this.small ? 34 : 60)
      const list = this.small ? 160 : 0
      const y1 = h - 98 - list
      room = { x: (w - rw) / 2, y: y0 + Math.max(0, (y1 - y0 - rh) / 2), w: rw, h: rh }
      bag = { x: 14, y: h - 86, w: w - 28, h: 76 }
      if (list) chips = { x: 14, y: Math.min(h - 98 - list, room.y + rh + 6), w: w - 28, h: list }
    }
    const poke = drawRoom(this, c, room, chips)
    this.header(c, w, col, bar, wide)
    this.bag(c, bag, wide)
    if (!over) poke()

    if (this.session!.playing) {
      if (this.scene) {
        if (this.modal) this.closeup(c, w, h, true)
        else {
          ui.taps = taps
          ui.dropped = dropped
          this.closeup(c, w, h, false)
        }
      }
      if (this.modal) {
        ui.taps = taps
        ui.dropped = dropped
        this.modals(c, w, h)
      }
    } else this.waiting(c, w, h, taps)
    this.banner(c, w, h)
  }

  private header(c: Ctx, w: number, col: Rect, bar: number, wide: boolean) {
    const { ui, s } = this
    const label = `你在${ROOM[this.who]}`
    text(c, label, col.x, col.y + bar / 2, { size: this.small ? 17 : 21, weight: 800, color: CREAM })
    // 三把锁
    const up = this.small ? 86 : 118
    const lx = col.x + (this.small ? 20 : 36)
    const ly = col.y + bar + (this.small ? 24 : 34)
    ;[['red', redOpen(s)], ['blue', blueOpen(s)], ['yellow', yellowOpen(s)]].forEach(([k, ok], i) => {
      sprite(c, this.pics, `s_lock_${k}${ok ? 1 : 0}` as 's_lock_red0', { x: lx + i * (this.small ? 34 : 46), y: ly }, up)
    })
    // 右上角
    const bw = this.small ? 62 : 76
    const x1 = w - 12
    const y = col.y
    if (ui.button({ x: x1 - 44, y, w: 44, h: bar }, '⋯', { kind: 'dark', size: 20 })) this.modal = 'menu'
    if (ui.button({ x: x1 - 44 - 8 - bw, y, w: bw, h: bar }, '提示', { kind: 'dark', size: 15 })) this.modal = 'hint'
    const third = { x: x1 - 44 - 16 - bw * 2, y, w: bw, h: bar }
    if (ui.button(third, '笔记', { kind: 'dark', size: 15 })) this.modal = 'notes'
    if (!this.online) {
      const r = wide ? { x: col.x, y: col.y + col.h - bar, w: Math.min(col.w, 116), h: bar } : { x: w - 12 - 108, y: y + bar + 10, w: 108, h: 40 }
      if (ui.button(r, `去${ROOM[1 - this.who]}`, { kind: 'main', size: 15 })) this.swap()
    }
  }

  // 一台设备：换到隔壁
  private swap() {
    this.session!.who = (1 - this.who) as Who
    this.go(null)
    this.duck = null
    this.keep()
  }

  private bag(c: Ctx, r: Rect, tall: boolean) {
    const list = this.hand
    if (!list.length) return
    const k = tall ? r.w : Math.min(r.h, 76)
    const n = list.length
    const box = tall ? { x: r.x, y: r.y, w: k, h: k * n + 8 * (n - 1) } : { x: r.x + (r.w - (k * n + 8 * (n - 1))) / 2, y: r.y, w: k * n + 8 * (n - 1), h: k }
    list.forEach((item, i) => {
      const q = tall ? { x: box.x, y: box.y + i * (k + 8), w: k, h: k } : { x: box.x + i * (k + 8), y: box.y, w: k, h: k }
      c.save()
      round(c, q, 16)
      c.fillStyle = 'rgba(52,28,34,0.66)'
      c.fill()
      c.restore()
      sprite(c, this.pics, `s_i_${item}`, { x: q.x + k / 2, y: q.y + k * 0.70 }, k * 0.74)
      text(c, ITEM[item], q.x + k / 2, q.y + k - 11, { size: 11.5, weight: 600, align: 'center', color: CREAM, max: k - 8 })
      if (this.ui.tap(q)) {
        const to: Partial<Record<Item, [SceneId, SceneId]>> = { key: ['train', 'train'], crank: ['train', 'music'], duckkey: ['train', 'floor'], battery: ['robot', 'train'] }
        this.go(to[item]![this.who])
        this.sounds.tap()
      }
    })
  }

  private banner(c: Ctx, w: number, h: number) {
    const left = this.saying.until - this.ui.time
    if (left <= 0) return
    const size = this.small ? 15 : 17
    const max = Math.min(460, w - 56)
    const tw = Math.min(max, textWidth(c, this.saying.s, size, 600))
    const th = paraHeight(c, this.saying.s, max, size, 600)
    const r = { x: (w - tw) / 2 - 20, y: this.small ? 8 : h > w ? 58 : 14, w: tw + 40, h: th + 18 }
    c.save()
    c.globalAlpha = Math.min(1, left * 3)
    card(c, r, 18, '#fff6e2')
    para(c, this.saying.s, r.x + 20, r.y + 9, max, { size, weight: 600 })
    c.restore()
  }

  private waiting(c: Ctx, w: number, h: number, taps: { x: number; y: number }[]) {
    const { ui } = this
    ui.taps = taps
    this.veil(c, w, h)
    const mate = this.session!.wire?.mateHere
    const r = this.panel(c, w, h, 340, 170, false)!
    text(c, mate ? '正在把这一局拿过来' : '等搭档回来', w / 2, r.y + 16, { size: 20, weight: 800, align: 'center' })
    para(c, mate ? '马上就好。' : '进度都在，搭档一回来就接着玩。', r.x, r.y + 44, r.w, { size: 16, color: SOFT })
    ui.block()
  }

  veil(c: Ctx, w: number, h: number) {
    c.fillStyle = 'rgba(38,18,26,0.58)'
    c.fillRect(0, 0, w, h)
  }

  // 走近看：左边（竖着拿时是上面）是画面，另一边是字和按钮。
  private closeup(c: Ctx, w: number, h: number, still: boolean) {
    const { ui } = this
    this.veil(c, w, h)
    const def = SCENES[this.scene!]
    const { art, side, all } = this.split(w, h, def.h)
    card(c, all, 24)
    c.save()
    round(c, art, 18)
    c.clip()
    c.fillStyle = '#d9b48c'
    c.fillRect(art.x, art.y, art.w, art.h)
    const dx = this.jitter(this.scene!)
    c.translate(dx, 0)
    const pen = def.draw(this, c, art, !still)
    c.restore()
    const close = ui.button(this.cross(all, side, art), '✕', { size: 18, k: 21 })
    pen?.(side)
    const outside = ui.taps.some((t) => t.x < all.x || t.x > all.x + all.w || t.y < all.y || t.y > all.y + all.h)
    if (close || outside || ui.input.keys.includes('Escape')) this.leave()
  }

  private leave() {
    this.release()
    this.go(null)
  }

  // 关闭：竖着拿时放在字那一栏，不挡画面。
  private cross(all: Rect, side: Rect, art: Rect): Rect {
    return { x: all.x + all.w - 50, y: side.y > art.y ? side.y - 5 : all.y + 8, w: 42, h: 42 }
  }

  split(w: number, h: number, ratio = 1): { art: Rect; side: Rect; all: Rect } {
    const p = this.small ? 10 : 16
    if (w > h * 1.05) {
      const ah = Math.min(h - (this.compact ? 16 : 48) - p * 2, (w * 0.62) * ratio, 820)
      const aw = Math.min(ah / ratio, w * 0.62)
      const sw = Math.max(220, Math.min(h > 760 ? 390 : 330, w - aw - p * 3 - 24))
      const ow = aw + sw + p * 3
      const oh = ah + p * 2
      const all = { x: (w - ow) / 2, y: (h - oh) / 2, w: ow, h: oh }
      const art = { x: all.x + p, y: all.y + p, w: aw, h: ah }
      return { all, art, side: { x: art.x + aw + p + 4, y: art.y, w: sw - 4, h: ah } }
    }
    const need = this.small ? 226 : 270
    const aw = Math.min(w - 16 - p * 2, (h - need - 40) / ratio, 760)
    const ah = aw * ratio
    const oh = ah + need + p * 2
    const all = { x: (w - aw) / 2 - p, y: Math.max(8, (h - oh) / 2), w: aw + p * 2, h: oh }
    const art = { x: all.x + p, y: all.y + p, w: aw, h: ah }
    return { all, art, side: { x: art.x + 4, y: art.y + ah + 10, w: aw - 8, h: need - 10 } }
  }

  // 门要按住才算推，松手就不算。
  hold(on: boolean) {
    if (on === this.pushing) return
    this.pushing = on
    this.act({ t: 'push', on, both: !this.online })
  }
  private release() {
    if (this.pushing) this.hold(false)
  }

  // ---- 弹出来的卡片 ----

  // 点外面就关。返回里面能写字的地方；这一帧刚关掉就返回 null。
  panel(c: Ctx, w: number, h: number, pw: number, ph: number, close = true): Rect | null {
    const { ui } = this
    if (close) this.veil(c, w, h)
    const r = { w: Math.min(pw, w - 24), h: Math.min(ph, h - 16), x: 0, y: 0 }
    r.x = (w - r.w) / 2
    r.y = (h - r.h) / 2
    card(c, r, 24)
    if (close) {
      if (ui.button({ x: r.x + r.w - 50, y: r.y + 8, w: 42, h: 42 }, '✕', { size: 18, k: 21 }) || ui.input.keys.includes('Escape')) {
        this.modal = null
        return null
      }
      if (ui.taps.some((t) => t.x < r.x || t.x > r.x + r.w || t.y < r.y || t.y > r.y + r.h)) {
        this.modal = null
        return null
      }
    }
    return { ...inset(r, 20), y: r.y + (close ? 26 : 24), h: r.h - 46 }
  }

  private modals(c: Ctx, w: number, h: number) {
    if (this.modal === 'intro') this.intro(c, w, h)
    else if (this.modal === 'hint') this.hints(c, w, h)
    else if (this.modal === 'notes') this.notes(c, w, h)
    else if (this.modal === 'menu') this.menu(c, w, h)
  }

  private intro(c: Ctx, w: number, h: number) {
    this.veil(c, w, h)
    const pw = Math.min(520, w - 24)
    const size = this.small ? 15 : 17
    const lines = [
      '玩具店明天就要搬走。最后一晚，你们俩留下来收拾，门却被玩具们从里面锁上了。',
      '老棕坐在门口：「要搬走？那我们怎么办？」',
      `你在${ROOM[this.who]}，${this.online ? '搭档' : '另一半线索'}在${ROOM[1 - this.who]}。两间房中间只有一个小洞，小火车钻得过去，人过不去。`,
      this.online ? '你们看到的不一样。看见什么，就说给对方听。' : '点「去修理间」「去店面」来回换。把一边看到的，用到另一边。',
    ]
    const bear = this.compact ? 0 : 104
    const ph = lines.reduce((n, s) => n + paraHeight(c, s, pw - 48, size) + 8, 0) + 52 + 92 + bear
    const r = { x: (w - pw) / 2, y: Math.max(8, (h - ph) / 2), w: pw, h: Math.min(ph, h - 16) }
    card(c, r, 24)
    let y = r.y + 22
    if (bear) {
      sprite(c, this.pics, 's_f_brown', { x: r.x + r.w / 2, y: y + 96 }, 100)
      y += bear
    }
    text(c, '打烊以后', r.x + r.w / 2, y + 12, { size: 24, weight: 800, align: 'center' })
    y += 36
    for (const s of lines) y = para(c, s, r.x + 24, y, pw - 48, { size }) + 8
    if (this.ui.button({ x: r.x + 24, y: r.y + r.h - 66, w: pw - 48, h: 50 }, '开始', { kind: 'main', size: 18 })) this.modal = null
    this.ui.block()
  }

  private hints(c: Ctx, w: number, h: number) {
    const { ui, s, who } = this
    const list = open(s, who)
    const r = this.panel(c, w, h, this.small ? 520 : 600, this.compact ? h : this.small ? 470 : 520)
    if (!r) return
    text(c, '卡在哪儿了？', r.x, r.y + 6, { size: 21, weight: 800 })
    let x = r.x
    let y = r.y + 32
    const now = this.hintTab && list.includes(this.hintTab) ? this.hintTab : null
    for (const id of list) {
      const bw = textWidth(c, PUZZLE[id], 15, 700) + 30
      if (x + bw > r.x + r.w) {
        x = r.x
        y += 46
      }
      if (ui.button({ x, y, w: bw, h: 38 }, PUZZLE[id], { size: 15, on: id === now })) this.hintTab = id
      x += bw + 8
    }
    y += 54
    if (!now) {
      para(c, '挑一样。提示分三级：先告诉你看哪里，再告诉你怎么想，最后才说答案。', r.x, y, r.w, { size: 16, color: SOFT })
      return ui.block()
    }
    const n = s.hints[`${now}:${who}`] ?? 0
    for (let i = 1; i <= n; i++) {
      text(c, `${i}`, r.x + 11, y + 13, { size: 14, weight: 800, align: 'center', color: '#b9782c' })
      y = para(c, hint(s, who, now, i as 1 | 2 | 3), r.x + 30, y, r.w - 30, { size: this.small ? 15 : 18 }) + 8
    }
    if (n < 3 && ui.button({ x: r.x, y: r.y + r.h - 48, w: r.w, h: 48 }, ['给我一个提示', '再说明白一点', '直接告诉我'][n], { kind: 'main' })) this.act({ t: 'hint', id: now })
    ui.block()
  }

  private notes(c: Ctx, w: number, h: number) {
    const { ui } = this
    this.veil(c, w, h)
    const list = CLUES[this.who].filter((id) => this.seen.has(id))
    const now = this.noteTab && list.includes(this.noteTab) ? this.noteTab : (list[0] ?? null)
    if (!now) {
      const r = this.panel(c, w, h, 360, 170)
      if (!r) return
      text(c, '笔记', r.x, r.y + 6, { size: 21, weight: 800 })
      para(c, '还没有。你走近看过的线索会自动记在这里。', r.x, r.y + 34, r.w, { size: 16, color: SOFT })
      return ui.block()
    }
    const def = SCENES[now]
    const { art, side, all } = this.split(w, h, def.h)
    card(c, all, 24)
    c.save()
    round(c, art, 18)
    c.clip()
    def.draw(this, c, art, false)
    c.restore()
    text(c, '笔记', side.x, side.y + 14, { size: 21, weight: 800 })
    let x = side.x
    let y = side.y + 40
    for (const id of list) {
      const bw = Math.min(side.w, textWidth(c, SCENES[id].name, 15, 700) + 28)
      if (x + bw > side.x + side.w) {
        x = side.x
        y += 46
      }
      if (ui.button({ x, y, w: bw, h: 38 }, SCENES[id].name, { size: 15, on: id === now })) this.noteTab = id
      x += bw + 8
    }
    const close = ui.button(this.cross(all, side, art), '✕', { size: 18, k: 21 })
    if (close || ui.input.keys.includes('Escape') || ui.taps.some((t) => t.x < all.x || t.x > all.x + all.w || t.y < all.y || t.y > all.y + all.h)) this.modal = null
    ui.block()
  }

  private menu(c: Ctx, w: number, h: number) {
    const { ui } = this
    const rows: [string, () => void][] = [
      [this.sounds.on ? '声音：开' : '声音：关', () => {
        this.sounds.on = !this.sounds.on
        this.deps.soundOn?.(this.sounds.on)
      }],
      ['再看一遍开头', () => (this.modal = 'intro')],
    ]
    if (this.online && this.pairUp) rows.push(['看联机状态，或者退出', () => {
      this.modal = null
      this.pairUp!()
    }])
    if (this.online && this.again) rows.push(['换角色，重新开一局', () => {
      this.modal = null
      this.again!()
    }])
    if (!this.online) rows.push(['回到标题', () => {
      this.keep()
      this.screen = 'title'
      this.scene = null
      this.modal = null
    }])
    const r = this.panel(c, w, h, 330, 66 + rows.length * 58)
    if (!r) return
    let y = r.y + 30
    for (const [label, fn] of rows) {
      if (ui.button({ x: r.x, y, w: r.w, h: 48 }, label)) {
        fn()
        break
      }
      y += 56
    }
    ui.block()
  }

  // ---- 结尾 ----

  private ending(c: Ctx, w: number, h: number) {
    const { ui, s } = this
    const g = c.createLinearGradient(0, 0, 0, h)
    g.addColorStop(0, '#f6c9a0')
    g.addColorStop(1, '#c98a80')
    c.fillStyle = g
    c.fillRect(0, 0, w, h)
    const wide = w > h * 1.05
    const im = plate('end')
    const pw = wide ? Math.min(w * 0.56, (h * 0.96) / im.h) : Math.min(w * 1.08, (h * 0.5) / im.h)
    const art = wide ? { x: w * 0.02, y: (h - pw * im.h) / 2, w: pw, h: pw * im.h } : { x: (w - pw) / 2, y: 6, w: pw, h: pw * im.h }
    const pic = this.pics.get('end')
    const bob = Math.sin(ui.time * 5) * 1.5
    if (pic) c.drawImage(pic, art.x, art.y + bob, art.w, art.h)
    const x = wide ? art.x + art.w : 24
    const tw = wide ? w - x - Math.max(20, w * 0.04) : w - 48
    const size = this.small ? 15 : 20
    const hints = Object.values(s.hints).reduce<number>((n, v) => n + (v ?? 0), 0)
    const min = Math.max(1, Math.round((s.ended - s.began) / 60000))
    const lines = '天快亮了。卡车上，老棕坐在最高的地方，怀里抱着那张地图。\n搬家单最后一行写着：一件也不许落下。'
    const lh = paraHeight(c, lines, tw, size)
    const head = this.small ? 48 : 70
    const total = head + 4 + lh + 40 + 2 * 58
    let y = wide ? Math.max(10, (h - total) / 2) : Math.min(art.y + art.h, h - total - 14)
    text(c, '一起出来了', x, y + head * 0.42, { size: this.small ? 28 : 46, weight: 800 })
    y = para(c, lines, x, y + head, tw, { size })
    text(c, `用了 ${min} 分钟，看了 ${hints} 次提示`, x, y + 18, { size: size - 1, weight: 700, color: SOFT })
    y += 42
    const bw = Math.min(tw, 320)
    if (this.online) {
      if (ui.button({ x, y, w: bw, h: 50 }, '换边再玩一局', { kind: 'main', size: 17 })) this.again?.()
      y += 58
    } else if (ui.button({ x, y, w: bw, h: 50 }, '再来一局，答案会变', { kind: 'main', size: 17 })) return this.solo()
    else y += 58
    if (!this.online && ui.button({ x, y, w: bw, h: 50 }, '回到标题', { size: 17 })) {
      this.deps.save(null)
      this.session = null
      this.screen = 'title'
    }
  }

  // ---- 彩纸 ----

  private burst(n = 46) {
    const { ui } = this
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2
      const v = 120 + ((i * 73) % 220)
      this.sparks.push({ x: ui.w / 2, y: ui.h * 0.4, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 160, c: ['#e2706c', GOLD, '#6fae93', '#5a93c4', '#a98bcd'][i % 5], t: 0 })
    }
  }
  private drawSparks(c: Ctx, dt: number) {
    this.sparks = this.sparks.filter((p) => p.t < 1.8)
    for (const p of this.sparks) {
      p.t += dt
      p.vy += 420 * dt
      p.x += p.vx * dt
      p.y += p.vy * dt
      c.save()
      c.globalAlpha = 1 - ease((p.t - 1) / 0.8)
      c.translate(p.x, p.y)
      c.rotate(p.t * 7 + p.vx)
      c.fillStyle = p.c
      c.fillRect(-5, -3, 10, 6)
      c.restore()
    }
  }
}
