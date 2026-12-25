import test from 'node:test'
import assert from 'node:assert/strict'
import { COLS, mazeAnswers, ruleFor, setupOf } from '../features/toyshop/lib/setup'
import { faceNow, type Who } from '../features/toyshop/lib/rules'
import type { Msg, Wire } from '../features/toyshop/lib/session'
import { ToyshopApp } from '../features/toyshop/lib/shell/app'
import { ART } from '../features/toyshop/lib/shell/art'
import { Plate } from '../features/toyshop/lib/shell/pics'
import { SCENES, type SceneId } from '../features/toyshop/lib/shell/scenes'
import { silent } from '../features/toyshop/lib/shell/sounds'
import { noInput, setCanvasFactory, type ButtonStyle, type Ctx, type Input, type Point, type Rect } from '../features/toyshop/lib/shell/ui'

// 不开浏览器：画的动作都不算数，只有量字宽是真的。
function blank(): Ctx {
  let font = '16px'
  const made: Record<string | symbol, unknown> = {
    measureText: (s: string) => ({ width: [...s].length * Number(/(\d+(\.\d+)?)px/.exec(font)?.[1] ?? 16) }),
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
  }
  return new Proxy(made, {
    get: (t, k) => t[k] ?? (() => undefined),
    set: (_, k, v) => {
      if (k === 'font') font = String(v)
      return true
    },
  }) as unknown as Ctx
}
setCanvasFactory((width, height) => ({ width, height, getContext: blank }) as unknown as HTMLCanvasElement)

class Bench {
  readonly app = new ToyshopApp({ pics: { get: () => null }, sounds: { ...silent }, load: () => null, save() {} })
  readonly c = blank()
  readonly labels = new Map<string, Rect>()
  constructor(readonly w: number, readonly h: number) {
    const { ui } = this.app
    const begin = ui.begin.bind(ui)
    const button = ui.button.bind(ui)
    ui.begin = (...a) => {
      this.labels.clear()
      begin(...a)
    }
    ui.button = (r: Rect, label: string, o?: ButtonStyle) => {
      if (!o?.off) this.labels.set(label, r)
      return button(r, label, o)
    }
  }
  frame(input: Partial<Input> = {}) {
    this.app.frame(this.c, this.w, this.h, 1 / 30, { ...noInput(), ...input })
  }
  tap(p: Point) {
    this.frame({ events: [{ t: 'down', ...p }] })
    this.frame({ events: [{ t: 'up', ...p }] })
    this.frame()
  }
  drag(a: Point, b: Point) {
    this.frame({ events: [{ t: 'down', ...a }] })
    this.frame({ events: [{ t: 'move', x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }] })
    this.frame({ events: [{ t: 'move', ...b }] })
    this.frame({ events: [{ t: 'up', ...b }] })
    this.frame()
  }
  get art(): Rect {
    return this.app.split(this.w, this.h, SCENES[this.app.scene!].h).art
  }
  spot(p: readonly number[]) {
    const r = this.art
    this.tap({ x: r.x + p[0] * r.w, y: r.y + p[1] * r.w })
  }
}

const middle = (b: readonly number[]) => [b[0] + b[2] / 2, b[1] + b[3] / 2]
const SIZES: [string, number, number][] = [['手机竖', 390, 763], ['手机横', 844, 390], ['小手机', 360, 640], ['iPad', 1366, 967], ['iPad 竖', 1024, 1309], ['电脑', 1440, 820]]

function playThrough(sa: number, sb: number) {
  const A = new Bench(SIZES[sa][1], SIZES[sa][2])
  const B = new Bench(SIZES[sb][1], SIZES[sb][2])
  const box: [Msg[], Msg[]] = [[], []]
  const wire = (seat: 0 | 1): Wire => ({ seat, mateHere: true, send: (m) => void box[1 - seat].push(JSON.parse(JSON.stringify(m))) })
  A.app.connect({ wire: wire(0), who: 0 as Who, fresh: true })
  B.app.connect({ wire: wire(1), who: 1 as Who, fresh: true })
  const wait = (t = 0.2) => {
    for (let i = 0; i < t * 30; i++) {
      for (const m of box[0].splice(0)) A.app.receive(m)
      for (const m of box[1].splice(0)) B.app.receive(m)
      A.frame()
      B.frame()
    }
  }
  const find = (X: Bench, label: string) => {
    X.frame()
    const r = X.labels.get(label)
    assert.ok(r, `没有按钮「${label}」，只有 ${[...X.labels.keys()].join(' ')}`)
    assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= X.w && r.y + r.h <= X.h, `「${label}」跑到屏幕外面了`)
    return { x: r.x + r.w / 2, y: r.y + r.h / 2 }
  }
  const press = (X: Bench, label: string) => {
    X.tap(find(X, label))
    wait()
  }
  const go = (X: Bench, id: SceneId) => {
    if (X.app.scene) press(X, '✕')
    X.app.go(id)
    wait()
  }
  wait()
  press(A, '开始')
  press(B, '开始')
  const p = setupOf(A.app.s.seed)

  go(A, 'till')
  for (const d of String(p.till.price[p.till.who])) A.spot(middle(ART.register.keys[d as '0']))
  A.spot(middle(ART.register.keys['开']))
  assert.ok(A.app.s.till)
  go(B, 'cabinet')
  for (const c of p.rings) B.spot(middle(ART.cabinet.btn[String(c) as '0']))
  wait()
  assert.ok(A.app.s.drawer)
  go(A, 'train')
  press(A, '上发条')
  press(A, '摇把')
  press(A, '开车')
  wait(2.5)
  go(B, 'music')
  press(B, '装上摇把')
  p.tune.forEach((r, c) => B.spot(ART.music.holes[`${r},${c}` as '0,0']))
  press(B, '摇一摇')
  assert.ok(A.app.s.tune.ok)

  go(A, 'house')
  const g = ART.house.grid
  const good = mazeAnswers(p.maze)[0]
  const cell = (i: number) => new Plate(A.art, ART.house.basis as never).at(g.x + ((i % COLS) + 0.5) * g.c, g.y + (Math.floor(i / COLS) + 0.5) * g.c, g.z)
  for (let n = 0; n < 9 && good.some((x) => !A.app.s.furn.includes(x)); n++) {
    const to = cell(good.find((x) => !A.app.s.furn.includes(x))!)
    const from = cell(A.app.s.furn.find((f) => !good.includes(f))!)
    if (n % 2) {
      A.tap(from)
      A.tap(to)
    } else A.drag(from, to)
    wait()
  }
  go(B, 'floor')
  press(B, '给鸭子上发条')
  assert.ok(A.app.s.battery)
  assert.ok(!B.app.hand.includes('battery'), '鸭子还在走，电池先别出现')
  wait(14)
  assert.ok(B.app.hand.includes('battery'))
  go(B, 'train')
  if (A.app.s.train.at === 0) {
    press(B, '叫火车过来')
    wait(2.5)
  }
  press(B, '两节电池')
  press(B, '开车')
  wait(2.5)
  go(A, 'robot')
  press(A, '装电池')
  for (let i = 0; i < 3; i++) {
    const m = p.manual[ruleFor(p.manual, faceNow(A.app.s))].move
    if (i) press(A, ['拍拍头', '握左边的手', '握右边的手', '按按肚子'][m])
    else A.spot(middle(ART.robot.hit[(['head', 'left', 'right', 'belly'] as const)[m]]))
  }
  assert.ok(A.app.s.bot.ok)

  go(B, 'pack')
  const v = () => new Plate(B.art, ART.pack.basis as never)
  for (let t = 0; t < 5; t++) {
    const from = v().at(ART.pack.x[t] * 0.98, ART.pack.floor[0] - 0.2, 0.3)
    const to = v().at(ART.pack.x[p.home[t]], ART.pack.y, ART.pack.z + 0.4)
    if (t % 2) B.drag(from, to)
    else {
      B.tap(from)
      B.tap(to)
    }
    wait()
  }
  assert.ok(A.app.s.packed)
  go(B, 'note')
  go(A, 'bear')
  const r = A.art
  const m = r.w * 0.11
  A.tap({ x: r.x + m + ((p.trip.goal % 5) * (r.w - 2 * m)) / 4, y: r.y + r.h * 0.09 + (Math.floor(p.trip.goal / 5) * r.h * 0.8) / 4 })
  press(A, '就是这里')
  assert.ok(A.app.s.found)
  go(A, 'door')
  go(B, 'door')
  A.frame({ events: [{ t: 'down', ...find(A, '按住推门') }] })
  wait(0.5)
  assert.ok(!A.app.s.out, '一个人推不开')
  B.frame({ events: [{ t: 'down', ...find(B, '按住推门') }] })
  wait(3)
  assert.equal(A.app.screen, 'end')
  assert.equal(B.app.screen, 'end')
  find(A, '换边再玩一局')
}

test('两台设备只靠点屏幕，从开始一直玩到结尾；手机、iPad、电脑都行', () => {
  playThrough(0, 3)
  playThrough(3, 0)
  playThrough(1, 5)
  playThrough(2, 1)
  playThrough(4, 2)
})

test('一台设备也能玩：来回换房间，按一下就推开', () => {
  const X = new Bench(390, 763)
  X.app.solo()
  X.frame()
  X.tap({ x: X.labels.get('开始')!.x + 20, y: X.labels.get('开始')!.y + 20 })
  X.frame()
  assert.equal(X.app.who, 0)
  const b = X.labels.get('去修理间')!
  X.tap({ x: b.x + 10, y: b.y + 10 })
  assert.equal(X.app.who, 1)
  X.frame()
  assert.ok(X.labels.has('去店面'))
})
