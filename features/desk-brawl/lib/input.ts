// 键盘、触屏按钮和手柄，合成每一帧的按键。
//
// 一个人玩（和电脑、两台设备）：WASD 和方向键都行。
// 同一台电脑两个人：左边 WASD + F，右边方向键 + 回车或 /。

import { DOWN, JUMP, LEFT, PUSH, RIGHT } from './game'

const ONE: Record<string, number> = { KeyA: LEFT, KeyD: RIGHT, KeyW: JUMP, KeyS: DOWN, KeyF: PUSH, KeyG: PUSH }
const TWO: Record<string, number> = { ArrowLeft: LEFT, ArrowRight: RIGHT, ArrowUp: JUMP, ArrowDown: DOWN, Enter: PUSH, NumpadEnter: PUSH, Slash: PUSH, Period: PUSH, ShiftRight: PUSH }
const BOTH: Record<string, number> = { ...ONE, ...TWO, Space: JUMP, KeyJ: PUSH, KeyK: JUMP }

export class Input {
  apart = false // 两个人各用半边键盘
  active = false // 正在打，才拦下方向键和空格
  private down = new Set<string>()
  private tapped = new Set<string>() // 比一帧还短的点按也要算
  private touch = 0
  private touched = 0
  private pads: [number, number] = [0, 0]

  constructor() {
    window.addEventListener('keydown', this.onDown)
    window.addEventListener('keyup', this.onUp)
    window.addEventListener('blur', this.clear)
  }

  dispose() {
    window.removeEventListener('keydown', this.onDown)
    window.removeEventListener('keyup', this.onUp)
    window.removeEventListener('blur', this.clear)
  }

  private onDown = (e: KeyboardEvent) => {
    if (!this.active || e.ctrlKey || e.metaKey || e.altKey || !(e.code in BOTH)) return
    e.preventDefault()
    if (e.repeat) return
    this.down.add(e.code)
    this.tapped.add(e.code)
  }

  private onUp = (e: KeyboardEvent) => {
    this.down.delete(e.code)
  }

  clear = () => {
    this.down.clear()
    this.tapped.clear()
    this.touch = this.touched = 0
  }

  setTouch(keys: number) {
    this.touched |= keys & ~this.touch
    this.touch = keys
  }

  private board(map: Record<string, number>): number {
    let k = 0
    for (const c of this.down) k |= map[c] ?? 0
    for (const c of this.tapped) k |= map[c] ?? 0
    return k
  }

  private pad() {
    this.pads = [0, 0]
    const list = typeof navigator.getGamepads === 'function' ? Array.from(navigator.getGamepads()).filter((p): p is Gamepad => !!p?.connected) : []
    list.slice(0, 2).forEach((p, i) => {
      const on = (n: number) => !!p.buttons[n]?.pressed
      const x = p.axes[0] ?? 0
      const y = p.axes[1] ?? 0
      let k = 0
      if (x < -0.4 || on(14)) k |= LEFT
      if (x > 0.4 || on(15)) k |= RIGHT
      if (y > 0.75 || on(13)) k |= DOWN
      if (on(0) || on(3) || on(12)) k |= JUMP
      if (on(1) || on(2) || on(5) || on(7)) k |= PUSH
      this.pads[i] = k
    })
    return list.length
  }

  read(): [number, number] {
    if (!this.active) return [0, 0]
    this.pad()
    if (this.apart) return [this.board(ONE) | this.touch | this.touched | this.pads[0], this.board(TWO) | this.pads[1]]
    return [this.board(BOTH) | this.touch | this.touched | this.pads[0] | this.pads[1], 0]
  }

  // 这些按键已经走进规则里了
  used() {
    this.tapped.clear()
    this.touched = 0
  }
}
