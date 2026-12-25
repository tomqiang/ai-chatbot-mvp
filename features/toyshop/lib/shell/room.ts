// 两间房：底图是渲染好的，会动、会变的东西按同一个角度画上去。

import { faceNow, locksOpen, type Who } from '../rules'
import { RING_HEX, COLS, setupOf, type Toy } from '../setup'
import type { Pic } from './art'
import { TRAIN_TIME, type ToyshopApp } from './app'
import { Plate, plate, shadow, sprite, zone } from './pics'
import type { SceneId } from './scenes'
import { CREAM, INK, ease, round, text, textWidth, type Ctx, type Point, type Rect } from './ui'

const TOY_SIZE: Record<Toy, number> = { duck: 0.95, mduck: 0.95, bear: 0.56, rocket: 0.68, robot: 0.6, ball: 1.05, rings: 0.85, blocks: 0.95 }
export const toyScale = (t: Toy) => TOY_SIZE[t]

interface Spot {
  id: SceneId
  name: string
  r: Rect
  dot?: Point // 小亮点放哪，不给就在正中
  todo: boolean
}

const grow = (r: Rect, min: number): Rect => {
  const dx = Math.max(0, min - r.w) / 2
  const dy = Math.max(0, min - r.h) / 2
  return { x: r.x - dx, y: r.y - dy, w: r.w + dx * 2, h: r.h + dy * 2 }
}

// 画完返回一个函数：轮到房间收点按的时候再叫它。
// chips：屏幕窄的时候，房间下面再列一排名字，手指不用去点小东西。
export function drawRoom(a: ToyshopApp, c: Ctx, r: Rect, chips: Rect | null): () => void {
  const im = a.pics.get(a.who ? 'work' : 'shop')
  if (im) c.drawImage(im, r.x, r.y, r.w, r.h)
  const spots = a.who ? work(a, c, r) : shop(a, c, r)
  const { ui } = a
  // 能点的地方有个小亮点，不用满屋子乱找
  for (const s of spots) {
    const p = s.dot ?? { x: s.r.x + s.r.w / 2, y: s.r.y + s.r.h / 2 }
    const k = 0.5 + 0.5 * Math.sin(ui.time * 2.6 + p.x)
    const q = a.small ? 4 : 5.5
    c.save()
    c.globalAlpha = s.todo ? 0.95 : 0.4
    if (s.todo) {
      c.fillStyle = `rgba(255,240,190,${0.18 + 0.2 * k})`
      c.beginPath()
      c.arc(p.x, p.y, q * (2 + k), 0, Math.PI * 2)
      c.fill()
    }
    c.fillStyle = '#fff6dd'
    c.strokeStyle = 'rgba(80,40,30,0.55)'
    c.lineWidth = 1.5
    c.beginPath()
    c.arc(p.x, p.y, q, 0, Math.PI * 2)
    c.fill()
    c.stroke()
    c.restore()
  }
  const cells: { r: Rect; s: Spot }[] = []
  if (chips) {
    const cols = 3
    const n = Math.ceil(spots.length / cols)
    const w = (chips.w - 8 * (cols - 1)) / cols
    const h = Math.min(46, (chips.h - 8 * (n - 1)) / n)
    spots.forEach((s, i) => cells.push({ s, r: { x: chips.x + (i % cols) * (w + 8), y: chips.y + Math.floor(i / cols) * (h + 8), w, h } }))
    for (const { r: q, s } of cells) {
      round(c, q, 14)
      c.fillStyle = s.todo ? 'rgba(255,240,205,0.94)' : 'rgba(255,240,205,0.2)'
      c.fill()
      text(c, s.name, q.x + q.w / 2, q.y + q.h / 2 + 1, { size: 15, weight: 700, align: 'center', color: s.todo ? INK : 'rgba(251,241,222,0.85)', max: q.w - 12 })
    }
  }
  return () => {
    for (const { r: q, s } of cells)
      if (ui.tap(q)) {
        a.sounds.tap()
        a.go(s.id)
        return
      }
    for (const s of [...spots].reverse()) {
      const box = grow(s.r, 44)
      if (ui.hovering(box)) {
        const w = textWidth(c, s.name, 14, 700) + 22
        const x = Math.max(6, Math.min(ui.w - w - 6, s.r.x + s.r.w / 2 - w / 2))
        round(c, { x, y: s.r.y - 32, w, h: 28 }, 14)
        c.fillStyle = 'rgba(52,28,34,0.86)'
        c.fill()
        text(c, s.name, x + w / 2, s.r.y - 17, { size: 14, weight: 700, align: 'center', color: CREAM })
        ui.input.hover = null
        ui.hot = true
      }
      if (ui.tap(box)) {
        a.sounds.tap()
        a.go(s.id)
        return
      }
    }
  }
}

function train(a: ToyshopApp, c: Ctx, v: Plate, who: Who, stop: readonly number[], exit: readonly number[]) {
  const { train: t } = a.s
  const k = ease((a.ui.time - a.train.t) / TRAIN_TIME)
  const here = t.at === who
  if (!here && k >= 1) return
  const from = here ? exit : stop
  const to = here ? stop : exit
  const x = from[0] + (to[0] - from[0]) * k
  const gone = Math.abs(x - exit[0])
  const alpha = Math.min(1, gone / 0.75)
  const p = v.at(x, stop[1], 0.07)
  if (alpha <= 0.02) return
  shadow(c, { x: p.x, y: p.y }, v.up * 0.6, v.up * 0.24, 0.16 * alpha)
  sprite(c, a.pics, 's_train', { x: p.x, y: p.y + (k < 1 ? Math.sin(a.ui.time * 40) * 0.8 : 0) }, v.up, { alpha })
  if (t.item && k < 1) sprite(c, a.pics, `s_i_${t.item}`, v.at(x - 0.1, stop[1], 0.24), v.up * 0.42, { alpha })
}

function shop(a: ToyshopApp, c: Ctx, r: Rect): Spot[] {
  const P = plate('shop')
  const v = new Plate(r, P.basis as never)
  const { s, ui } = a
  const setup = setupOf(s.seed)
  const beat = a.tune && ui.time - a.tune.t < 3 ? Math.floor((ui.time - a.tune.t) / 0.42) : -1
  for (let row = 0; row < 3; row++)
    for (let i = 0; i < 6; i++) {
      const toy = setup.shelf[row][i]
      if (!toy) continue
      const hop = (a.tune && beat === i && a.tune.pins[i] === row) || (s.tune.ok && toy === 'duck') ? Math.abs(Math.sin(ui.time * 7 + i)) * 0.05 : 0
      const at = v.at(P.shelf.x[i], P.shelf.y - 0.03, P.shelf.z[2 - row])
      shadow(c, at, v.up * 0.15, v.up * 0.07, 0.3)
      sprite(c, a.pics, `s_i3_${toy}` as Pic, { x: at.x, y: at.y - hop * v.up }, v.up * toyScale(toy))
    }
  // 机器人
  const bot = v.at(1.72, 1.15, 0.04)
  shadow(c, bot, v.up * 0.24, v.up * 0.12)
  const happy = s.bot.ok ? Math.abs(Math.sin(ui.time * 5)) * 0.08 : 0
  sprite(c, a.pics, 's_bot0', { x: bot.x, y: bot.y - happy * v.up }, v.up * 1.0)
  if (s.bot.on) {
    const f = faceNow(s)
    c.save()
    c.fillStyle = ['#ff5a4d', '#ffd24a', '#59a8ff'][f.lamp]
    c.shadowColor = c.fillStyle
    c.shadowBlur = 10
    c.beginPath()
    c.arc(bot.x, bot.y - (0.82 + happy) * v.up, v.up * 0.035, 0, Math.PI * 2)
    c.fill()
    c.restore()
  }
  // 套圈
  const ring = v.at(1.95, -0.3, 0.04)
  rings(a, c, ring, v.up * 1.35, 's_iring', 's_ipost')
  // 老棕：最后坐到门口去
  const last = locksOpen(s)
  const bear = last ? v.at(-1.85, -1.35, 0.04) : v.at(-0.95, -1.95, 0.04)
  shadow(c, bear, v.up * 0.34, v.up * 0.17)
  sprite(c, a.pics, 's_big', bear, v.up * 1.05, { squash: 1 + Math.sin(ui.time * 1.8) * 0.012 })
  train(a, c, v, 0, P.stop, P.exit)
  // 门上的锁
  ;[['red', s.tune.ok], ['blue', s.bot.ok], ['yellow', s.packed]].forEach(([k, ok], i) => {
    const [x, y, z] = P.locks[i]
    if (!ok) sprite(c, a.pics, `s_ilock_${k}` as Pic, v.at(x, y, z + 0.02), v.up * 1.15)
  })
  const box = (p: Point, w: number, h: number): Rect => ({ x: p.x - (w * v.up) / 2, y: p.y - h * v.up, w: w * v.up, h: h * v.up })
  const z = P.spots
  return [
    { id: 'shelf', name: '货架', r: zone(r, z.shelf), dot: v.at(P.shelf.x[4], 2.1, 2.36), todo: !s.tune.ok },
    { id: 'cards', name: '软木板', r: zone(r, z.cards), todo: !s.packed },
    { id: 'door', name: '店门', r: zone(r, z.door), dot: v.at(-2.42, -1.35, 1.35), todo: s.found },
    { id: 'till', name: '收银机', r: zone(r, z.register), dot: v.at(-1.35, 0.0, 1.32), todo: !s.till },
    { id: 'house', name: '娃娃屋', r: zone(r, z.house), dot: v.at(0.25, -1.0, 0.72), todo: s.drawer && !s.battery },
    { id: 'rings', name: '套圈', r: box(ring, 0.7, 0.85), todo: !s.drawer },
    { id: 'robot', name: '机器人', r: box(bot, 0.6, 0.95), dot: { x: bot.x, y: bot.y - v.up * 0.3 }, todo: (s.bot.on && !s.bot.ok) || a.hand.includes('battery') },
    { id: 'bear', name: '老棕', r: box(bear, 0.7, 1.0), dot: { x: bear.x, y: bear.y - v.up * 0.32 }, todo: last && !s.found },
    { id: 'train', name: '小火车', r: zone(r, z.train), dot: v.at(1.0, -1.9, 0.3), todo: a.hand.some((i) => i !== 'battery') },
  ]
}

export function rings(a: ToyshopApp, c: Ctx, at: Point, up: number, ring: 's_iring' | 's_ring', post: 's_ipost' | 's_post') {
  shadow(c, at, up * 0.26, up * (ring === 's_ring' ? 0.05 : 0.13))
  sprite(c, a.pics, post, at, up)
  const order = setupOf(a.s.seed).rings
  for (let q = 0; q < 5; q++) sprite(c, a.pics, `${ring}${q}` as Pic, at, up, { tint: RING_HEX[order[4 - q]] })
}

const TOYS5 = ['bear', 'duck', 'bunny', 'elephant', 'rocket'] as const
export const friendPic = (i: number, front: boolean) => `${front ? 's_f_' : 's_i3_'}${TOYS5[i]}` as Pic
export const FRIEND_SIZE = [0.9, 1.45, 0.8, 0.9, 1.1]

// 格子边上的 A 到 D、1 到 5，两边对着说全靠它。
export function gridNames(c: Ctx, v: Plate, g: { x: number; y: number; c: number; z: number }) {
  const put = (s: string, x: number, y: number) => {
    const p = v.at(x, y, g.z)
    const k = v.up * 0.125
    c.beginPath()
    c.arc(p.x, p.y, k, 0, Math.PI * 2)
    c.fillStyle = '#fff4d8'
    c.fill()
    text(c, s, p.x, p.y + 0.5, { size: k * 1.4, weight: 800, align: 'center' })
  }
  for (let i = 0; i < COLS; i++) put(String(i + 1), g.x + (i + 0.5) * g.c, g.y - 0.17)
  for (let j = 0; j < 4; j++) put('ABCD'[j], g.x - 0.17, g.y + (j + 0.5) * g.c)
}

// 地板上的家具、电池和鸭子。修理间的大图和走近看都用它，娃娃屋只画家具。
export function floorThings(a: ToyshopApp, c: Ctx, v: Plate, g: { x: number; y: number; c: number; z: number }, o: { duck: boolean; held?: number; at?: Point | null }) {
  const { s } = a
  const m = setupOf(s.seed).maze
  const at = (i: number) => v.at(g.x + ((i % COLS) + 0.5) * g.c, g.y + (Math.floor(i / COLS) + 0.5) * g.c, g.z)
  const walk = o.duck ? a.duckAt() : null
  const furn = walk ? s.duck.furn : s.furn
  const list: { key: number; draw: () => void }[] = []
  const depth = (x: number, y: number) => -y * 10 + x
  furn.forEach((cell, i) => {
    if (o.held === i && o.at) return
    list.push({
      key: depth(cell % COLS, Math.floor(cell / COLS)),
      draw: () => {
        const p = at(cell)
        shadow(c, p, v.up * 0.3, v.up * 0.16)
        sprite(c, a.pics, `s_furn${i}` as Pic, p, v.up)
      },
    })
  })
  if (o.duck) {
    if (!s.battery || walk)
      m.goals.forEach((cell, i) => {
        if (walk && a.duck!.walk.got.slice(0, walk.got).some((g2) => a.duck!.walk.path[g2].cell === cell)) return
        list.push({
          key: depth(cell % COLS, Math.floor(cell / COLS)) - 0.1,
          draw: () => {
            const p = at(cell)
            shadow(c, p, v.up * 0.16, v.up * 0.08)
            sprite(c, a.pics, 's_bat3', { x: p.x, y: p.y - Math.abs(Math.sin(a.ui.time * 2.4 + i)) * v.up * 0.03 }, v.up * 0.62)
          },
        })
      })
    // 出发的格子上画个箭头
    const A = at(m.start)
    const nx = m.dir === 0 ? 1 : 0
    const B = v.at(g.x + ((m.start % COLS) + 0.5 + nx * 0.92) * g.c, g.y + (Math.floor(m.start / COLS) + 0.5 + (1 - nx) * 0.92) * g.c, g.z)
    c.save()
    c.strokeStyle = c.fillStyle = '#c4514c'
    c.lineWidth = Math.max(2, v.up * 0.045)
    c.beginPath()
    c.moveTo(A.x, A.y)
    c.lineTo(B.x, B.y)
    c.stroke()
    const t = Math.atan2(B.y - A.y, B.x - A.x)
    const k = v.up * 0.15
    c.beginPath()
    c.moveTo(B.x + Math.cos(t) * k * 0.9, B.y + Math.sin(t) * k * 0.9)
    c.lineTo(B.x + Math.cos(t + 2.2) * k, B.y + Math.sin(t + 2.2) * k)
    c.lineTo(B.x + Math.cos(t - 2.2) * k, B.y + Math.sin(t - 2.2) * k)
    c.fill()
    c.restore()
    if (s.drawer && (!s.battery || walk)) {
      const cx = walk ? (walk.cell % COLS) + ((walk.next % COLS) - (walk.cell % COLS)) * walk.k : m.start % COLS
      const cy = walk ? Math.floor(walk.cell / COLS) + (Math.floor(walk.next / COLS) - Math.floor(walk.cell / COLS)) * walk.k : Math.floor(m.start / COLS)
      const dir = walk ? walk.dir : m.dir
      list.push({
        key: depth(cx, cy) + 0.1,
        draw: () => {
          const p = v.at(g.x + (cx + 0.5) * g.c, g.y + (cy + 0.5) * g.c, g.z)
          shadow(c, p, v.up * 0.22, v.up * 0.11)
          sprite(c, a.pics, `s_wduck${dir}` as Pic, p, v.up * 0.95, { turn: walk ? Math.sin(a.ui.time * 16) * 0.07 : 0 })
        },
      })
    }
  }
  list.sort((p, q) => p.key - q.key).forEach((x) => x.draw())
}

function work(a: ToyshopApp, c: Ctx, r: Rect): Spot[] {
  const P = plate('work')
  const v = new Plate(r, P.basis as never)
  const { s } = a
  if (locksOpen(s)) {
    const p = v.at(-0.35, 2.52, 1.12)
    c.save()
    c.translate(p.x, p.y)
    c.rotate(0.32 + Math.sin(a.ui.time * 2) * 0.03)
    c.shadowColor = 'rgba(255,236,170,0.9)'
    c.shadowBlur = 14
    c.fillStyle = '#fff3d6'
    const k = v.up * 0.2
    c.fillRect(-k, -k * 0.75, k * 2, k * 1.5)
    c.shadowColor = 'transparent'
    c.fillStyle = 'rgba(120,70,50,0.6)'
    for (let i = 0; i < 3; i++) c.fillRect(-k * 0.7, -k * 0.4 + i * k * 0.36, k * (i === 2 ? 0.8 : 1.4), Math.max(1, k * 0.1))
    c.restore()
  }
  floorThings(a, c, v, P.grid, { duck: true })
  // 装箱：住进去的在格子里
  const slotAt = (i: number) => v.at(P.pack.x, P.pack.y - P.pack.w / 2 + ((i + 0.5) * P.pack.w) / 5, P.pack.z + 0.02)
  for (let i = 4; i >= 0; i--) {
    const toy = s.pack[i]
    if (toy >= 0) sprite(c, a.pics, friendPic(toy, false), slotAt(i), v.up * 0.36 * FRIEND_SIZE[toy])
  }
  // 还没装箱的在工作台上排队
  for (let t = 0; t < 5; t++) {
    if (s.pack.includes(t)) continue
    const p = v.at(0.92 + t * 0.21, 1.86, 0.89)
    shadow(c, p, v.up * 0.09, v.up * 0.045)
    sprite(c, a.pics, friendPic(t, false), p, v.up * 0.34 * FRIEND_SIZE[t])
  }
  train(a, c, v, 1, P.stop, P.exit)
  const z = P.spots
  const out: Spot[] = [
    { id: 'cabinet', name: '工具柜', r: zone(r, z.cabinet), todo: !s.drawer },
    { id: 'ticket', name: '修理单', r: zone(r, z.ticket), todo: !s.till },
    { id: 'manual', name: '机器人说明书', r: zone(r, z.manual), todo: s.bot.on && !s.bot.ok },
    { id: 'music', name: '八音盒', r: zone(r, z.music), todo: !s.tune.ok },
    { id: 'floor', name: '没干的地板', r: zone(r, z.floor), dot: v.at(P.grid.x + 2.5 * P.grid.c, P.grid.y - 0.4, 0.05), todo: s.drawer && !s.battery },
    { id: 'pack', name: '装箱处', r: zone(r, z.pack), todo: !s.packed },
    { id: 'train', name: '小火车', r: zone(r, z.train), dot: v.at(-0.8, -1.9, 0.3), todo: s.train.on && a.hand.includes('battery') },
  ]
  if (locksOpen(s)) out.push({ id: 'note', name: '搬家单', r: { x: v.at(-0.35, 2.52, 1.12).x - 24, y: v.at(-0.35, 2.52, 1.12).y - 20, w: 48, h: 40 }, dot: v.at(-0.1, 2.5, 1.0), todo: !s.found })
  if (s.found) out.push({ id: 'door', name: '一起推门', r: zone(r, z.train), dot: v.at(-2.55, -1.9, 0.75), todo: true })
  return out
}

