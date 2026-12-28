import type { Layout } from './model'

export const zones = ['living', 'bedroom', 'study'] as const
export type Zone = (typeof zones)[number]
export const names = { living: '客厅', bedroom: '卧室', study: '书房' }
export const mainNames = { living: '沙发', bedroom: '小熊床', study: '画桌' }
export const movable = ['sofa', 'shelf', 'rug', 'tea', 'left', 'right'] as const
export type Piece = (typeof movable)[number]
export type Pose = { x: number; z: number; turn: number }
export type Positions = Record<Piece, Pose>
export const labels = { sofa: '沙发', shelf: '书柜', rug: '地毯', tea: '茶几', left: '摆件一', right: '摆件二' }
export const size = 1.25
// 点家具能去的地方，都是网站里已有的 app
export function door(zone: Zone, piece: Piece): { say: string; name: string; href: string } | undefined {
  if (piece === 'shelf') return { say: '书柜里是你们写的故事。', name: '故事书', href: '/apps/story' }
  if (piece !== 'sofa') return
  if (zone === 'study') return { say: '画桌上摊着日语本。', name: '去学日语', href: '/apps/japanese' }
  if (zone === 'bedroom') return { say: '睡前写两句今天的事？', name: '写日记', href: '/apps/adventure' }
  return { say: '今晚听谁的？', name: '转一下', href: '/apps/decider' }
}
export function defaults(zone: Zone): Positions {
  return {
    sofa: {
      x: zone === 'bedroom' ? -2.27 : zone === 'study' ? -2.48 : -2.65,
      z: zone === 'bedroom' ? -0.15 : 0.08,
      turn: 1,
    },
    shelf: { x: -2.2, z: -3.08, turn: 0 },
    tea: { x: 1.31, z: 1.58, turn: 0 },
    rug: { x: 0.38, z: 0.5, turn: 0 },
    left: { x: -2.65, z: 2.66, turn: 0 },
    right: { x: 2.96, z: -2.48, turn: 0 },
  }
}

export function dimensions(zone: Zone, piece: Piece, turn: number) {
  const shapes: Record<Piece, [number, number]> = {
    sofa: zone === 'bedroom' ? [2.66, 2.24] : zone === 'study' ? [2.94, 1.86] : [2.98, 1.38],
    shelf: [1.52, 0.7],
    tea: [1.56, 1.56],
    rug: [4.56, 4.14],
    left: [1.38, 1.38],
    right: [1.38, 1.38],
  }
  const [w, d] = shapes[piece]
  return turn % 2 ? { w: d, d: w } : { w, d }
}
export function present(layout: Layout, id: Piece) {
  return (id !== 'left' && id !== 'right') || layout[id] !== 'none'
}
type Rect = { x: number; z: number; w: number; d: number }
const overlap = (a: Rect, b: Rect) =>
  Math.abs(a.x - b.x) * 2 < a.w + b.w - 0.001 && Math.abs(a.z - b.z) * 2 < a.d + b.d - 0.001
// The two residents and the back-wall installation need permanent clearance.
const fixed: Rect[] = [
  { x: -0.37, z: 0.68, w: 1.18, d: 1.06 },
  { x: 0.78, z: -0.34, w: 1.1, d: 1.02 },
  { x: 0.68, z: -2.87, w: 3.02, d: 1.78 },
]
export function fits(zone: Zone, layout: Layout, poses: Positions) {
  const placed = [...fixed]
  for (const id of movable) {
    if (!present(layout, id)) continue
    const { x, z, turn } = poses[id]
    const { w, d } = dimensions(zone, id, turn)
    if (x - w / 2 < -3.47 || x + w / 2 > 3.86 || z - d / 2 < -3.47 || z + d / 2 > 3.86) return false
    if (id === 'rug') continue
    const rect = { x, z, w, d }
    if (placed.some((ob) => overlap(rect, ob))) return false
    placed.push(rect)
  }
  return true
}
export function onRug(x: number, z: number, rug: Pose) {
  const { w, d } = dimensions('living', 'rug', rug.turn)
  return (((x - rug.x) * 2) / w) ** 2 + (((z - rug.z) * 2) / d) ** 2 < 1
}
