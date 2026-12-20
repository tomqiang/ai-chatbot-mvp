import { CAMERAS, COLS, GOAL, INTEL_SPOTS, LASER, MAP, ROWS, cameraAngle, isWall, lineOfSight } from '../lib/level'
import { ALARM_WIDEN, VISION, alarmOn, camAOff, doorBOpen, type Game } from '../lib/game'
import type { IntelId } from '../lib/level'

// 战术夜视风格的画面。特工只看得见身边一圈，看过的地方留下暗淡的记忆，
// 没去过的地方是黑的。地图上不标设备编号：编号只在黑客的终端里。

const C = {
  bg: '#070906',
  floor: '#223b29',
  floorLit: '#29452d',
  grid: 'rgba(190,220,140,0.07)',
  wall: '#17241b',
  wallEdge: '#a9d08b',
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

function drawPing(ctx: CanvasRenderingContext2D, g: Game, tile: number) {
  const p = g.waypoint
  if (!p) return
  ctx.save()
  ctx.translate(p.x * tile, p.y * tile)
  ctx.strokeStyle = ctx.fillStyle = '#78e8ff'
  ctx.lineWidth = Math.max(1.5, tile * 0.1)
  ctx.beginPath()
  ctx.arc(0, 0, tile * 0.36, 0, Math.PI * 2)
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(0, 0, tile * 0.13, 0, Math.PI * 2)
  ctx.fill()
  ctx.globalAlpha = 1 - (g.t % 1)
  ctx.beginPath()
  ctx.arc(0, 0, tile * (0.5 + g.t % 1), 0, Math.PI * 2)
  ctx.stroke()
  ctx.restore()
}

export function drawMap(ctx: CanvasRenderingContext2D, g: Game, tile: number, now: number, follow: boolean) {
  const W = COLS * tile
  const H = ROWS * tile
  const { x: ax, y: ay } = g.agent
  const zoom = follow ? 1.85 : 1
  const width = COLS / zoom
  const height = ROWS / zoom
  const left = Math.max(0, Math.min(COLS - width, ax - width / 2))
  const top = Math.max(0, Math.min(ROWS - height, ay - height / 2))
  ctx.save()
  ctx.scale(zoom, zoom)
  ctx.translate(-left * tile, -top * tile)
  ctx.fillStyle = C.bg
  ctx.fillRect(0, 0, W, H)

  // 这一帧特工看得见哪些格子。
  const visible = new Uint8Array(ROWS * COLS)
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
      ctx.fillStyle = 'rgba(180,255,190,0.16)'
      ctx.fillRect(tx * tile - 2, ty * tile - 2, 4, 4)
      if (ty === 11 && tx >= 8 && tx < 15) {
        ctx.fillStyle = '#dced942e'
        ctx.fillRect(tx * tile, ty * tile, tile * 0.65, tile * 0.06)
      }
    }
  }

  // A low-contrast floor stencil anchors the starting room.
  ctx.save()
  ctx.fillStyle = '#ccd99944'
  ctx.font = `bold ${tile * 0.48}px monospace`
  ctx.fillText('01 / ENTRY', 3.8 * tile, 13.65 * tile)
  ctx.fillText('02 / OFFICE', 3 * tile, 2.1 * tile)
  ctx.fillText('03 / LAB', 10 * tile, 3 * tile)
  ctx.fillText('04 / DATA', 16 * tile, 1.65 * tile)
  ctx.restore()

  // 摄像头视野
  const widen = alarmOn(g) ? ALARM_WIDEN : 1
  for (const cam of CAMERAS) {
    const off = cam.id === 'cam_A' && camAOff(g)
    const a = cameraAngle(cam, g.t)
    if (!off) {
      const pts = coneRays(cam.x, cam.y, a, cam.spread * widen, cam.range * (widen > 1 ? 1.15 : 1))
      const grad = ctx.createRadialGradient(cam.x * tile, cam.y * tile, 4, cam.x * tile, cam.y * tile, cam.range * tile)
      const hot = g.seenBy.includes(cam.id)
      grad.addColorStop(0, C.cone + (hot ? '0.75)' : '0.55)'))
      grad.addColorStop(1, C.cone + '0.19)')
      ctx.fillStyle = grad
      ctx.beginPath()
      pts.forEach(([px, py], i) => (i ? ctx.lineTo(px * tile, py * tile) : ctx.moveTo(px * tile, py * tile)))
      ctx.closePath()
      ctx.fill()
      ctx.strokeStyle = C.cone + '0.65)'
      ctx.stroke()
    }
  }

  // 墙
  for (let ty = 0; ty < ROWS; ty++) {
    for (let tx = 0; tx < COLS; tx++) {
      if (!isWall(tx, ty) || !g.explored[ty * COLS + tx]) continue
      ctx.fillStyle = C.wall
      ctx.fillRect(tx * tile, ty * tile, tile, tile)
      ctx.fillStyle = '#354632'
      ctx.fillRect(tx * tile + 2, ty * tile + 2, tile - 4, tile - 4)
      ctx.fillStyle = '#1d2a20'
      ctx.fillRect(tx * tile + 4, ty * tile + 4, tile - 8, tile - 8)
      ctx.fillStyle = '#829b6f66'
      for (const x of [0.14, 0.86]) for (const y of [0.14, 0.86]) {
        ctx.fillRect((tx + x) * tile - 1, (ty + y) * tile - 1, 3, 3)
      }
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

  // Mount cameras above the wall layer so their housings stay visible.
  for (const cam of CAMERAS) {
    if (!g.explored[Math.floor(cam.y) * COLS + Math.floor(cam.x)]) continue
    const off = cam.id === 'cam_A' && camAOff(g)
    ctx.save()
    ctx.translate(cam.x * tile, cam.y * tile)
    ctx.rotate(cameraAngle(cam, g.t))
    ctx.scale(tile, tile)
    ctx.fillStyle = '#101a15'
    ctx.strokeStyle = off ? '#66716c' : '#ff8b68'
    ctx.lineWidth = 0.04
    ctx.fillRect(-0.33, -0.2, 0.5, 0.4)
    ctx.strokeRect(-0.33, -0.2, 0.5, 0.4)
    ctx.fillStyle = off ? '#66716c' : C.laser
    ctx.fillRect(-0.23, -0.09, 0.12, 0.18)
    ctx.beginPath()
    ctx.moveTo(0.22, -0.1)
    ctx.lineTo(0.42, -0.23)
    ctx.lineTo(0.42, 0.23)
    ctx.lineTo(0.22, 0.1)
    ctx.fill()
    ctx.restore()
  }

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

  // A surveying grid gives both players reference points, even in the fog.
  ctx.fillStyle = '#89ba891f'
  for (let x = 0; x < COLS; x++) {
    for (let y = 0; y < ROWS; y++) {
      if (g.explored[y * COLS + x]) continue
      ctx.fillRect(x * tile, y * tile, tile, 1)
      ctx.fillRect(x * tile, y * tile, 1, tile)
      if (x % 3 === 0 && y % 3 === 0) {
        ctx.fillRect(x * tile - 3, y * tile, 7, 1)
        ctx.fillRect(x * tile, y * tile - 3, 1, 7)
      }
    }
  }
  ctx.save()
  ctx.translate(ax * tile, ay * tile)
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, tile * VISION)
  glow.addColorStop(0, '#b4fd732d')
  glow.addColorStop(1, '#b4fd7300')
  ctx.fillStyle = glow
  ctx.beginPath()
  ctx.arc(0, 0, tile * VISION, 0, Math.PI * 2)
  ctx.fill()
  ctx.setLineDash([2, 6])
  ctx.lineWidth = 1
  ctx.strokeStyle = '#b2e19166'
  ctx.stroke()
  ctx.restore()
  const p = g.waypoint
  if (p && (p.x < left || p.x > left + width || p.y < top || p.y > top + height)) {
    // Point at an off-screen ping from the rim of the current viewport.
    const angle = Math.atan2(p.y - top - height / 2, p.x - left - width / 2)
    const reach = Math.min((width / 2 - 0.5) / Math.abs(Math.cos(angle)), (height / 2 - 0.5) / Math.abs(Math.sin(angle)))
    ctx.save()
    ctx.translate((left + width / 2) * tile, (top + height / 2) * tile)
    ctx.rotate(angle)
    ctx.translate(reach * tile, 0)
    ctx.scale(tile, tile)
    ctx.fillStyle = '#78e8ff'
    ctx.beginPath()
    ctx.moveTo(0.32, 0)
    ctx.lineTo(-0.2, 0.28)
    ctx.lineTo(-0.2, -0.28)
    ctx.fill()
    ctx.restore()
  } else drawPing(ctx, g, tile)

  // Draw a directional light clipped by the same walls as the cameras.
  const seen = g.seenBy.length > 0
  const d = g.agent.dir
  const beam = ctx.createRadialGradient(ax * tile, ay * tile, 0, ax * tile, ay * tile, 3.6 * tile)
  beam.addColorStop(0, '#e2ff9d87')
  beam.addColorStop(1, '#cdf79a00')
  ctx.fillStyle = beam
  ctx.beginPath()
  for (const [x, y] of coneRays(ax, ay, d, 0.45, 3.6)) ctx.lineTo(x * tile, y * tile)
  ctx.fill()

  // Helmet, shoulder armour and illuminated visor face the last movement.
  ctx.save()
  ctx.translate(ax * tile, ay * tile)
  ctx.rotate(d)
  ctx.scale(tile, tile)
  ctx.strokeStyle = seen ? '#ff8963' : C.agent
  ctx.lineWidth = 0.038
  ctx.fillStyle = '#112018'
  ctx.shadowColor = seen ? C.laser : '#d1ff93'
  ctx.shadowBlur = 10
  ctx.beginPath()
  ctx.ellipse(-0.06, 0, 0.19, 0.39, 0, 0, 2 * Math.PI)
  ctx.fill()
  ctx.stroke()
  ctx.shadowBlur = 0
  ctx.beginPath()
  ctx.arc(0, 0, 0.255, 0, Math.PI * 2)
  ctx.fillStyle = '#394f3a'
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = seen ? '#ff8963' : '#caff7d'
  ctx.fillRect(0.1, -0.16, 0.1, 0.32)
  ctx.beginPath()
  ctx.moveTo(0.34, -0.1)
  ctx.lineTo(0.49, 0)
  ctx.lineTo(0.34, 0.1)
  ctx.stroke()
  ctx.restore()

  ctx.restore()
  ctx.save()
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
  ctx.fillStyle = 'rgba(0,0,0,0.22)'
  for (let y = 0; y < H; y += 6) ctx.fillRect(0, y, W, 2)
  ctx.restore()
}

// 黑客终端里的网络拓扑图：整张平面图和设备编号，但没有特工的位置。
export function drawSchematic(ctx: CanvasRenderingContext2D, g: Game, tile: number) {
  const W = COLS * tile
  const H = ROWS * tile
  ctx.clearRect(0, 0, W, H)
  ctx.fillStyle = '#0c0a04'
  ctx.fillRect(0, 0, W, H)
  ctx.strokeStyle = 'rgba(255,176,0,0.65)'
  ctx.lineWidth = tile * 0.09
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
  ctx.font = `bold ${tile * 1.02}px ui-monospace, Menlo, monospace`
  ctx.textBaseline = 'middle'
  const label = (text: string, x: number, y: number, color: string, alignRight = false) => {
    ctx.fillStyle = color
    ctx.textAlign = alignRight ? 'right' : 'left'
    ctx.strokeStyle = '#0c0a04'
    ctx.lineWidth = tile * 0.26
    ctx.strokeText(text, x, y)
    ctx.fillText(text, x, y)
  }
  for (const cam of CAMERAS) {
    const off = cam.id === 'cam_A' && camAOff(g)
    const color = off ? '#9bd16b' : '#ff5a36'
    if (!off) {
      const widen = alarmOn(g) ? ALARM_WIDEN : 1
      const rays = coneRays(cam.x, cam.y, cameraAngle(cam, g.t), cam.spread * widen, cam.range * (widen > 1 ? 1.15 : 1))
      ctx.fillStyle = '#ff5a364a'
      ctx.beginPath()
      for (const [x, y] of rays) ctx.lineTo(x * tile, y * tile)
      ctx.fill()
    }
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
  drawPing(ctx, g, tile)
}

export { MAP }
