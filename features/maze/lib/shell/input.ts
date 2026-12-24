// 两个人的输入：一个键盘两边、最多两只手柄、触屏左右两个摇杆。

import type { Dir, Pair, PlayerInput } from '../types'
import { Swipe } from './swipe'

export interface Stick {
  ox: number
  oy: number
  x: number
  y: number
}

export interface InputFrame {
  players: Pair<PlayerInput>
  menu: { dir: Dir | null; ok: boolean; back: boolean; restart: boolean; hint: boolean }
  fingers: { x: number; y: number }[] // 现在按在屏幕上的每一个点
  shift: boolean // 按着 Shift 或手柄右边的扳机：跑
  digit: number // 刚按下的数字键，0 是没有
  taps: { x: number; y: number }[]
  pokes: { x: number; y: number }[] // 在地图上轻点了一下，没有滑动
  sticks: Pair<Stick | null>
  touch: boolean // 最近一次是用手指
  usingKeys: boolean // 最近一次是用键盘或手柄（画焦点框）
  pads: number
}

export function emptyFrame(): InputFrame {
  return {
    players: [
      { dirs: [], action: false },
      { dirs: [], action: false },
    ],
    menu: { dir: null, ok: false, back: false, restart: false, hint: false },
    shift: false,
    digit: 0,
    fingers: [],
    taps: [],
    pokes: [],
    sticks: [null, null],
    touch: false,
    usingKeys: false,
    pads: 0,
  }
}

const MOVE: Record<string, [0 | 1, Dir]> = {
  KeyW: [0, 0],
  KeyD: [0, 1],
  KeyS: [0, 2],
  KeyA: [0, 3],
  ArrowUp: [1, 0],
  ArrowRight: [1, 1],
  ArrowDown: [1, 2],
  ArrowLeft: [1, 3],
}
const ACTION: Record<string, 0 | 1> = { KeyE: 0, KeyQ: 0, Space: 0, Enter: 1, NumpadEnter: 1, Slash: 1, Numpad0: 1 }

// 摇杆推向哪边。斜着推时两个方向都给，先走更明显的那个。
export function stickDirs(dx: number, dy: number, dead: number): Dir[] {
  const ax = Math.abs(dx)
  const ay = Math.abs(dy)
  if (Math.max(ax, ay) < dead) return []
  const h: Dir = dx > 0 ? 1 : 3
  const v: Dir = dy > 0 ? 2 : 0
  const out: Dir[] = ax >= ay ? [h] : [v]
  if (Math.min(ax, ay) > Math.max(ax, ay) * 0.45) out.push(ax >= ay ? v : h)
  return out
}

interface PadMemory {
  buttons: boolean[]
  dir: Dir | null
  since: number
}

export class Input {
  swapPads = false
  swipe = false // 滑动走路：看手指刚刚往哪边动，不看离起点多远
  playing = false // 在一局里：方向键归玩家，不移动按钮焦点
  overButton: (x: number, y: number) => boolean = () => false
  private held: Pair<{ code: string; dir: Dir }[]> = [[], []]
  private quick: Pair<{ dir: Dir; at: number }[]> = [[], []] // 两帧之间按下又松开的，也要走一格
  private next = emptyFrame()
  private touches = new Map<number, { who: 0 | 1 | -1; x: number; y: number; ox: number; oy: number; moved: boolean; swipe: Swipe | null }>()
  private shift = false
  private pads = new Map<number, PadMemory>()
  private off: (() => void)[] = []

  constructor(el: HTMLElement, win: Window = window) {
    const on = (target: EventTarget, type: string, fn: (e: never) => void, opt?: AddEventListenerOptions) => {
      target.addEventListener(type, fn as unknown as EventListener, opt)
      this.off.push(() => target.removeEventListener(type, fn as unknown as EventListener, opt))
    }
    on(win, 'keydown', (e: KeyboardEvent) => this.key(e))
    on(win, 'keyup', (e: KeyboardEvent) => {
      this.shift = e.shiftKey
      this.keyUp(e.code)
    })
    on(win, 'blur', () => this.clear())
    const at = (e: PointerEvent) => {
      const r = el.getBoundingClientRect()
      return { x: e.clientX - r.left, y: e.clientY - r.top }
    }
    on(el, 'pointerdown', (e: PointerEvent) => {
      const p = at(e)
      const finger = e.pointerType !== 'mouse'
      this.next.touch = finger
      this.next.usingKeys = false
      const who = finger && this.playing && !this.overButton(p.x, p.y) ? (p.x < el.clientWidth / 2 ? 0 : 1) : -1
      const busy = who >= 0 && [...this.touches.values()].some((t) => t.who === who)
      this.touches.set(e.pointerId, { who: busy ? -1 : (who as 0 | 1 | -1), ...p, ox: p.x, oy: p.y, moved: busy, swipe: this.swipe && who >= 0 && !busy ? new Swipe(p.x, p.y) : null })
      try {
        el.setPointerCapture(e.pointerId)
      } catch {
        // 老浏览器没有也没关系
      }
      e.preventDefault()
    }, { passive: false })
    on(el, 'pointermove', (e: PointerEvent) => {
      const t = this.touches.get(e.pointerId)
      if (!t) return
      const p = at(e)
      t.x = p.x
      t.y = p.y
      if (Math.hypot(t.x - t.ox, t.y - t.oy) > 18) t.moved = true
      const turned = t.swipe?.move(p.x, p.y) ?? null
      if (turned !== null) this.quick[t.who as 0 | 1].push({ dir: turned, at: 0 })
      if (t.who >= 0) {
        // 手指拖远了，摇杆的中心跟着走，往回推马上有反应。
        const d = Math.hypot(t.x - t.ox, t.y - t.oy)
        if (d > 52) {
          t.ox = t.x - ((t.x - t.ox) / d) * 52
          t.oy = t.y - ((t.y - t.oy) / d) * 52
        }
      }
    })
    const end = (e: PointerEvent, tap: boolean) => {
      const t = this.touches.get(e.pointerId)
      this.touches.delete(e.pointerId)
      if (!t || !tap) return
      if (t.who < 0 && !t.moved) this.next.taps.push({ x: t.x, y: t.y })
      const poke = t.swipe ? t.swipe.dir === null : this.swipe && this.playing && t.who < 0 && !t.moved && !this.overButton(t.x, t.y)
      if (poke) this.next.pokes.push({ x: t.x, y: t.y })
    }
    on(el, 'pointerup', (e: PointerEvent) => end(e, true))
    on(el, 'pointercancel', (e: PointerEvent) => end(e, false))
    on(el, 'contextmenu', (e: Event) => e.preventDefault())
  }

  private key(e: KeyboardEvent) {
    this.shift = e.shiftKey
    if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return
    // 焦点在顶栏的链接上时，回车归链接。
    if ((e.target as HTMLElement | null)?.closest?.('a,button,input,select,textarea')) return
    const move = MOVE[e.code]
    const act = ACTION[e.code]
    const digit = /^(?:Digit|Numpad)([1-9])$/.exec(e.code)
    if (digit) this.next.digit = Number(digit[1])
    const known = move || digit || act !== undefined || ['Escape', 'KeyP', 'KeyR', 'KeyH', 'Backspace'].includes(e.code)
    if (!known) return
    e.preventDefault()
    if (e.repeat && this.playing) return
    this.next.usingKeys = true
    this.next.touch = false
    if (move) {
      const [who, dir] = move
      if (!this.held[who].some((k) => k.code === e.code)) this.held[who].unshift({ code: e.code, dir })
      this.quick[who].push({ dir, at: 0 })
      if (!this.playing) this.next.menu.dir = dir
    }
    if (act !== undefined) {
      this.next.players[act].action = true
      if (!this.playing) this.next.menu.ok = true
    }
    if (e.code === 'Escape' || e.code === 'KeyP' || e.code === 'Backspace') this.next.menu.back = true
    if (e.code === 'KeyR') this.next.menu.restart = true
    if (e.code === 'KeyH') this.next.menu.hint = true
  }

  private keyUp(code: string) {
    for (const h of this.held) {
      const i = h.findIndex((k) => k.code === code)
      if (i >= 0) h.splice(i, 1)
    }
  }

  clear() {
    this.held = [[], []]
    this.quick = [[], []]
    this.shift = false
    this.touches.clear()
  }

  // 每帧开头取一次。
  frame(now: number, pads: (Gamepad | null)[] = []): InputFrame {
    const f = this.next
    f.shift = this.shift
    this.next = { ...emptyFrame(), touch: f.touch, usingKeys: f.usingKeys }
    for (let who = 0; who < 2; who++) {
      const dirs = f.players[who].dirs
      for (const k of this.held[who]) dirs.push(k.dir)
      if (!this.swipe) for (const q of this.quick[who]) if (!dirs.includes(q.dir)) dirs.push(q.dir)
      if (this.swipe) {
        // 两帧之间按下又松开、滑了又抬起的，也算一下。
        const held = [...this.touches.values()].find((t) => t.who === who)?.swipe?.dir ?? null
        for (const q of this.quick[who]) if (!dirs.includes(q.dir) && q.dir !== held) dirs.push(q.dir)
        if (held !== null && !dirs.includes(held)) dirs.unshift(held)
      }
      this.quick[who] = []
      if (dirs.length > 2) dirs.length = 2
    }
    for (const t of this.touches.values()) {
      f.fingers.push({ x: t.x, y: t.y })
      const who = t.who
      if (who === -1) continue
      f.sticks[who] = { ox: t.ox, oy: t.oy, x: t.x, y: t.y }
      if (!t.swipe) f.players[who].dirs.push(...stickDirs(t.x - t.ox, t.y - t.oy, 14))
    }
    const live = pads.filter((p): p is Gamepad => !!p && p.connected)
    f.pads = live.length
    live.slice(0, 2).forEach((pad, i) => {
      // 只有一只手柄时给玩家 2（玩家 1 用键盘左边）；两只就一人一只。可以对调。
      let who = (live.length === 1 ? 1 : i) as 0 | 1
      if (this.swapPads) who = (1 - who) as 0 | 1
      const mem = this.pads.get(pad.index) ?? { buttons: [], dir: null, since: 0 }
      const down = (b: number) => !!pad.buttons[b]?.pressed
      const edge = (b: number) => down(b) && !mem.buttons[b]
      const dirs: Dir[] = []
      ;([[12, 0], [15, 1], [13, 2], [14, 3]] as [number, Dir][]).forEach(([b, d]) => down(b) && dirs.push(d))
      if (!dirs.length) dirs.push(...stickDirs(pad.axes[0] ?? 0, pad.axes[1] ?? 0, 0.42))
      f.players[who].dirs.push(...dirs)
      const any = dirs.length > 0 || pad.buttons.some((b) => b.pressed)
      if (any) {
        f.usingKeys = this.next.usingKeys = true
        f.touch = this.next.touch = false
      }
      if (edge(0) || edge(2)) f.players[who].action = true
      if (down(5) || down(7)) f.shift = true
      if (!this.playing) {
        if (edge(0)) f.menu.ok = true
        const d = dirs[0] ?? null
        if (d !== null && (d !== mem.dir || now - mem.since > 260)) {
          f.menu.dir = d
          mem.since = now
        }
        mem.dir = d
      } else mem.dir = dirs[0] ?? null
      if (edge(9) || (edge(1) && !this.playing)) f.menu.back = true
      if (edge(3)) f.menu.hint = true
      mem.buttons = pad.buttons.map((b) => b.pressed)
      this.pads.set(pad.index, mem)
    })
    return f
  }

  dispose() {
    this.off.forEach((f) => f())
  }
}
