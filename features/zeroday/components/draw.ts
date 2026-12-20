import { CAMERAS, COLS, GOAL, INTEL_SPOTS, LASER, MAP, ROWS, cameraAngle, isWall, lineOfSight } from '../lib/level'
import { ALARM_WIDEN, VISION, alarmOn, camAOff, canSee, doorBOpen, type Game } from '../lib/game'
import type { IntelId } from '../lib/level'

// 战术夜视风格的画面。特工只看得见身边一圈，看过的地方留下暗淡的记忆，
// 没去过的地方是黑的。地图上不标设备编号：编号只在黑客的终端里。

const C = {
  bg: '#070906',
  floor: '#1b2414',
  floorLit: '#25321b',
  grid: 'rgba(190,220,140,0.07)',
  wall: '#2a3420',
  wallEdge: '#8fa66a',
  agent: '#e9ffd0',
  cone: 'rgba(255,70,40,',
  laser: '#ff4a2a',
  intel: '#ffd000',
  goal: '#9bd16b',
  amber: '#ffb000',
}

function coneRays(x: number, y: number, angle: number, spread: number, range: number): [number, number][] {
  const pts: [number, number][] = [[x, y]]
  const n = 28
  for (let i = 0; i <= n; i++) {
    const a = angle - spread + (2 * spread * i) / n
    let d = 0.2
    for (; d < range; d += 0.08) {
      const px = x + Math.cos(a) * d
      const py = y + Math.sin(a) * d
      if (isWall(Math.floor(px), Math.floor(py)) && !(Math.floor(px) === Math.floor(x) && Math.floor(py) === Math.floor(y))) break
    }
    pts.push([x + Math.cos(a) * d, y + Math.sin(a) * d])
  }
  return pts
}

export function drawMap(ctx: CanvasRenderingContext2D, g: Game, tile: number, now: number) {
  const W = COLS * tile
  const H = ROWS * tile
  ctx.save()
  ctx.fillStyle = C.bg
  ctx.fillRect(0, 0, W, H)

  // 这一帧特工看得见哪些格子。
  const visible = new Uint8Array(ROWS * COLS)
  const { x: ax, y: ay } = g.agent
  for (let ty = 0; ty < ROWS; ty++) {
    for (let tx = 0; tx < COLS; tx++) {
      const cx = tx + 0.5
      const cy = ty + 0.5
      if ((cx - ax) ** 2 + (cy - ay) ** 2 > (VISION + 0.5) ** 2) continue
      if (g.explored[ty * COLS + tx] && (isWall(tx, ty) || lineOfSight(ax, ay, cx, cy))) visible[ty * COLS + tx] = 1
    }
  }

  // 地板
  for (let ty = 0; ty < ROWS; ty++) {
    for (let tx = 0; tx < COLS; tx++) {
      if (isWall(tx, ty) || !g.explored[ty * COLS + tx]) continue
      ctx.fillStyle = visible[ty * COLS + tx] ? C.floorLit : C.floor
      ctx.fillRect(tx * tile, ty * tile, tile, tile)
      ctx.strokeStyle = C.grid
      ctx.lineWidth = 1
      ctx.strokeRect(tx * tile + 0.5, ty * tile + 0.5, tile, tile)
    }
  }

  // 摄像头视野
  const widen = alarmOn(g) ? ALARM_WIDEN : 1
  for (const cam of CAMERAS) {
    const off = cam.id === 'cam_A' && camAOff(g)
    const a = cameraAngle(cam, g.t)
    const camSeen = g.explored[Math.floor(cam.y) * COLS + Math.floor(cam.x)] || canSee(g, cam.x, cam.y)
    if (!off) {
      const pts = coneRays(cam.x, cam.y, a, cam.spread * widen, cam.range * (widen > 1 ? 1.15 : 1))
      const grad = ctx.createRadialGradient(cam.x * tile, cam.y * tile, 4, cam.x * tile, cam.y * tile, cam.range * tile)
      const hot = g.seenBy.includes(cam.id)
      grad.addColorStop(0, C.cone + (hot ? '0.75)' : '0.55)'))
      grad.addColorStop(1, C.cone + '0.04)')
      ctx.fillStyle = grad
      ctx.beginPath()
      pts.forEach(([px, py], i) => (i ? ctx.lineTo(px * tile, py * tile) : ctx.moveTo(px * tile, py * tile)))
      ctx.closePath()
      ctx.fill()
    }
    if (camSeen) {
      ctx.fillStyle = off ? '#555' : C.laser
      ctx.shadowColor = C.laser
      ctx.shadowBlur = off ? 0 : 10
      ctx.beginPath()
      ctx.arc(cam.x * tile, cam.y * tile, tile * 0.2, 0, Math.PI * 2)
      ctx.fill()
      ctx.shadowBlur = 0
    }
  }

  // 墙
  for (let ty = 0; ty < ROWS; ty++) {
    for (let tx = 0; tx < COLS; tx++) {
      if (!isWall(tx, ty) || !g.explored[ty * COLS + tx]) continue
      ctx.fillStyle = C.wall
      ctx.fillRect(tx * tile, ty * tile, tile, tile)
    }
  }
  ctx.strokeStyle = C.wallEdge
  ctx.lineWidth = 2
  ctx.beginPath()
  for (let ty = 0; ty < ROWS; ty++) {
    for (let tx = 0; tx < COLS; tx++) {
      if (!isWall(tx, ty) || !g.explored[ty * COLS + tx]) continue
      const x = tx * tile
      const y = ty * tile
      if (ty > 0 && !isWall(tx, ty - 1)) (ctx.moveTo(x, y), ctx.lineTo(x + tile, y))
      if (ty < ROWS - 1 && !isWall(tx, ty + 1)) (ctx.moveTo(x, y + tile), ctx.lineTo(x + tile, y + tile))
      if (tx > 0 && !isWall(tx - 1, ty)) (ctx.moveTo(x, y), ctx.lineTo(x, y + tile))
      if (tx < COLS - 1 && !isWall(tx + 1, ty)) (ctx.moveTo(x + tile, y), ctx.lineTo(x + tile, y + tile))
    }
  }
  ctx.stroke()

  // 激光门
  if (g.explored[LASER.y * COLS + LASER.x]) {
    const lx = LASER.x * tile
    const ly = LASER.y * tile
    if (doorBOpen(g)) {
      ctx.strokeStyle = C.goal
      ctx.setLineDash([4, 4])
      ctx.lineWidth = 2
      ctx.strokeRect(lx + 4, ly + 4, tile - 8, tile - 8)
      ctx.setLineDash([])
    } else {
      const flash = g.t < g.laserFlashUntil
      ctx.strokeStyle = flash ? '#fff' : C.laser
      ctx.shadowColor = C.laser
      ctx.shadowBlur = 12
      ctx.lineWidth = 2
      for (let k = 0; k < 3; k++) {
        const yy = ly + tile * (0.25 + k * 0.25) + Math.sin(now / 90 + k) * 1.2
        ctx.beginPath()
        ctx.moveTo(lx, yy)
        ctx.lineTo(lx + tile, yy)
        ctx.stroke()
      }
      ctx.shadowBlur = 0
    }
  }

  // 情报
  for (const id of Object.keys(INTEL_SPOTS) as IntelId[]) {
    if (g.intel[id]) continue
    const p = INTEL_SPOTS[id]
    if (!g.explored[Math.floor(p.y) * COLS + Math.floor(p.x)]) continue
    const s = tile * (0.26 + 0.04 * Math.sin(now / 250))
    ctx.fillStyle = C.intel
    ctx.shadowColor = C.intel
    ctx.shadowBlur = 12
    ctx.beginPath()
    ctx.moveTo(p.x * tile, p.y * tile - s)
    ctx.lineTo(p.x * tile + s, p.y * tile)
    ctx.lineTo(p.x * tile, p.y * tile + s)
    ctx.lineTo(p.x * tile - s, p.y * tile)
    ctx.closePath()
    ctx.fill()
    ctx.shadowBlur = 0
  }

  // 数据终端
  if (g.explored[Math.floor(GOAL.y) * COLS + Math.floor(GOAL.x)]) {
    const gx = GOAL.x * tile
    const gy = GOAL.y * tile
    ctx.fillStyle = C.goal
    ctx.shadowColor = C.goal
    ctx.shadowBlur = 14
    ctx.fillRect(gx - tile * 0.32, gy - tile * 0.32, tile * 0.64, tile * 0.64)
    ctx.shadowBlur = 0
    ctx.fillStyle = C.bg
    ctx.fillRect(gx - tile * 0.16, gy - tile * 0.16, tile * 0.32, tile * 0.32)
    if (g.download > 0) {
      ctx.strokeStyle = g.challenge.active ? C.laser : C.amber
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.arc(gx, gy, tile * 0.55, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * g.download)
      ctx.stroke()
    }
  }

  // 雾：看得见的地方亮，去过的地方暗，没去过的地方全黑。
  for (let ty = 0; ty < ROWS; ty++) {
    for (let tx = 0; tx < COLS; tx++) {
      const i = ty * COLS + tx
      if (visible[i]) continue
      ctx.fillStyle = g.explored[i] ? 'rgba(4,6,3,0.55)' : 'rgba(4,6,3,0.97)'
      ctx.fillRect(tx * tile, ty * tile, tile, tile)
    }
  }
  const vg = ctx.createRadialGradient(ax * tile, ay * tile, tile * (VISION - 1.6), ax * tile, ay * tile, tile * (VISION + 0.6))
  vg.addColorStop(0, 'rgba(4,6,3,0)')
  vg.addColorStop(1, 'rgba(4,6,3,0.45)')
  ctx.fillStyle = vg
  ctx.fillRect(0, 0, W, H)
  ctx.fillStyle = 'rgba(120,180,60,0.04)'
  ctx.fillRect(0, 0, W, H)

  // 特工
  const seen = g.seenBy.length > 0
  ctx.fillStyle = seen ? '#ff7b5c' : C.agent
  ctx.shadowColor = seen ? C.laser : C.agent
  ctx.shadowBlur = 16
  ctx.beginPath()
  ctx.arc(ax * tile, ay * tile, tile * 0.3, 0, Math.PI * 2)
  ctx.fill()
  ctx.shadowBlur = 0
  ctx.fillStyle = C.bg
  const d = g.agent.dir
  ctx.beginPath()
  ctx.moveTo(ax * tile + Math.cos(d) * tile * 0.26, ay * tile + Math.sin(d) * tile * 0.26)
  ctx.lineTo(ax * tile + Math.cos(d + 2.4) * tile * 0.1, ay * tile + Math.sin(d + 2.4) * tile * 0.1)
  ctx.lineTo(ax * tile + Math.cos(d - 2.4) * tile * 0.1, ay * tile + Math.sin(d - 2.4) * tile * 0.1)
  ctx.closePath()
  ctx.fill()

  // 被看见、全馆警报：屏幕边缘发红。
  if (seen || alarmOn(g)) {
    const pulse = 0.35 + 0.25 * Math.sin(now / 120)
    const eg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.7)
    eg.addColorStop(0, 'rgba(255,40,20,0)')
    eg.addColorStop(1, `rgba(255,40,20,${seen ? pulse : pulse * 0.6})`)
    ctx.fillStyle = eg
    ctx.fillRect(0, 0, W, H)
  }

  // 扫描线
  ctx.fillStyle = 'rgba(0,0,0,0.18)'
  for (let y = 0; y < H; y += 3) ctx.fillRect(0, y, W, 1)
  ctx.restore()
}

// 黑客终端里的网络拓扑图：整张平面图和设备编号，但没有特工的位置。
export function drawSchematic(ctx: CanvasRenderingContext2D, g: Game, tile: number) {
  const W = COLS * tile
  const H = ROWS * tile
  ctx.clearRect(0, 0, W, H)
  ctx.fillStyle = '#0c0a04'
  ctx.fillRect(0, 0, W, H)
  ctx.strokeStyle = 'rgba(255,176,0,0.5)'
  ctx.lineWidth = 1
  ctx.beginPath()
  for (let ty = 0; ty < ROWS; ty++) {
    for (let tx = 0; tx < COLS; tx++) {
      if (!isWall(tx, ty)) continue
      const x = tx * tile
      const y = ty * tile
      if (ty > 0 && !isWall(tx, ty - 1)) (ctx.moveTo(x, y), ctx.lineTo(x + tile, y))
      if (ty < ROWS - 1 && !isWall(tx, ty + 1)) (ctx.moveTo(x, y + tile), ctx.lineTo(x + tile, y + tile))
      if (tx > 0 && !isWall(tx - 1, ty)) (ctx.moveTo(x, y), ctx.lineTo(x, y + tile))
      if (tx < COLS - 1 && !isWall(tx + 1, ty)) (ctx.moveTo(x + tile, y), ctx.lineTo(x + tile, y + tile))
    }
  }
  ctx.stroke()
  ctx.font = `${Math.max(9, tile * 0.9)}px ui-monospace, Menlo, monospace`
  ctx.textBaseline = 'middle'
  const label = (text: string, x: number, y: number, color: string, alignRight = false) => {
    ctx.fillStyle = color
    ctx.textAlign = alignRight ? 'right' : 'left'
    ctx.fillText(text, x, y)
  }
  for (const cam of CAMERAS) {
    const off = cam.id === 'cam_A' && camAOff(g)
    const color = off ? '#9bd16b' : '#ff5a36'
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(cam.x * tile, cam.y * tile, tile * 0.35, 0, Math.PI * 2)
    ctx.fill()
    const right = cam.x > COLS / 2
    label(cam.id, cam.x * tile + (right ? -tile * 0.6 : tile * 0.6), cam.y * tile - tile * 0.6, color, right)
  }
  const open = doorBOpen(g)
  ctx.fillStyle = open ? '#9bd16b' : '#ff5a36'
  ctx.fillRect(LASER.x * tile, LASER.y * tile + tile * 0.35, tile, tile * 0.3)
  label('door_B', LASER.x * tile - tile * 0.3, LASER.y * tile + tile * 0.5, open ? '#9bd16b' : '#ff5a36', true)
  ctx.fillStyle = '#9bd16b'
  ctx.fillRect(GOAL.x * tile - tile * 0.3, GOAL.y * tile - tile * 0.3, tile * 0.6, tile * 0.6)
  label('数据终端', GOAL.x * tile - tile * 0.7, GOAL.y * tile, '#9bd16b', true)
}

export { MAP }
