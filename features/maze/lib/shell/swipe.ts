// 手指在屏幕上滑，判断往哪边走。只认上下左右，不认斜的；看的是手指「刚刚」往哪边动，
// 所以推得再远，换个方向也只要动一点点。

import { DX, DY, type Dir } from '../types'

export const START = 12 // 滑多远才算开始走（像素）
export const TURN = 15 // 走着的时候往旁边滑多远算转弯
export const BACK = 18 // 往回滑多远算掉头

export class Swipe {
  dir: Dir | null = null
  private x: number
  private y: number

  constructor(x: number, y: number) {
    this.x = x
    this.y = y
  }

  // 返回刚刚定下来的新方向；没变就是 null。
  move(x: number, y: number): Dir | null {
    const dx = x - this.x
    const dy = y - this.y
    if (this.dir === null) {
      const a = Math.max(Math.abs(dx), Math.abs(dy))
      const b = Math.min(Math.abs(dx), Math.abs(dy))
      // 斜着滑的时候再等一等，看清楚更偏哪边。
      if (a < START || (b > a * 0.75 && a < START * 2)) return null
      return this.turn(Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0, x, y)
    }
    const ux = DX[this.dir]
    const uy = DY[this.dir]
    const along = dx * ux + dy * uy
    const side = dx * uy + dy * ux // 垂直方向上偏了多少（带正负）
    if (Math.abs(side) >= TURN && Math.abs(side) > -along) {
      return this.turn(ux ? (side * ux > 0 ? 2 : 0) : side * uy > 0 ? 1 : 3, x, y)
    }
    if (along <= -BACK) return this.turn(((this.dir + 2) % 4) as Dir, x, y)
    if (along > 0) {
      // 还在往前滑：起点跟着手指走，慢慢歪掉的那一点也一起抹平。
      const fix = Math.sign(side) * Math.min(Math.abs(side), along * 0.6)
      this.x += along * ux + fix * uy
      this.y += along * uy + fix * ux
    }
    return null
  }

  private turn(dir: Dir, x: number, y: number): Dir {
    this.dir = dir
    this.x = x
    this.y = y
    return dir
  }
}
