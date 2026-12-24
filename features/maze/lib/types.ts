// 双人迷宫几个游戏共用的小类型。

// 方向：0 上、1 右、2 下、3 左。
export type Dir = 0 | 1 | 2 | 3
export const DX = [0, 1, 0, -1] as const
export const DY = [-1, 0, 1, 0] as const

// 一个玩家这一帧的输入。dirs 按优先级排（最近按下的在最前），拐弯时可以两个键一起按。
export interface PlayerInput {
  dirs: Dir[]
  action: boolean // 这一帧刚按下动作键
}

export type Pair<T> = [T, T]

// 可以重复的随机数：同一个种子永远得到同一张图。
export function rng(seed: number): () => number {
  let s = seed | 0
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// 把一个日期之类的字符串变成种子。
export function seedOf(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return h >>> 0
}
