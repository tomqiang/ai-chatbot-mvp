// 双人迷宫里每一个小游戏要给外壳的东西。外壳管主页、选关、暂停、过关和联机；
// 小游戏只管自己这一局怎么走、怎么画。

import type { Link, Msg } from '../link'
import type { InputFrame } from './input'
import type { Settings } from './progress'
import type { Ctx, Rect, UI } from './ui'

export type Spec = { kind: 'level'; i: number } | { kind: 'random'; diff: string; seed: number } | { kind: 'daily'; date: string }

export interface Sounds {
  on: boolean
  tap(): void
  step(who: number): void
  fog(who: number): void
  star(who: number): void
  blocked(): void
  ping(who: number): void
  gate(open: boolean): void
  home(who: number): void
  win(): void
}

export interface Scene {
  c: Ctx
  ui: UI
  w: number
  h: number
  box: Rect // 地图能用的地方
  scale: number
  dt: number
  input: InputFrame
  live: boolean // 没暂停也没过关：收按键
  small: boolean
  bottom: number // 底下那一条有多高
  rail: number // 横着的手机：顶上不留条，左右各空出这么宽放按钮；0 是平常的样子
}

export interface Tools {
  sounds: Sounds
  settings: Settings
  toast(s: string): void
}

export interface Play {
  readonly spec: Spec
  readonly epoch: number
  readonly won: boolean
  readonly title: string
  readonly tip?: string
  readonly noteY?: number // 小提示放在哪个高度
  readonly back: string // 地图外面的颜色
  readonly swipe?: boolean // 滑动走路，不用摇杆
  readonly rail?: boolean // 横着的手机上会用左右两条
  readonly touchHelp?: string // 用手指玩时，开局说一句怎么走
  readonly ink?: string // 底色是浅色时，顶上和底下的字用这个颜色
  start(spec: Spec): void // 重来、换关：两台设备一起换
  receive(m: Msg): boolean
  sendAll(): void // 对方是新开的页面：把整局发过去
  frame(s: Scene): void // 走一步，画出来
  overlay(s: Scene): void // 画在最上面的按键
  marks(): [string, boolean][] // 顶上的小星星：颜色和拿到没有
  count(tiny: boolean): { s: string; good: boolean }
  result(): { stars: number; score: number; head: string; why: string[]; winner?: 0 | 1 | null } // stars 是 -1：对战，不算星星；winner 是 null：打平
  badge?(c: Ctx, x: number, y: number, k: number): void // 对战赢了以后画赢家
  help(who: 0 | 1, pad: boolean): string // 一台设备上这个人用什么键
  helpOnline(): string
  hint?(): string
  rows?(): [string, string, () => void][] // 暂停菜单里多出来的
}

export interface Game {
  id: string
  name: string
  line: string
  tag: string
  color: string
  ready: boolean
  levels(): { name: string }[]
  kinds: [string, string][] // 随机地图的档：代号和名字
  duo?: boolean // 只能两台设备玩
  rules?: string[] // 没有关卡的游戏：选档页面上写几句规则
  open(spec: Spec, link: Link | null, tools: Tools, o: { epoch: number; announce: boolean }): Play
}

export function validBase(v: unknown, levels: number, kinds: readonly string[]): v is Spec {
  if (!v || typeof v !== 'object') return false
  const s = v as { kind?: unknown; i?: unknown; diff?: unknown; seed?: unknown; date?: unknown }
  if (s.kind === 'level') return Number.isInteger(s.i) && (s.i as number) >= 0 && (s.i as number) < levels
  if (s.kind === 'random') return kinds.includes(s.diff as string) && Number.isInteger(s.seed)
  return s.kind === 'daily' && typeof s.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.date)
}

export function dailySeed(date: string): number {
  return Number(date.replaceAll('-', '')) * 13
}
