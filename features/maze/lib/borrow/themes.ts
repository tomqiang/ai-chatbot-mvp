// 《借光》的几种画风。规则和关卡一样，只换石头、墙、夜色和灯光的颜色。

import { round, type Ctx } from '../shell/ui'

export interface Theme {
  id: string
  name: string
  base: string // 墙和地砖缝的底色
  floor: (v: number) => string // v 是 0 到 1 的随机数
  gap: number // 地砖之间留多宽的缝
  top: string // 墙顶
  face: string // 墙的正面
  rim: string // 墙顶朝北的亮边
  drop: string // 墙投在地上的影子
  floorArt?: (c: Ctx, x: number, y: number, T: number, v: number, r: () => number, plain: boolean) => void
  topArt?: (c: Ctx, x: number, y: number, T: number, h: number, v: number, r: () => number) => void
  faceArt?: (c: Ctx, x: number, y: number, T: number, h: number, odd: boolean, r: () => number) => void
  night: string // 没有灯的地方乘上这个颜色
  light: [[string, string], [string, string]] // 两盏灯：中间和半路的颜色
  fog: string // 雾的颜色 r,g,b
  fogLine: string
  fogAgain: number // 夜色压暗以后再描一遍雾的浓淡
  unseen: string // 联机时没照到过的地方
  back: string // 地图外面
  mark: [string, string] // 虚线框、星星和出口的颜色，要在地砖上看得清
  edge?: string // 星星的描边
}

const line = (c: Ctx, color: string, w: number, ...p: [number, number][]) => {
  c.strokeStyle = color
  c.lineWidth = w
  c.beginPath()
  p.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)))
  c.stroke()
}
const blob = (c: Ctx, color: string, x: number, y: number, a: number, b: number, turn = 0) => {
  c.fillStyle = color
  c.beginPath()
  c.ellipse(x, y, a, b, turn, 0, 7)
  c.fill()
}
const WARM: Theme['light'] = [
  ['rgba(255,214,140,1)', 'rgba(240,150,40,1)'],
  ['rgba(130,250,215,1)', 'rgba(20,180,140,1)'],
]

const bricks: Theme['faceArt'] = (c, x, y, T, h, odd) => {
  const mid = y + h * 0.52
  const j = (odd ? 0.55 : 0.25) * T
  const w = Math.max(1, T * 0.022)
  line(c, 'rgba(12,14,40,0.5)', w, [x, mid], [x + T, mid])
  line(c, 'rgba(12,14,40,0.5)', w, [x + j, y], [x + j, mid])
  line(c, 'rgba(12,14,40,0.5)', w, [x + j + T * 0.3, mid], [x + j + T * 0.3, y + h])
}

export const THEMES: Theme[] = [
  {
    id: 'ink',
    name: '水墨纸',
    base: '#efe6d3',
    floor: (v) => `hsl(40, ${36 + v * 8}%, ${90 + v * 3}%)`,
    gap: 0.6,
    top: '#4b4a55',
    face: '#2f2e38',
    rim: 'rgba(255,255,255,0.18)',
    drop: 'rgba(60,50,40,0.22)',
    floorArt(c, x, y, T, v, r) {
      if (v > 0.7) line(c, 'rgba(90,80,70,0.16)', Math.max(1, T * 0.02), [x + T * r(), y + T * r()], [x + T * r(), y + T * r()])
      if (v < 0.1) for (let i = 0; i < 3; i++) blob(c, 'rgba(60,55,60,0.16)', x + T * r(), y + T * r(), T * 0.025, T * 0.025)
    },
    topArt(c, x, y, T, h, v, r) {
      // 一笔一笔的墨
      for (let i = 0; i < 4; i++) {
        const Y = y + h * (0.12 + i * 0.24)
        line(c, `rgba(${v > 0.5 ? '20,20,28' : '120,118,130'},${0.1 + r() * 0.16})`, T * (0.08 + r() * 0.1), [x, Y], [x + T, Y + (r() - 0.5) * T * 0.12])
      }
    },
    faceArt(c, x, y, T, h, _odd, r) {
      for (let i = 0; i < 3; i++) line(c, 'rgba(210,205,215,0.13)', T * 0.03, [x + T * r(), y], [x + T * r(), y + h])
    },
    night: '#cdc3b3',
    light: [
      ['rgba(255,226,160,1)', 'rgba(240,176,84,1)'],
      ['rgba(170,250,226,1)', 'rgba(84,196,170,1)'],
    ],
    fog: '150,146,160',
    fogLine: 'rgba(70,66,84,0.7)',
    fogAgain: 0.35,
    unseen: '#2a2830',
    back: '#1f1e25',
    mark: ['#e07a12', '#0b9a83'],
    edge: '#3a2f2a',
  },
  {
    id: 'court',
    name: '夜石庭',
    base: '#4a5078',
    floor: (v) => `hsl(${230 + v * 14}, 12%, ${72 + v * 8}%)`,
    gap: 1.2,
    top: '#5f6aa0',
    face: '#3a4070',
    rim: 'rgba(205,215,255,0.5)',
    drop: 'rgba(8,10,30,0.42)',
    floorArt(c, x, y, T, v, r, plain) {
      if (v > 0.78) line(c, 'rgba(20,24,50,0.28)', Math.max(1, T * 0.022), [x + T * (0.2 + r() * 0.6), y + T * 0.12], [x + T * (0.2 + r() * 0.6), y + T * 0.5], [x + T * (0.2 + r() * 0.6), y + T * 0.88])
      else if (v < 0.13 && plain) for (let i = 0; i < 5; i++) blob(c, '#6fa06a', x + T * (0.14 + r() * 0.3), y + T * (0.84 - r() * 0.12), T * 0.03, T * 0.09, r() - 0.5)
    },
    topArt(c, x, y, T, h, v, r) {
      c.fillStyle = v > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(10,14,50,0.08)'
      c.fillRect(x + 2, y + 2, T - 4, h - 4)
      if (v > 0.62) blob(c, '#6d9a78', x + T * (0.2 + r() * 0.6), y + h - T * 0.07, T * 0.22, T * 0.08)
    },
    faceArt: bricks,
    night: '#4d5799',
    light: WARM,
    fog: '222,224,245',
    fogLine: 'rgba(255,255,255,0.72)',
    fogAgain: 0.55,
    unseen: '#080a1a',
    back: '#14172b',
    mark: ['#ffb648', '#4fe3c1'],
  },
  {
    id: 'bamboo',
    name: '竹林夜',
    base: '#2f5a49',
    floor: (v) => `hsl(${44 + v * 10}, ${26 + v * 8}%, ${70 + v * 7}%)`,
    gap: 0,
    top: '#3f7d5c',
    face: '#2b5b43',
    rim: 'rgba(190,240,190,0.35)',
    drop: 'rgba(6,26,22,0.42)',
    floorArt(c, x, y, T, v, r, plain) {
      for (let i = 0; i < 4; i++) blob(c, `rgba(110,92,60,${0.1 + r() * 0.12})`, x + T * r(), y + T * r(), T * 0.05, T * 0.035, r() * 3)
      if (v > 0.6 && plain) blob(c, 'rgba(120,150,80,0.75)', x + T * (0.2 + r() * 0.6), y + T * (0.2 + r() * 0.6), T * 0.12, T * 0.035, r() * 3)
    },
    topArt(c, x, y, T, h, v, r) {
      // 一丛竹叶
      for (let i = 0; i < 9; i++) {
        const a = r() * 6.28
        blob(c, `hsl(${138 + r() * 22}, 38%, ${32 + r() * 20}%)`, x + T * (0.1 + r() * 0.8), y + h * (0.1 + r() * 0.75), T * 0.2, T * 0.055, a)
      }
    },
    faceArt(c, x, y, T, h) {
      // 一排竹竿
      for (let i = 0; i < 5; i++) {
        const X = x + (i + 0.5) * (T / 5)
        line(c, i % 2 ? '#7fae62' : '#6a9a56', T * 0.13, [X, y], [X, y + h])
        line(c, 'rgba(22,52,36,0.7)', Math.max(1, T * 0.03), [X - T * 0.065, y + h * (i % 2 ? 0.35 : 0.62)], [X + T * 0.065, y + h * (i % 2 ? 0.35 : 0.62)])
      }
    },
    night: '#3f6b7c',
    light: WARM,
    fog: '226,240,238',
    fogLine: 'rgba(255,255,255,0.72)',
    fogAgain: 0.5,
    unseen: '#06130f',
    back: '#14172b',
    mark: ['#ffb648', '#4fe3c1'],
  },
  {
    id: 'crystal',
    name: '紫晶洞',
    base: '#4a3566',
    floor: (v) => `hsl(${268 + v * 16}, ${18 + v * 6}%, ${66 + v * 9}%)`,
    gap: 0,
    top: '#5a3f86',
    face: '#38265c',
    rim: 'rgba(240,200,255,0.4)',
    drop: 'rgba(18,6,34,0.45)',
    floorArt(c, x, y, T, v, r) {
      for (let i = 0; i < 3; i++) blob(c, `rgba(60,36,90,${0.08 + r() * 0.12})`, x + T * r(), y + T * r(), T * 0.09, T * 0.06, r() * 3)
      if (v > 0.8) blob(c, 'rgba(255,190,250,0.6)', x + T * (0.2 + r() * 0.6), y + T * (0.2 + r() * 0.6), T * 0.03, T * 0.03)
    },
    topArt(c, x, y, T, h, v, r) {
      c.fillStyle = v > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(20,4,50,0.12)'
      round(c, x + 2, y + 2, T - 4, h - 4, T * 0.2)
      c.fill()
      if (v < 0.52) return
      // 一簇水晶
      const X = x + T * (0.3 + r() * 0.4)
      const Y = y + h * 0.82
      const hue = r() > 0.35 ? 292 : 192
      for (const [dx, k, lean] of [[-0.16, 0.36, -0.12], [0.15, 0.42, 0.1], [0, 0.6, 0]] as const) {
        const a = X + dx * T
        const H = k * T * 0.95
        const b = T * 0.085
        c.fillStyle = `hsl(${hue}, 78%, 74%)`
        c.beginPath()
        c.moveTo(a - b, Y)
        c.lineTo(a - b + lean * T, Y - H * 0.72)
        c.lineTo(a + lean * T, Y - H)
        c.lineTo(a, Y)
        c.fill()
        c.fillStyle = `hsl(${hue}, 60%, 56%)`
        c.beginPath()
        c.moveTo(a, Y)
        c.lineTo(a + lean * T, Y - H)
        c.lineTo(a + b + lean * T, Y - H * 0.72)
        c.lineTo(a + b, Y)
        c.fill()
      }
    },
    faceArt(c, x, y, T, h, odd, r) {
      line(c, 'rgba(20,8,44,0.55)', Math.max(1, T * 0.025), [x + T * (odd ? 0.3 : 0.6), y], [x + T * (0.3 + r() * 0.4), y + h * 0.5], [x + T * (odd ? 0.5 : 0.4), y + h])
    },
    night: '#5a4896',
    light: WARM,
    fog: '236,218,250',
    fogLine: 'rgba(255,255,255,0.72)',
    fogAgain: 0.5,
    unseen: '#0b0618',
    back: '#14172b',
    mark: ['#ffb648', '#4fe3c1'],
  },
]
