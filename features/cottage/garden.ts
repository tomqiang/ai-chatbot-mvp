// 小屋外面的一圈草地，和墙上的小装饰。都是固定的，不占家具能放的地方。
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { wood, trim, dark, gold, cream, type Kit } from './toys'
import type { Positions } from './placement'
import type { Layout } from './model'
import type { Weather } from './art'

export function garden(k: Kit, house: T.Group, weather: Weather) {
  const { box, tube, ball, mesh, geometry } = k
  const snow = weather === 'snow'
  const w = 7
  box(house, '#8a5a3c', 0.21, -0.6, 0.21, w - 0.06, 0.46, w - 0.06, 0.2)
  box(house, snow ? '#f1f5f8' : '#9cc06a', 0.21, -0.36, 0.21, w, 0.24, w, 0.11)
  function part(shape: 'blade' | 'speck', c: string, x: number, y: number, z: number, w: number, h: number, d = w) {
    const geo =
      shape === 'blade'
        ? geometry('blade', () => new T.ConeGeometry(1, 2, 5))
        : geometry('speck', () => new T.SphereGeometry(1, 8, 6))
    const m = mesh(house, geo, c, x, y, z)
    m.scale.set(w, h, d)
    return m
  }
  function tuft(x: number, z: number, s: number) {
    for (let i = 0; i < 5; i++) {
      const c = snow ? (i % 2 ? '#a9bfa6' : '#dfe9e4') : i % 2 ? '#7fae57' : '#a9cc74'
      const b = part(
        'blade',
        c,
        x + (i - 2) * 0.045 * s,
        -0.2 + 0.05 * s,
        z + ((i * 7) % 3) * 0.03,
        0.026 * s,
        0.13 * s,
      )
      b.rotation.z = (2 - i) * 0.26
    }
  }
  function flower(x: number, z: number, c: string) {
    if (snow) return
    part('blade', '#6f9f4c', x, -0.16, z, 0.014, 0.1)
    for (let i = 0; i < 5; i++)
      part('speck', c, x + 0.052 * Math.cos(i * 1.257), -0.05, z + 0.052 * Math.sin(i * 1.257), 0.036, 0.022)
    part('speck', gold, x, -0.035, z, 0.03, 0.03)
  }
  const petals = ['#ffffff', '#ffb3c4', '#ffd76a']
  for (let i = 0; i < 17; i++) {
    const t = -3.3 + i * 0.43
    const path = Math.abs(t - 0.4) < 0.75
    if (!path) tuft(t, 3.41 + ((i * 5) % 3) * 0.06, 0.8 + ((i * 3) % 4) * 0.13)
    tuft(3.41 + ((i * 7) % 3) * 0.05, t, 0.8 + ((i * 5) % 4) * 0.13)
    if (i % 3 !== 1) continue
    if (!path) flower(t + 0.2, 3.5, petals[((i - 1) / 3) % 3])
    flower(3.5, t + 0.16, ['#ffb3c4', '#ffffff', '#c9b0f0'][((i - 1) / 3) % 3])
  }
  // 门口两块踏脚石
  for (const [x, z, r] of [
    [0.1, 3.46, 0.16],
    [0.56, 3.5, 0.18],
  ])
    ball(house, '#d9cdb9', x, -0.24, z, r, 0.07, r * 0.75)
  for (const [x, z, s] of [
    [-2.9, 3.47, 1],
    [-2.62, 3.55, 0.7],
    [3.52, -2.3, 0.9],
  ]) {
    tube(house, cream, x, -0.24 + 0.1 * s, z, 0.045 * s, 0.22 * s)
    part('speck', snow ? '#f1f5f8' : '#e5644e', x, -0.12 + 0.1 * s, z, 0.13 * s, 0.085 * s)
    part('speck', cream, x + 0.05 * s, -0.05 + 0.1 * s, z + 0.06 * s, 0.024 * s, 0.024 * s)
    part('speck', cream, x - 0.05 * s, -0.045 + 0.1 * s, z + 0.03 * s, 0.02 * s, 0.02 * s)
  }
}

// 后墙上的一串三角旗
export function bunting(k: Kit, wall: T.Group) {
  const dip = (u: number) => 0.2 * Math.sin(Math.PI * u)
  k.line(
    wall,
    dark,
    0.009,
    Array.from({ length: 10 }, (_, i) => [-1.9 + i * 0.36, 3.55 - dip(i / 9), -2.9]),
  )
  const flag = k.geometry('flag', () => new T.CylinderGeometry(1, 0.05, 1, 3))
  for (let i = 0; i < 9; i++) {
    const color = ['#e97d69', '#f5bd57', '#6fb0a6', '#f3a9b6'][i % 4]
    k.mesh(wall, flag, color, -1.75 + i * 0.36, 3.42 - dip((i + 0.5) / 9), -2.9).scale.set(0.13, 0.22, 0.02)
  }
}

// 壁炉上挂的两只袜子
export function stockings(k: Kit, fire: T.Group) {
  for (const [x, c] of [
    [-0.62, '#d9594c'],
    [-0.36, '#4f9b8f'],
  ] as [number, string][]) {
    k.box(fire, c, x, 1.38, 0.62, 0.13, 0.27, 0.06, 0.03)
    k.box(fire, c, x + 0.05, 1.26, 0.64, 0.22, 0.12, 0.07, 0.035)
    k.box(fire, cream, x, 1.5, 0.62, 0.16, 0.07, 0.08, 0.02)
  }
}

// 左墙上的小搁板和吊兰，单独一组：高的家具挪到这里时先收起来。
export function nook(k: Kit, corner: T.Group, night: boolean) {
  const board = k.group(corner, -2.42, 1.98, -2.7)
  k.board(board, trim, 0, 0, 0, 1.02, 0.07, 0.3)
  for (const s of [-1, 1]) k.box(board, wood, s * 0.36, -0.1, -0.05, 0.05, 0.15, 0.16)
  for (const [i, c] of ['#e9866c', '#fff0c7', '#41908e', '#d7543a'].entries()) {
    const h = [0.338, 0.26, 0.377, 0.299][i]
    k.box(board, c, -0.42 + i * 0.106, 0.035 + h / 2, 0, 0.101, h, 0.23, 0.017)
  }
  k.tube(board, '#7fb6b0', 0.13, 0.12, 0, 0.075, 0.17, 0.06)
  k.ball(board, '#f2a3a0', 0.13, 0.25, 0, 0.07)
  k.tube(board, cream, 0.36, 0.1, 0, 0.055, 0.13)
  k.ball(board, gold, 0.36, 0.2, 0, 0.022, 0.045, 0.022).material = k.bright('#ffe27a')
  k.glow(board, 0.36, 0.24, 0.04, night ? 0.7 : 0.34)

  const pot = k.group(corner, -2.6, 3.02, -2.55)
  const drop = (i: number) => 0.18 + ((i * 5) % 4) * 0.11
  const vines = k.geometry('vines', () => {
    const strands = Array.from({ length: 9 }, (_, i) => {
      const [x, z] = [Math.cos(i * 0.7), Math.sin(i * 0.7)]
      const points = [
        [0, 0.09, 0],
        [0.16 * x, 0.1, 0.16 * z],
        [0.21 * x, -drop(i), 0.21 * z],
      ].map(([a, b, c]) => new T.Vector3(a, b, c))
      return new T.TubeGeometry(new T.CatmullRomCurve3(points), 7, 0.01, 4)
    })
    const merged = mergeGeometries(strands)
    strands.forEach((g) => g.dispose())
    return merged
  })
  k.mesh(pot, vines, '#5f9a5a', 0, 0, 0)
  for (const s of [-1, 1])
    k.line(pot, '#e9d7b0', 0.009, [
      [0, 0.72, 0],
      [s * 0.13, 0.1, 0.03],
    ])
  k.tube(pot, '#f0dcb8', 0, 0, 0, 0.16, 0.2, 0.12)
  const speck = k.geometry('speck', () => new T.SphereGeometry(1, 8, 6))
  for (let i = 0; i < 9; i++)
    for (let j = 0; j < 4; j++) {
      const r = 0.18 + 0.03 * j
      const y = 0.08 - (drop(i) * j) / 3
      k.mesh(pot, speck, j % 2 ? '#5f9a5a' : '#8cbf6c', r * Math.cos(i * 0.7), y, r * Math.sin(i * 0.7)).scale.set(
        0.052,
        0.036,
        0.045,
      )
    }
}
// 书柜或圣诞树靠到搁板下面时会穿过去
export function nookFree(layout: Layout, poses: Positions) {
  const tall = (['shelf', 'left', 'right'] as const).filter((id) => id === 'shelf' || layout[id] === 'pine')
  return !tall.some((id) => poses[id].x < -2.3 && poses[id].z > 1.2)
}
