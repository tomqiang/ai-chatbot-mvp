// 《暗网潜行：Zero-Day Duo》的关卡：实验室平面图、摄像头、激光门、情报和数据终端。
// 坐标单位是格子；摄像头和特工的位置用格子中心的小数坐标。

export const MAP = [
  '######################',
  '#.1.....#....3#......#',
  '#.......#.....#..G...#',
  '#....2..#.....#......#',
  '#.......#.....###L####',
  '#.......#............#',
  '#.......#.....#......#',
  '###.#############.##.#',
  '#.......#######......#',
  '#.......#######..##..#',
  '#...................##',
  '#...................##',
  '#.......#######......#',
  '#.S.....#######......#',
  '######################',
] as const

export const COLS = MAP[0].length
export const ROWS = MAP.length

export type CameraId = 'cam_A' | 'cam_B' | 'cam_C'

export interface Camera {
  id: CameraId
  label: string // 黑客终端里显示的位置说明
  x: number
  y: number
  angle: number // 朝向（弧度，0 = 向右，π/2 = 向下）
  sweep: number // 左右摆动幅度（弧度），0 = 不动
  period: number // 摆一个来回的秒数
  spread: number // 视野半角（弧度）
  range: number // 视野长度（格）
  controllable: boolean // Aegis 能不能关掉它
}

export const CAMERAS: Camera[] = [
  // 走廊尽头，盯着整条走廊：不关掉就过不去。
  { id: 'cam_A', label: '东走廊', x: 20.5, y: 10.5, angle: Math.PI - 0.05, sweep: 0, period: 1, spread: 0.2, range: 12.6, controllable: true },
  // 机房门前大厅，左右扫：看准时机。
  { id: 'cam_B', label: '机房门厅', x: 21.5, y: 7.5, angle: Math.PI, sweep: 0.75, period: 7, spread: 0.28, range: 7.5, controllable: false },
  // 大堂角落，慢慢扫：先在这里学会躲摄像头。
  { id: 'cam_C', label: '一楼大堂', x: 0.5, y: 9.5, angle: 0, sweep: 0.65, period: 6, spread: 0.3, range: 4.6, controllable: false },
]

export const LASER = { id: 'door_B' as const, x: 17, y: 4, label: '机房激光门' }

export type IntelId = 'badge' | 'ticket' | 'note'

function find(ch: string): { x: number; y: number } {
  for (let y = 0; y < ROWS; y++) {
    const x = MAP[y].indexOf(ch)
    if (x >= 0) return { x: x + 0.5, y: y + 0.5 }
  }
  throw new Error(`map has no ${ch}`)
}

export const START = find('S')
export const GOAL = find('G')
export const INTEL_SPOTS: Record<IntelId, { x: number; y: number }> = {
  badge: find('1'),
  ticket: find('2'),
  note: find('3'),
}

export function isWall(tx: number, ty: number): boolean {
  if (tx < 0 || ty < 0 || tx >= COLS || ty >= ROWS) return true
  return MAP[ty][tx] === '#'
}

export function isLaserTile(tx: number, ty: number): boolean {
  return tx === LASER.x && ty === LASER.y
}

// 摄像头此刻朝向（会摆动的摄像头按时间算）。
export function cameraAngle(cam: Camera, t: number): number {
  if (!cam.sweep) return cam.angle
  return cam.angle + cam.sweep * Math.sin((t / cam.period) * Math.PI * 2)
}

// 两点之间有没有墙挡着（激光门不挡视线）。起点所在的格子不算，摄像头装在墙上。
export function lineOfSight(x0: number, y0: number, x1: number, y1: number): boolean {
  const dist = Math.hypot(x1 - x0, y1 - y0)
  const steps = Math.ceil(dist / 0.1)
  const sx = Math.floor(x0)
  const sy = Math.floor(y0)
  for (let i = 1; i < steps; i++) {
    const x = x0 + ((x1 - x0) * i) / steps
    const y = y0 + ((y1 - y0) * i) / steps
    const tx = Math.floor(x)
    const ty = Math.floor(y)
    if (tx === sx && ty === sy) continue
    if (isWall(tx, ty)) return false
  }
  return true
}

function angleDiff(a: number, b: number): number {
  let d = (a - b) % (Math.PI * 2)
  if (d > Math.PI) d -= Math.PI * 2
  if (d < -Math.PI) d += Math.PI * 2
  return Math.abs(d)
}

// 这个点在不在摄像头视野里。widen 是全馆警报时视野变宽的倍数。
export function inCameraView(cam: Camera, t: number, x: number, y: number, widen = 1): boolean {
  const dx = x - cam.x
  const dy = y - cam.y
  const dist = Math.hypot(dx, dy)
  if (dist > cam.range * (widen > 1 ? 1.15 : 1) || dist < 0.05) return false
  if (angleDiff(Math.atan2(dy, dx), cameraAngle(cam, t)) > cam.spread * widen) return false
  return lineOfSight(cam.x, cam.y, x, y)
}
