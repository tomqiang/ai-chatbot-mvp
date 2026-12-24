import test from 'node:test'
import assert from 'node:assert/strict'
import { flipAt, flipDir, flipLevel } from '../features/maze/lib/borrow/flip'
import { lit, parseLevel, tryMove } from '../features/maze/lib/borrow/level'
import { levels } from '../features/maze/lib/borrow/levels'
import { goTo, newBorrow, stepBorrow } from '../features/maze/lib/borrow/rules'
import { Input } from '../features/maze/lib/shell/input'
import { Swipe } from '../features/maze/lib/shell/swipe'
import type { Dir, Pair, PlayerInput } from '../features/maze/lib/types'

const none: PlayerInput = { dirs: [], action: false }
const hall = () =>
  parseLevel('t', ['###########', '#A........#', '#.#.#####.#', '#.........#', '#B.......a#', '#........b#', '###########'])

// 按住 dirs 这么多秒，按 60 帧走
function hold(g: ReturnType<typeof newBorrow>, dirs: Dir[], sec: number) {
  for (let i = 0; i < Math.round(sec * 60); i++) stepBorrow(g, 1 / 60, [{ dirs, action: false }, none])
}

test('点一下走一格：按 60 到 200 毫秒都只走一格', () => {
  for (const ms of [20, 60, 120, 160, 200]) {
    const g = newBorrow(hall())
    hold(g, [1], ms / 1000)
    hold(g, [], 1)
    assert.equal(g.steps[0], 1, `按了 ${ms} 毫秒`)
  }
})

test('连点几下就走几格，不多也不少', () => {
  for (const [on, off] of [[0.05, 0.06], [0.08, 0.08], [0.1, 0.12], [0.12, 0.3]]) {
    for (const n of [2, 3, 5]) {
      const g = newBorrow(hall())
      for (let i = 0; i < n; i++) {
        hold(g, [1], on)
        hold(g, [], off)
      }
      hold(g, [], 1)
      assert.equal(g.steps[0], n, `每下 ${on}+${off} 秒，点 ${n} 下`)
    }
  }
})

test('按住一直走；早一点按拐弯，到路口就拐，拐不了不会乱跑', () => {
  const g = newBorrow(hall())
  const w = g.level.w
  hold(g, [1], 1.2)
  assert.ok(g.steps[0] >= 5 && g.steps[0] <= 7)
  // 离路口还差一格就换成往下
  const h = newBorrow(hall())
  hold(h, [1], 0.3)
  assert.equal(h.pos[0], h.level.start[0] + 2)
  hold(h, [2], 0.35)
  hold(h, [], 1)
  assert.equal(h.pos[0] % w, 3)
  assert.ok(((h.pos[0] / w) | 0) >= 2)
  // 站着不动时往墙上推：不动
  const k = newBorrow(hall())
  hold(k, [1], 0.1)
  hold(k, [], 0.5)
  hold(k, [2], 0.5)
  assert.equal(k.steps[0], 1)
})

test('点一格就走过去；路上按方向会停下来听你的；雾墙前会停', () => {
  const g = newBorrow(hall())
  const goal = 3 * g.level.w + 5
  assert.ok(goTo(g, 0, goal))
  hold(g, [], 3)
  assert.equal(g.pos[0], goal)
  assert.ok(goTo(g, 0, 3 * g.level.w + 1))
  hold(g, [], 0.1)
  hold(g, [1], 0.05)
  hold(g, [], 2)
  assert.notEqual(g.pos[0], 3 * g.level.w + 1)
  assert.equal(goTo(g, 0, 0), false)

  const l = parseLevel('t', ['##########', '#A.~.....#', '#ab#....B#', '##########'])
  const f = newBorrow(l)
  assert.ok(goTo(f, 0, l.start[0] + 4))
  hold(f, [], 2)
  assert.equal(f.pos[0], l.start[0] + 1)
  assert.equal(f.route[0].length, 0)
})

test('滑动只认上下左右：滑远了也能马上拐弯和掉头，手抖不会乱拐', () => {
  const run = (pts: [number, number][]) => {
    const s = new Swipe(100, 100)
    const out: Dir[] = []
    let [x, y] = [100, 100]
    for (const [a, b] of pts) {
      const n = Math.max(1, Math.round(Math.hypot(a - x, b - y) / 4))
      for (let i = 1; i <= n; i++) {
        const d = s.move(x + ((a - x) * i) / n, y + ((b - y) * i) / n)
        if (d !== null) out.push(d)
      }
      ;[x, y] = [a, b]
    }
    return out
  }
  assert.deepEqual(run([[106, 100]]), [])
  assert.deepEqual(run([[300, 100]]), [1])
  assert.deepEqual(run([[300, 100], [300, 120]]), [1, 2])
  assert.deepEqual(run([[300, 100], [278, 100]]), [1, 3])
  assert.deepEqual(run([[300, 130]]), [1]) // 歪着滑，还是往右
  assert.deepEqual(run([[160, 100], [160, 108], [220, 96], [280, 104]]), [1])
  assert.deepEqual(run([[100, 20], [70, 20], [70, 60]]), [0, 3, 2])
})

// 假的网页元素，真的手指事件
function fake() {
  const make = () => {
    const on: Record<string, ((e: unknown) => void)[]> = {}
    return {
      clientWidth: 390,
      addEventListener: (t: string, f: (e: unknown) => void) => (on[t] ??= []).push(f),
      removeEventListener() {},
      getBoundingClientRect: () => ({ left: 0, top: 0 }),
      setPointerCapture() {},
      fire: (t: string, e: object) => on[t]?.forEach((f) => f({ preventDefault() {}, pointerType: 'touch', pointerId: 1, ...e })),
    }
  }
  const el = make()
  const input = new Input(el as unknown as HTMLElement, make() as unknown as Window)
  input.swipe = input.playing = true
  return { el, input }
}

test('手指：轻点是点地图，快滑一下走一步，按住滑动一直走', () => {
  const { el, input } = fake()
  el.fire('pointerdown', { clientX: 50, clientY: 300 })
  el.fire('pointerup', { clientX: 50, clientY: 300 })
  let f = input.frame(0)
  assert.deepEqual(f.pokes, [{ x: 50, y: 300 }])
  assert.deepEqual(f.players[0].dirs, [])
  // 一帧之内滑完就抬手，也要算
  el.fire('pointerdown', { clientX: 50, clientY: 300 })
  el.fire('pointermove', { clientX: 90, clientY: 302 })
  el.fire('pointerup', { clientX: 90, clientY: 302 })
  f = input.frame(1)
  assert.deepEqual(f.players[0].dirs, [1])
  assert.deepEqual(f.pokes, [])
  assert.deepEqual(input.frame(2).players[0].dirs, [])
  el.fire('pointerdown', { clientX: 50, clientY: 300 })
  el.fire('pointermove', { clientX: 200, clientY: 300 })
  assert.deepEqual(input.frame(3).players[0].dirs, [1])
  assert.deepEqual(input.frame(4).players[0].dirs, [1])
  el.fire('pointermove', { clientX: 200, clientY: 320 })
  assert.deepEqual(input.frame(5).players[0].dirs, [2])
  el.fire('pointerup', { clientX: 200, clientY: 320 })
  assert.deepEqual(input.frame(6).players[0].dirs, [])
})

test('竖屏把地图翻过来画：灯光、能不能走都和原来一样', () => {
  for (const l of levels()) {
    const t = flipLevel(l)
    const f = (at: number) => flipAt(at, l.w, l.h)
    assert.equal(f(0), 0)
    const a = lit(l)
    const b = lit(t)
    for (let i = 0; i < l.cells.length; i++) {
      assert.equal(t.cells[f(i)], l.cells[i])
      for (let k = 0; k < l.cells.length; k++) if (a[i][k] !== b[f(i)][f(k)]) assert.fail(`${l.name}：${i} 照 ${k} 不一样`)
      if (l.cells[i] === '#') continue
      const pos: Pair<number> = [i, l.start[1]]
      for (let d = 0 as Dir; d < 4; d++) {
        const x = tryMove(l, pos, 0, d as Dir)
        const y = tryMove(t, [f(i), t.start[1]], 0, flipDir(d as Dir))
        assert.equal(typeof x === 'number' ? f(x) : x, y)
      }
    }
  }
})
