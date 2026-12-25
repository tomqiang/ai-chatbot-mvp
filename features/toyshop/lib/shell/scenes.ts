// 走近看：每样东西一张近景，旁边是字和按钮。笔记里用的也是这些画面，只是不能点。

import { ITEM, faceNow, locksOpen, type Item } from '../rules'
import { COLOR_HEX, COLS, FRIENDS, FURNITURE, MAP_H, MAP_W, MOVES, PATIENTS, ROWS, cellName, rng, setupOf, wishText, EYES, LAMPS, type Rule } from '../setup'
import { BEAT, TRAIN_TIME, type ToyshopApp } from './app'
import type { Pic } from './art'
import { Plate, cover, plate, shadow, spot, sprite, zone } from './pics'
import { FRIEND_SIZE, floorThings, friendPic, gridNames, rings, toyScale } from './room'
import { CREAM, INK, PINK, SOFT, card, para, paraHeight, round, text, type Ctx, type Point, type Rect } from './ui'

export type SceneId = 'till' | 'shelf' | 'cards' | 'house' | 'robot' | 'door' | 'rings' | 'bear' | 'train' | 'cabinet' | 'ticket' | 'manual' | 'music' | 'floor' | 'pack' | 'note'
export interface Scene {
  name: string
  h: number // 画面高是宽的几倍
  draw(a: ToyshopApp, c: Ctx, r: Rect, live: boolean): (side: Rect) => void
}

// 走近看过就记进笔记的线索
export const CLUES: [SceneId[], SceneId[]] = [
  ['till', 'rings', 'shelf', 'cards'],
  ['ticket', 'manual', 'pack', 'note'],
]

// 旁边那一栏：从上往下写。
class Side {
  y: number
  readonly size: number
  constructor(
    readonly a: ToyshopApp,
    readonly c: Ctx,
    readonly r: Rect,
    title: string,
  ) {
    this.size = a.small ? 15 : a.ui.h > 760 ? 19 : 17
    text(c, title, r.x, r.y + 14, { size: a.small ? 19 : 25, weight: 800, max: r.w - 48 })
    this.y = r.y + (a.small ? 34 : 44)
  }
  say(s: string, soft = false) {
    this.y = para(this.c, s, this.r.x, this.y, this.r.w, { size: this.size, color: soft ? SOFT : INK }) + 6
  }
  slip(s: string) {
    // 一张小纸条
    const h = paraHeight(this.c, s, this.r.w - 28, this.size, 600) + 18
    round(this.c, { x: this.r.x, y: this.y, w: this.r.w, h }, 10)
    this.c.fillStyle = '#ffe9a8'
    this.c.fill()
    para(this.c, s, this.r.x + 14, this.y + 9, this.r.w - 28, { size: this.size, weight: 600 })
    this.y += h + 10
  }
  // 按钮贴着底边往上排
  private foot = 0
  button(label: string, o: { kind?: 'main' | 'plain' | 'pink'; off?: boolean; on?: boolean } = {}): boolean {
    const h = 48
    const r = { x: this.r.x, y: this.r.y + this.r.h - h - this.foot, w: this.r.w, h }
    this.foot += h + 9
    return this.a.ui.button(r, label, { kind: o.kind ?? 'main', off: o.off, on: o.on })
  }
  get last(): Rect {
    return { x: this.r.x, y: this.r.y + this.r.h - 48 - Math.max(0, this.foot - 57), w: this.r.w, h: 48 }
  }
}

function pic(a: ToyshopApp, c: Ctx, name: Pic, r: Rect) {
  const im = a.pics.get(name)
  if (im) c.drawImage(im, r.x, r.y, r.w, (r.w * im.height) / im.width)
}

function sheet(a: ToyshopApp, c: Ctx, r: Rect, bg: Pic, tilt: number, body: (w: number, h: number, u: number) => void, k = { w: 0.84, h: 0.86 }, fill = '#fff8e8') {
  cover(c, a.pics, bg, r)
  c.save()
  c.translate(r.x + r.w / 2, r.y + r.h / 2)
  c.rotate(tilt)
  const w = r.w * k.w
  const h = r.h * k.h
  card(c, { x: -w / 2, y: -h / 2, w, h }, 6, fill)
  c.translate(-w / 2, -h / 2)
  body(w, h, w / 100)
  c.restore()
}

function pinhead(c: Ctx, x: number, y: number, k: number) {
  c.fillStyle = 'rgba(60,20,20,0.3)'
  c.beginPath()
  c.arc(x + k * 0.3, y + k * 0.5, k, 0, Math.PI * 2)
  c.fill()
  c.fillStyle = PINK
  c.beginPath()
  c.arc(x, y, k, 0, Math.PI * 2)
  c.fill()
  c.fillStyle = 'rgba(255,255,255,0.5)'
  c.beginPath()
  c.arc(x - k * 0.3, y - k * 0.3, k * 0.35, 0, Math.PI * 2)
  c.fill()
}

const till: Scene = {
  name: '收银机便条',
  h: 1,
  draw(a, c, r, live) {
    const P = plate('register')
    pic(a, c, 'register', r)
    const { s } = a
    const setup = setupOf(s.seed)
    const screen = zone(r, P.screen)
    const bad = a.shake.id === 'till' && a.shake.until > a.ui.time
    const show = s.till ? '已开' : a.typed || '---'
    text(c, show, screen.x + screen.w / 2, screen.y + screen.h / 2, { size: screen.h * 0.62, weight: 700, align: 'center', color: bad ? '#ff8a78' : '#8ff0c4' })
    if (live && !s.till) {
      const press = (k: string) => {
        a.sounds.key()
        if (k === '清') a.typed = ''
        else if (k === '开') {
          if (a.typed.length === 3) a.act({ t: 'till', v: a.typed })
          else a.wrong('till')
          a.typed = ''
        } else if (a.typed.length < 3) a.typed += k
      }
      for (const [k, box] of Object.entries(P.keys)) {
        const q = zone(r, box)
        if (a.ui.held(q)) {
          round(c, q, 10)
          c.fillStyle = 'rgba(80,30,30,0.22)'
          c.fill()
        }
        if (a.ui.tap(q)) press(k)
      }
      for (const k of a.ui.input.keys) {
        if (/^\d$/.test(k)) press(k)
        else if (k === 'Enter') press('开')
        else if (k === 'Backspace') a.typed = a.typed.slice(0, -1)
      }
    }
    return (q) => {
      const t = new Side(a, c, q, '收银机')
      t.slip(`老板的便条：发条钥匙锁进去了。密码是「${PATIENTS[setup.till.who]}」的修理费，三位数。`)
      if (s.till) t.say('抽屉开着，里面的东西都拿走了。', true)
      else t.say('修理费写在哪儿？这边没有。', true)
    }
  },
}

const shelf: Scene = {
  name: '货架',
  h: plate('shelf').h,
  draw(a, c, r) {
    const P = plate('shelf')
    pic(a, c, 'shelf', r)
    const v = new Plate(r, P.basis as never)
    const rowsOf = setupOf(a.s.seed).shelf
    rowsOf.forEach((row, k) =>
      row.forEach((toy, i) => {
        if (!toy) return
        const p = v.at(P.x[i], -0.02, P.z[2 - k])
        const on = a.tune && a.tune.beat === i && a.tune.pins[i] === k
        const hop = on || (a.s.tune.ok && toy === 'duck') ? Math.abs(Math.sin(a.ui.time * 7 + i)) * 0.05 : 0
        shadow(c, p, v.up * 0.17, v.up * 0.035, 0.32)
        sprite(c, a.pics, `s_f_${toy}` as Pic, { x: p.x, y: p.y - hop * v.up }, v.up * toyScale(toy))
      }),
    )
    return (q) => {
      const t = new Side(a, c, q, '货架')
      t.say('三层，六列。每件玩具都有自己的老位置，谁也没动过。')
      t.say(a.s.tune.ok ? '鸭子们还在小声哼那首歌。' : '鸭子好像比别的玩具多。', true)
    }
  },
}

const cards: Scene = {
  name: '心愿卡',
  h: 0.8,
  draw(a, c, r) {
    cover(c, a.pics, 'cork', r)
    const list = setupOf(a.s.seed).wishes[0]
    const u = r.w / 100
    list.forEach((w, i) => {
      const x = r.x + r.w * [0.5, 0.42, 0.56][i]
      const y = r.y + r.h * [0.2, 0.5, 0.8][i]
      c.save()
      c.translate(x, y)
      c.rotate([-0.035, 0.03, -0.02][i])
      const bw = u * 72
      const bh = r.h * 0.24
      card(c, { x: -bw / 2, y: -bh / 2, w: bw, h: bh }, 5, ['#fff8e8', '#e8f3ea', '#fdeae0'][i])
      sprite(c, a.pics, friendPic(w.a, true), { x: -bw / 2 + u * 10, y: bh * 0.34 }, bh * 0.72 * Math.min(1.1, FRIEND_SIZE[w.a]))
      text(c, wishText(w), -bw / 2 + u * 20, 2, { size: u * 5, weight: 600, max: bw - u * 24 })
      pinhead(c, 0, -bh / 2 + u * 1.5, u * 1.7)
      c.restore()
    })
    return (q) => {
      const t = new Side(a, c, q, '心愿卡')
      t.say('五件修好的玩具要装箱，它们各有各的心愿。这里有三张。')
      t.say('箱子在哪边，就念给哪边听。', true)
    }
  },
}

const ringsScene: Scene = {
  name: '套圈',
  h: 1,
  draw(a, c, r) {
    const g = c.createLinearGradient(0, r.y, 0, r.y + r.h)
    g.addColorStop(0, '#8fb9a5')
    g.addColorStop(0.72, '#a9cbb5')
    g.addColorStop(0.72, '#e3cfa6')
    g.addColorStop(1, '#d6bd8f')
    c.fillStyle = g
    c.fillRect(r.x, r.y, r.w, r.h)
    rings(a, c, { x: r.x + r.w / 2, y: r.y + r.h * 0.86 }, r.w * 1.35, 's_ring', 's_post')
    return (q) => {
      const t = new Side(a, c, q, '套圈')
      t.say('五个颜色的木圈，叠得整整齐齐。')
      t.say('谁会在意它们的顺序呢？', true)
    }
  },
}

// 屏幕上一点落在哪一格；不在格子里是 -1
function cellAt(v: Plate, g: { x: number; y: number; c: number; z: number }, p: Point): number {
  const f = v.floor(p, g.z)
  const x = Math.floor((f.x - g.x) / g.c)
  const y = Math.floor((f.y - g.y) / g.c)
  return x < 0 || y < 0 || x >= COLS || y >= ROWS ? -1 : y * COLS + x
}
function tile(c: Ctx, v: Plate, g: { x: number; y: number; c: number; z: number }, cell: number, fill: string) {
  const x = g.x + (cell % COLS) * g.c
  const y = g.y + Math.floor(cell / COLS) * g.c
  c.beginPath()
  for (const [i, j] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
    const p = v.at(x + i * g.c, y + j * g.c, g.z)
    c.lineTo(p.x, p.y)
  }
  c.closePath()
  c.fillStyle = fill
  c.fill()
}

const house: Scene = {
  name: '娃娃屋',
  h: 0.86,
  draw(a, c, r, live) {
    const P = plate('house')
    c.fillStyle = '#7d5f62'
    c.fillRect(r.x, r.y, r.w, r.h)
    pic(a, c, 'house', r)
    const v = new Plate(r, P.basis as never)
    const { s, ui } = a
    const can = live && !s.battery
    // 家具有高度：点到它身上也算拿起来
    const pick = (p: Point) => {
      const hit = s.furn.map((cell, i) => ({ i, cell })).filter(({ cell }) => {
        const q = v.at(P.grid.x + ((cell % COLS) + 0.5) * P.grid.c, P.grid.y + (Math.floor(cell / COLS) + 0.5) * P.grid.c, P.grid.z)
        return Math.abs(p.x - q.x) < v.up * 0.3 && p.y < q.y + v.up * 0.16 && p.y > q.y - v.up * 0.62
      })
      hit.sort((p1, q1) => Math.floor(p1.cell / COLS) - Math.floor(q1.cell / COLS))
      return hit[0]?.i ?? -1
    }
    const put = (i: number, p: Point) => {
      const to = cellAt(v, P.grid, p)
      if (to < 0 || to === s.furn[i]) return
      if (!a.act({ t: 'furn', i, to })) {
        a.sounds.thud()
        a.say(s.furn.includes(to) ? '这一格已经有东西了' : '放不下，隔壁那一格好像有东西挡着')
      }
    }
    let held = -1
    if (can) {
      if (ui.from && ui.press && ui.dragged) held = pick(ui.from)
      if (ui.dropped) {
        const i = pick(ui.dropped.from)
        if (i >= 0) put(i, ui.dropped.at)
        a.sel = -1
      }
      for (const p of ui.taps.filter((t) => t.x > r.x && t.x < r.x + r.w && t.y > r.y && t.y < r.y + r.h)) {
        const i = pick(p)
        if (i >= 0) a.sel = a.sel === i ? -1 : i
        else if (a.sel >= 0) {
          put(a.sel, p)
          a.sel = -1
        }
        ui.taps = ui.taps.filter((t) => t !== p)
      }
      if (a.sel >= 0) tile(c, v, P.grid, s.furn[a.sel], 'rgba(240,180,76,0.75)')
      if (held >= 0) {
        const to = cellAt(v, P.grid, ui.press!)
        if (to >= 0) tile(c, v, P.grid, to, 'rgba(240,180,76,0.75)')
      }
      if (ui.input.hover && pick(ui.input.hover) >= 0) ui.hot = true
    }
    gridNames(c, v, P.grid)
    floorThings(a, c, v, P.grid, { duck: false, held, at: ui.press })
    if (held >= 0) sprite(c, a.pics, `s_furn${held}` as Pic, { x: ui.press!.x, y: ui.press!.y + v.up * 0.2 }, v.up * 1.06)
    return (q) => {
      const t = new Side(a, c, q, '娃娃屋')
      if (s.battery) t.say('隔壁传来一声「咔」，小家具不动了。', true)
      else {
        t.say('里面有凳子、木箱、小柜子，摆得和隔壁修理间一模一样。')
        t.say(a.sel >= 0 ? `拿起了${FURNITURE[a.sel]}，点一格放下。` : '拖动小家具。或者点一下家具，再点一格。', true)
        if (!a.small) t.say(`现在：${s.furn.map((f, i) => `${FURNITURE[i]} ${cellName(f)}`).join('，')}`, true)
      }
    }
  },
}

function glow(c: Ctx, x: number, y: number, k: number, color: string) {
  c.save()
  c.fillStyle = color
  c.shadowColor = color
  c.shadowBlur = k * 1.6
  c.beginPath()
  c.arc(x, y, k, 0, Math.PI * 2)
  c.fill()
  c.fillStyle = 'rgba(255,255,255,0.55)'
  c.shadowBlur = 0
  c.beginPath()
  c.arc(x - k * 0.3, y - k * 0.3, k * 0.3, 0, Math.PI * 2)
  c.fill()
  c.restore()
}

function eyes(c: Ctx, box: Rect, kind: number, mood: 'on' | 'happy' | 'off') {
  const y = box.y + box.h * 0.5
  const k = box.h * 0.2
  c.save()
  c.strokeStyle = c.fillStyle = mood === 'off' ? 'rgba(120,160,170,0.35)' : '#7ff0e0'
  if (mood !== 'off') {
    c.shadowColor = '#46d8ff'
    c.shadowBlur = k * 0.7
  }
  c.lineWidth = k * 0.42
  c.lineCap = 'round'
  for (const side of [-1, 1]) {
    const x = box.x + box.w * (0.5 + side * 0.23)
    c.beginPath()
    if (mood === 'off') {
      c.moveTo(x - k, y)
      c.lineTo(x + k, y)
      c.stroke()
    } else if (mood === 'happy' || kind === 2) {
      // 弯：月牙，两头朝下
      c.arc(x, y + k * 0.5, k, Math.PI * 1.08, Math.PI * 1.92)
      c.stroke()
    } else if (kind === 0) {
      c.arc(x, y, k, 0, Math.PI * 2)
      c.fill()
    } else c.fillRect(x - k * 0.9, y - k * 0.9, k * 1.8, k * 1.8)
  }
  if (mood === 'happy') {
    c.beginPath()
    c.arc(box.x + box.w / 2, y + k * 0.6, k * 0.55, 0.15 * Math.PI, 0.85 * Math.PI)
    c.stroke()
  }
  c.restore()
}

const LAMP_HEX = ['#ff5a4d', '#ffd24a', '#4f9dff']

const robot: Scene = {
  name: '机器人',
  h: 1,
  draw(a, c, r, live) {
    const P = plate('robot')
    pic(a, c, 'robot', r)
    const { s, ui } = a
    const f = faceNow(s)
    const on = s.bot.on
    const face = zone(r, P.face)
    eyes(c, face, f.eyes, s.bot.ok ? 'happy' : on ? 'on' : 'off')
    if (on) {
      const p = spot(r, P.ant)
      glow(c, p.x, p.y, P.antr * r.w, s.bot.ok ? '#7de08f' : LAMP_HEX[f.lamp])
      P.belly.forEach((b, i) => {
        const q = spot(r, b)
        if (s.bot.ok || i < f.belly) glow(c, q.x, q.y, r.w * 0.019, '#ffe28a')
      })
    }
    const say = (m: number) => {
      const before = s.bot.round
      if (a.act({ t: 'press', m }) && a.s.bot.round > before) a.sounds.item()
    }
    if (live && on && !s.bot.ok) {
      const hit = P.hit
      ;([['head', 0], ['belly', 3], ['left', 1], ['right', 2]] as const).forEach(([k, m]) => {
        if (ui.tap(zone(r, hit[k]))) say(m)
      })
    }
    return (q) => {
      const t = new Side(a, c, q, '机器人')
      if (!on) {
        t.say('它低着头，胸口的电池仓开着，里面是空的，能放两节。')
        if (a.hand.includes('battery') && live) {
          if (t.button('装电池')) a.act({ t: 'bot' })
        } else t.say('隔壁会不会有电池？', true)
        return
      }
      if (s.bot.ok) return t.say('它冲你眨了眨眼。蓝锁已经开了。', true)
      t.say('它醒了，歪着头等你打招呼。它只认说明书上的打法。')
      // 三个小圆点：对了几回
      for (let i = 0; i < 3; i++) {
        c.beginPath()
        c.arc(q.x + 9 + i * 24, t.y + 10, 7, 0, Math.PI * 2)
        c.fillStyle = i < s.bot.round ? '#6fae93' : 'rgba(67,38,31,0.18)'
        c.fill()
      }
      text(c, '连对三回', q.x + 82, t.y + 10, { size: 14, color: SOFT })
      const w = (q.w - 9) / 2
      MOVES.forEach((m, i) => {
        const b = { x: q.x + (i % 2) * (w + 9), y: q.y + q.h - 105 + Math.floor(i / 2) * 55, w, h: 47 }
        if (ui.button(b, m, { size: 15, off: !live })) say(i)
      })
    }
  },
}

const door: Scene = {
  name: '店门',
  h: 1,
  draw(a, c, r, live) {
    const P = plate('door')
    pic(a, c, 'door', r)
    const { s, ui } = a
    const v = new Plate(r, P.basis as never)
    ;[['red', s.tune.ok], ['blue', s.bot.ok], ['yellow', s.packed]].forEach(([k, ok], i) => sprite(c, a.pics, `s_lock_${k}${ok ? 1 : 0}` as Pic, spot(r, P.locks[i]), v.up * 1.15))
    return (q) => {
      const t = new Side(a, c, q, s.found ? '一起推' : '店门')
      if (!s.found) {
        t.say('红锁听八音盒的，蓝锁听机器人的，黄锁听要搬家的玩具的。')
        const n = [s.tune.ok, s.bot.ok, s.packed].filter(Boolean).length
        t.say(n === 3 ? '锁都开了，可是老棕靠着门，不肯动。' : `还锁着 ${3 - n} 把。`, true)
        return
      }
      t.say(a.online ? '老棕让开了。门很沉，数一二三，两边同时按住。' : '老棕让开了。门很沉，用力按住。')
      const b = { x: q.x, y: q.y + q.h - 64, w: q.w, h: 64 }
      const on = live && ui.held(b)
      ui.button(b, on ? '用力推……' : '按住推门', { kind: 'main', size: 19 })
      if (live) a.hold(on)
      if (a.online) t.say(s.push[1 - a.who] ? '搭档正在推。' : '搭档还没按。', true)
    }
  },
}

const bear: Scene = {
  name: '老棕',
  h: 1,
  draw(a, c, r, live) {
    const { s } = a
    if (locksOpen(s)) return map(a, c, r, live)
    const g = c.createLinearGradient(0, r.y, 0, r.y + r.h)
    g.addColorStop(0, '#3f7577')
    g.addColorStop(1, '#2b5557')
    c.fillStyle = g
    c.fillRect(r.x, r.y, r.w, r.h)
    const p = { x: r.x + r.w / 2, y: r.y + r.h * 0.9 }
    shadow(c, p, r.w * 0.26, r.w * 0.06)
    sprite(c, a.pics, 's_f_brown', p, r.w * 0.86, { squash: 1 + Math.sin(a.ui.time * 1.8) * 0.01 })
    return (q) => {
      const n = [s.tune.ok, s.bot.ok, s.packed].filter(Boolean).length
      const t = new Side(a, c, q, '老棕')
      t.say(['「门是我们锁的。你们明天搬走，谁还记得坏掉的玩具？」', '「哼，修好了一个。还有两个呢。」', '「……你们是认真的？那最后一个也别落下。」'][n])
      t.say('红锁归鸭子们管，蓝锁归机器人，黄锁归等着装箱的那五个。', true)
    }
  },
}

// 搬家单对应的地图：只在店面看得到。
function map(a: ToyshopApp, c: Ctx, r: Rect, live: boolean) {
  const { s } = a
  const trip = setupOf(s.seed).trip
  c.fillStyle = '#e9d7ae'
  c.fillRect(r.x, r.y, r.w, r.h)
  const m = r.w * 0.11
  const step = (r.w - 2 * m) / (MAP_W - 1)
  const at = (i: number): Point => ({ x: r.x + m + (i % MAP_W) * step, y: r.y + r.h * 0.09 + Math.floor(i / MAP_W) * step * ((r.h * 0.8) / (step * (MAP_H - 1))) })
  const rowStep = at(MAP_W).y - at(0).y
  // 街区
  const rand = rng(s.seed + 3)
  for (let y = 0; y < MAP_H - 1; y++)
    for (let x = 0; x < MAP_W - 1; x++) {
      const p = at(y * MAP_W + x)
      const w = step * 0.6
      const h = rowStep * 0.6
      const q = { x: p.x + (step - w) / 2, y: p.y + (rowStep - h) / 2, w, h }
      const k = rand()
      round(c, q, step * 0.09)
      c.fillStyle = k < 0.3 ? '#a8c79a' : ['#e8b79a', '#dcc08a', '#c9b3cf', '#a9c4cb'][Math.floor(rand() * 4)]
      c.fill()
      if (k < 0.3) {
        for (let i = 0; i < 3; i++) {
          c.fillStyle = '#6f9c74'
          c.beginPath()
          c.arc(q.x + w * (0.25 + i * 0.25), q.y + h * (i % 2 ? 0.35 : 0.62), w * 0.13, 0, Math.PI * 2)
          c.fill()
        }
      } else {
        c.fillStyle = 'rgba(90,45,40,0.28)'
        c.beginPath()
        c.moveTo(q.x + w * 0.2, q.y + h * 0.5)
        c.lineTo(q.x + w * 0.5, q.y + h * 0.22)
        c.lineTo(q.x + w * 0.8, q.y + h * 0.5)
        c.closePath()
        c.fill()
        c.fillRect(q.x + w * 0.28, q.y + h * 0.5, w * 0.44, h * 0.3)
      }
    }
  c.strokeStyle = '#fffaf0'
  c.lineCap = 'round'
  c.lineWidth = step * 0.2
  c.beginPath()
  for (let i = 0; i < MAP_W; i++) {
    c.moveTo(at(i).x, at(i).y)
    c.lineTo(at((MAP_H - 1) * MAP_W + i).x, at((MAP_H - 1) * MAP_W + i).y)
  }
  for (let j = 0; j < MAP_H; j++) {
    c.moveTo(at(j * MAP_W).x, at(j * MAP_W).y)
    c.lineTo(at(j * MAP_W + MAP_W - 1).x, at(j * MAP_W + MAP_W - 1).y)
  }
  c.stroke()
  for (let i = 0; i < MAP_W * MAP_H; i++) {
    const p = at(i)
    const start = i === trip.start
    const on = s.found ? i === trip.goal : i === a.sel
    c.beginPath()
    c.arc(p.x, p.y, step * (start || on ? 0.2 : 0.12), 0, Math.PI * 2)
    c.fillStyle = start ? '#8b5a3c' : on ? PINK : '#d9b98a'
    c.fill()
    if (live && !start && !s.found && a.ui.tap({ x: p.x - step / 2, y: p.y - rowStep / 2, w: step, h: rowStep })) {
      a.sel = i
      a.sounds.tap()
    }
    if (on) text(c, '★', p.x, p.y, { size: step * 0.24, align: 'center', color: CREAM })
  }
  const p = at(trip.start)
  c.fillStyle = '#8b5a3c'
  c.beginPath()
  c.moveTo(p.x, p.y - step * 0.42)
  c.lineTo(p.x - step * 0.13, p.y - step * 0.22)
  c.lineTo(p.x + step * 0.13, p.y - step * 0.22)
  c.closePath()
  c.fill()
  text(c, '老店', p.x, p.y + step * 0.31, { size: Math.max(12, step * 0.19), weight: 800, align: 'center', color: '#6d4029' })
  return (q: Rect) => {
    const t = new Side(a, c, q, '新店在哪儿？')
    if (s.found) return t.say('老棕把地图折好，塞进了自己的口袋。「走吧，去推门。」')
    t.say('「你说新店也有我们的位置？那你指给我看。」老棕递来一张地图。')
    t.say('从老店出门，脸朝箭头。怎么走，搭档那边有。', true)
    if (live && t.button('就是这里', { off: a.sel < 0 })) {
      const at2 = a.sel
      a.sel = -1
      a.act({ t: 'map', at: at2 })
    }
  }
}

const train: Scene = {
  name: '小火车',
  h: 0.72,
  draw(a, c, r) {
    const { s, ui } = a
    cover(c, a.pics, 'wood', r)
    c.save()
    // 铁轨
    c.fillStyle = '#7c4a2a'
    const y = r.y + r.h * 0.76
    const slope = 0.367
    for (let i = -8; i < 9; i++) {
      const x = r.x + r.w / 2 + i * r.w * 0.075
      c.save()
      c.translate(x, y + (x - r.x - r.w / 2) * slope)
      c.transform(1, slope, 0.62, -0.47, 0, 0)
      c.fillRect(-r.w * 0.012, -r.w * 0.09, r.w * 0.024, r.w * 0.18)
      c.restore()
    }
    c.restore()
    const here = s.train.at === a.who && ui.time - a.train.t > TRAIN_TIME * 0.7
    const p = { x: r.x + r.w * 0.5, y }
    if (here) {
      shadow(c, p, r.w * 0.36, r.w * 0.14, 0.2)
      sprite(c, a.pics, 's_train', p, r.w * 0.56)
      const item = a.sel >= 0 ? a.hand[a.sel] : undefined
      if (item) sprite(c, a.pics, `s_i_${item}`, { x: p.x - r.w * 0.05, y: p.y - r.w * 0.15 }, r.w * 0.3)
    }
    return (q) => {
      const t = new Side(a, c, q, '小火车')
      if (!s.train.on) {
        if (a.who) return t.say('墙上有个小洞，铁轨从隔壁钻过来。车还停在那边。')
        t.say('铁轨钻过墙上的小洞，通到修理间。车不动，侧面有个上发条的孔。')
        if (a.hand.includes('key')) {
          if (t.button('上发条')) a.act({ t: 'wind' })
        }
        return
      }
      if (!here) {
        t.say(ui.time - a.train.t < TRAIN_TIME ? '呜——' : '火车在隔壁。')
        if (ui.time - a.train.t > TRAIN_TIME && t.button('叫火车过来')) a.act({ t: 'call' })
        return
      }
      const list: Item[] = a.hand
      if (a.sel >= list.length) a.sel = -1
      t.say(list.length ? '挑一样放上去，送给搭档。' : '手上没有东西可以送。')
      if (t.button(a.sel >= 0 ? '开车' : '空车开过去', { kind: a.sel >= 0 ? 'main' : 'plain' })) {
        const item = a.sel >= 0 ? list[a.sel] : null
        a.sel = -1
        a.act({ t: 'send', item })
      }
      list.forEach((item, i) => {
        const w = (q.w - 9) / 2
        if (ui.button({ x: q.x + (i % 2) * (w + 9), y: t.y + 4 + Math.floor(i / 2) * 52, w, h: 44 }, ITEM[item], { size: 15, on: a.sel === i })) a.sel = a.sel === i ? -1 : i
      })
    }
  },
}

const cabinet: Scene = {
  name: '工具柜',
  h: 1,
  draw(a, c, r, live) {
    const P = plate('cabinet')
    pic(a, c, 'cabinet', r)
    const { s, ui } = a
    const lit = s.drawer ? setupOf(s.seed).rings : a.seq
    lit.forEach((k, i) => {
      const p = spot(r, P.led[i])
      glow(c, p.x, p.y, P.ledr * r.w, COLOR_HEX[k])
    })
    if (live && !s.drawer)
      Object.entries(P.btn).forEach(([k, box]) => {
        const q = zone(r, box)
        if (ui.held(q)) {
          c.beginPath()
          c.arc(q.x + q.w / 2, q.y + q.h / 2, q.w * 0.42, 0, Math.PI * 2)
          c.fillStyle = 'rgba(80,30,30,0.25)'
          c.fill()
        }
        if (!ui.tap(q)) return
        a.sounds.key()
        a.seq.push(Number(k))
        if (a.seq.length === 5) {
          a.act({ t: 'drawer', v: a.seq })
          a.seq = []
        }
      })
    return (q) => {
      const t = new Side(a, c, q, '工具柜')
      if (s.drawer) return t.say('抽屉开着，发条已经拿走了。', true)
      t.say('抽屉没有钥匙孔，只有五个颜色的按钮。每个颜色按一次，顺序要对。')
      t.say('面板上刻着一摞圈，旁边一个向下的箭头。', true)
      if (live && a.seq.length && t.button('重新按', { kind: 'plain' })) a.seq = []
    }
  },
}

const ticket: Scene = {
  name: '修理单',
  h: 1,
  draw(a, c, r) {
    const { till: bill } = setupOf(a.s.seed)
    sheet(a, c, r, 'cork', -0.02, (w, h, u) => {
      text(c, '修理单', w / 2, h * 0.13, { size: u * 9, weight: 800, align: 'center', color: '#b4504b' })
      text(c, '一二三玩具店 修理间', w / 2, h * 0.22, { size: u * 4.4, align: 'center', color: SOFT })
      PATIENTS.forEach((n, i) => {
        const y = h * (0.34 + i * 0.135)
        text(c, n, u * 10, y, { size: u * 7, weight: 700 })
        text(c, `${bill.price[i]} 元`, w - u * 10, y, { size: u * 7, weight: 700, align: 'right' })
        c.fillStyle = 'rgba(67,38,31,0.14)'
        c.fillRect(u * 10, y + h * 0.065, w - u * 20, 1.5)
      })
      text(c, '都修好了，等人来接。', w / 2, h * 0.92, { size: u * 5, align: 'center', color: SOFT })
      pinhead(c, w / 2, h * 0.035, u * 1.8)
    })
    return (q) => {
      const t = new Side(a, c, q, '修理单')
      t.say('四件玩具，四个价钱。')
      t.say('这边没有要用到价钱的地方。隔壁呢？', true)
    }
  },
}

function ruleText(r: Rule): string {
  const parts: string[] = []
  if (r.lamp !== undefined) parts.push(`天线是${LAMPS[r.lamp]}的`)
  if (r.eyes !== undefined) parts.push(`眼睛是${EYES[r.eyes]}的`)
  if (r.belly !== undefined) parts.push(`肚子亮 ${r.belly} 盏灯`)
  return parts.length ? `${parts.join('，而且')}` : '前面几条都对不上'
}

const manual: Scene = {
  name: '机器人说明书',
  h: 1.08,
  draw(a, c, r) {
    const list = setupOf(a.s.seed).manual
    sheet(a, c, r, 'cork', 0.012, (w, h, u) => {
      text(c, '怎么跟机器人打招呼', w / 2, h * 0.085, { size: u * 6.6, weight: 800, align: 'center' })
      text(c, '从上往下看，第一条对上的就照做，后面的不用管。', w / 2, h * 0.16, { size: u * 3.7, align: 'center', color: '#a24640', max: w - u * 8 })
      list.forEach((rule, i) => {
        const y = h * (0.215 + i * 0.15)
        round(c, { x: u * 5, y, w: w - u * 10, h: h * 0.132 }, u * 2)
        c.fillStyle = i % 2 ? 'rgba(77,134,184,0.13)' : 'rgba(240,180,76,0.2)'
        c.fill()
        text(c, String(i + 1), u * 10.5, y + h * 0.066, { size: u * 6, weight: 800, align: 'center', color: '#b9782c' })
        text(c, ruleText(rule), u * 16, y + h * 0.042, { size: u * 4.6, weight: 600, max: w - u * 24 })
        text(c, `→ ${MOVES[rule.move]}`, u * 16, y + h * 0.094, { size: u * 4.8, weight: 800, color: '#a24640' })
      })
      pinhead(c, w / 2, h * 0.025, u * 1.6)
    }, { w: 0.92, h: 0.93 }, '#fff3cf')
    return (q) => {
      const t = new Side(a, c, q, '说明书')
      t.say('机器人的脾气写得明明白白。')
      t.say('左边、右边，是说看着它的人的左右。', true)
    }
  },
}

const music: Scene = {
  name: '八音盒',
  h: 1,
  draw(a, c, r, live) {
    const P = plate('music')
    pic(a, c, 'music', r)
    const { s, ui } = a
    const v = new Plate(r, P.basis as never)
    const k = P.step * r.w
    const can = live && !s.tune.ok && !a.tune
    const beat = a.tune?.beat ?? -1
    if (beat >= 0 && beat < 6) {
      const p = spot(r, P.holes[`0,${beat}` as '0,0'])
      round(c, { x: p.x - k * 0.42, y: p.y - k * 0.5, w: k * 0.84, h: v.up * 0.74 + k }, k * 0.3)
      c.fillStyle = 'rgba(240,180,76,0.42)'
      c.fill()
    }
    for (let row = 0; row < 3; row++)
      for (let i = 0; i < 6; i++) {
        const p = spot(r, P.holes[`${row},${i}` as '0,0'])
        if (s.pins[i] === row) sprite(c, a.pics, 's_pin', p, v.up * (beat === i ? 1.25 : 1.05))
        if (can && ui.tap({ x: p.x - k / 2, y: p.y - v.up * 0.185, w: k, h: v.up * 0.37 })) {
          a.act({ t: 'pin', c: i, r: row })
          a.sounds.note(row)
        }
      }
    if (s.crank) {
      const p = spot(r, P.crank)
      sprite(c, a.pics, 's_mcrank', p, v.up * 1.15, { turn: a.tune ? ((ui.time - a.tune.t) / BEAT) * 1.6 : 0.3 })
    }
    return (q) => {
      const t = new Side(a, c, q, '八音盒')
      if (s.tune.ok) return t.say('曲子对了。盖子上的鸭子轻轻点头，红锁开了。', true)
      t.say('三排孔，六拍。每一拍插一根针。曲谱丢了，盖子上只剩一只黄鸭子。')
      if (!live) return
      if (!s.crank) {
        if (a.hand.includes('crank')) {
          if (t.button('装上摇把')) a.act({ t: 'crank' })
        } else t.say('侧面的摇把不见了。', true)
      } else if (t.button('摇一摇', { off: !!a.tune || s.pins.every((p) => p < 0) })) a.act({ t: 'play' })
    }
  },
}

const floor: Scene = {
  name: '没干的地板',
  h: 0.9,
  draw(a, c, r, live) {
    const P = plate('floor')
    c.fillStyle = '#7d5f62'
    c.fillRect(r.x, r.y, r.w, r.h)
    pic(a, c, 'floor', r)
    const { s } = a
    const v = new Plate(r, P.basis as never)
    gridNames(c, v, P.grid)
    floorThings(a, c, v, P.grid, { duck: true })
    return (q) => {
      const t = new Side(a, c, q, '没干的地板')
      if (s.battery && !a.duck) return t.say('电池都捡回来了。地板上多了一串鸭子脚印。', true)
      t.say('油漆未干，人不能踩。两节电池掉在中间，家具也都搬不了。')
      if (!s.drawer) return t.say('有什么小东西能替你走过去？', true)
      t.say('鸭子一直往前走，撞到东西就右转。要一趟捡到两节。', true)
      if (live && t.button(a.duck ? '嘎、嘎、嘎……' : '给鸭子上发条', { off: !!a.duck || !a.hand.includes('duckkey') })) {
        a.sounds.quack()
        a.act({ t: 'duck' })
      }
    }
  },
}

const pack: Scene = {
  name: '箱子上的心愿',
  h: 1,
  draw(a, c, r, live) {
    const P = plate('pack')
    pic(a, c, 'pack', r)
    const { s, ui } = a
    const v = new Plate(r, P.basis as never)
    const wait = [0, 1, 2, 3, 4].filter((t) => !s.pack.includes(t))
    const size = (t: number) => v.up * 0.92 * FRIEND_SIZE[t]
    const place = (t: number): Point => {
      const i = s.pack.indexOf(t)
      return i >= 0 ? v.at(P.x[i], P.y - 0.1, P.z) : v.at(P.x[t] * 0.98, P.floor[0] - 0.2, 0.02)
    }
    const boxOf = (t: number): Rect => {
      const p = place(t)
      return { x: p.x - v.up * 0.28, y: p.y - v.up * 0.88, w: v.up * 0.56, h: v.up * 0.94 }
    }
    const slotAt = (p: Point): number => {
      const i = P.x.findIndex((x) => Math.abs(p.x - v.at(x, 0, 0).x) < v.up * 0.3)
      const top = v.at(0, P.y, P.z + 1.15).y
      return i >= 0 && p.y > top && p.y < v.at(0, P.y, P.z - 0.12).y ? i : -1
    }
    const toyAt = (p: Point) => [0, 1, 2, 3, 4].findIndex((t) => {
      const b = boxOf(t)
      return p.x > b.x && p.x < b.x + b.w && p.y > b.y && p.y < b.y + b.h
    })
    const can = live && !s.packed
    let held = -1
    if (can) {
      if (ui.from && ui.press && ui.dragged) held = toyAt(ui.from)
      if (ui.dropped) {
        const t = toyAt(ui.dropped.from)
        if (t >= 0 && a.act({ t: 'pack', toy: t, slot: slotAt(ui.dropped.at) })) a.sounds.thud()
        a.sel = -1
      }
      for (const p of ui.taps.filter((t) => t.x > r.x && t.x < r.x + r.w && t.y > r.y && t.y < r.y + r.h)) {
        const t = toyAt(p)
        const slot = slotAt(p)
        if (a.sel >= 0 && slot >= 0) {
          if (a.act({ t: 'pack', toy: a.sel, slot })) a.sounds.thud()
          a.sel = -1
        } else if (t >= 0) a.sel = a.sel === t ? -1 : t
        else if (a.sel >= 0) {
          a.act({ t: 'pack', toy: a.sel, slot: -1 })
          a.sel = -1
        }
        ui.taps = ui.taps.filter((x) => x !== p)
      }
      if (ui.input.hover && toyAt(ui.input.hover) >= 0) ui.hot = true
    }
    if (a.sel >= 0 && can) {
      const b = boxOf(a.sel)
      round(c, b, 14)
      c.fillStyle = 'rgba(240,180,76,0.55)'
      c.fill()
    }
    for (const t of [...[0, 1, 2, 3, 4].filter((x) => !wait.includes(x)), ...wait]) {
      if (t === held) continue
      const p = place(t)
      shadow(c, p, v.up * 0.2, v.up * 0.045)
      sprite(c, a.pics, friendPic(t, true), { x: p.x, y: p.y - (s.packed ? Math.abs(Math.sin(ui.time * 5 + t)) * v.up * 0.04 : 0) }, size(t))
    }
    if (held >= 0) sprite(c, a.pics, friendPic(held, true), { x: ui.press!.x, y: ui.press!.y + v.up * 0.4 }, size(held) * 1.08)
    return (q) => {
      const t = new Side(a, c, q, '装箱处')
      if (s.packed) t.say('每件玩具都满意了，黄锁开了。', true)
      else if (!a.compact && !a.small) t.say(a.sel >= 0 ? `${FRIENDS[a.sel]}住哪一格？` : '一格住一个。拖过去，或者点玩具再点格子。', true)
      t.slip(['箱子上贴着三条：', ...setupOf(s.seed).wishes[1].map((w) => `· ${wishText(w)}`)].join('\n'))
      if (!s.packed) t.say(s.pack.every((x) => x >= 0) ? '还有人不满意，换换看。' : '它们好像还有别的心愿，没贴在这里。', true)
    }
  },
}

const TURN = { '0': '', '1': '右转，', '-1': '左转，' } as const
const note: Scene = {
  name: '搬家单',
  h: 1,
  draw(a, c, r) {
    const { legs } = setupOf(a.s.seed).trip
    sheet(a, c, r, 'wood', 0.018, (w, h, u) => {
      text(c, '搬家单', w / 2, h * 0.11, { size: u * 8, weight: 800, align: 'center', color: '#b4504b' })
      legs.forEach((leg, i) => {
        const y = h * (0.225 + i * 0.102)
        text(c, `${i + 1}`, u * 11, y, { size: u * 5.4, weight: 800, align: 'center', color: '#b9782c' })
        text(c, `${i ? TURN[`${leg.turn}` as '0'] : '出门一直走，'}过 ${leg.go} 个路口`, u * 17, y, { size: u * 5.6, weight: 700, max: w - u * 24 })
      })
      text(c, '停下来的那个路口，就是新店。', u * 9, h * 0.745, { size: u * 4.6, weight: 600, max: w - u * 18 })
      para(c, '橱窗更大，每件玩具都有位置。一件也不许落下。', u * 9, h * 0.79, w - u * 18, { size: u * 4.6, color: '#a24640', line: u * 7 })
      text(c, '—— 店长', w - u * 9, h * 0.945, { size: u * 4.6, align: 'right', color: SOFT })
    })
    return (q) => {
      const t = new Side(a, c, q, '搬家单')
      t.say('原来新店早就给它们留了位置。快念给搭档听，老棕手里有地图。')
      t.say('走到一个路口算过一个。左右按走路的人来说。', true)
    }
  },
}

export const SCENES: Record<SceneId, Scene> = { till, shelf, cards, house, robot, door, rings: ringsScene, bear, train, cabinet, ticket, manual, music, floor, pack, note }
