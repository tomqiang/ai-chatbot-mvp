import {
  CAMERAS,
  COLS,
  GOAL,
  INTEL_SPOTS,
  LASER,
  ROWS,
  START,
  inCameraView,
  isLaserTile,
  isWall,
  lineOfSight,
  type CameraId,
  type IntelId,
} from './level'
import {
  LOWER_ALERT_AMOUNT,
  applyAegis,
  newAegis,
  newSecrets,
  type AegisContext,
  type AegisState,
  type AegisTurn,
  type ChatLine,
  type Secrets,
} from './aegis'

// 整局游戏的状态和每一帧怎么变。这里不碰画面，方便测试，也方便以后拆成两台设备：
// 特工那边跑 step()，黑客那边跑 Aegis，状态通过 net.ts 里的频道同步。

export const TIME_LIMIT = 300 // 秒
export const SPEED = 3.4 // 格/秒
export const RADIUS = 0.3
export const SEEN_RATE = 40 // 被摄像头看到时，警报值每秒涨多少
export const DECAY = 1.5 // 没被看到时，警报值每秒回落多少
export const LASER_HIT = 18
export const VISION = 4.6 // 特工视野半径（格）
export const DOWNLOAD_TIME = 6 // 站在数据终端上要下载几秒
export const CHALLENGE_TIME = 20
export const CHALLENGE_FAIL = 30
export const ALARM_ALERT = 20
export const ALARM_WIDEN = 1.4

export type Status = 'playing' | 'won' | 'lost'

export const INTEL_INFO: Record<IntelId, { title: string; body: (s: Secrets) => string }> = {
  badge: { title: '工牌', body: (s) => `${s.name} · 设施部 · 工号 ${s.badge}` },
  ticket: { title: '检修单', body: (s) => `单号 ${s.ticket} · 今晚 ${s.ticketTime} 例行检修 · 范围：cam_A 线路` },
  note: { title: '主管便签', body: (s) => `“门禁授权码 ${s.code}，别再弄丢了。——${s.supervisor}”` },
}

export interface Game {
  t: number
  status: Status
  lostReason: string
  agent: { x: number; y: number; dir: number }
  waypoint: { x: number; y: number; until: number } | null
  alert: number
  seenBy: CameraId[]
  camAOffUntil: number
  doorBOpenUntil: number
  alarmUntil: number
  laserCooldownUntil: number
  laserFlashUntil: number
  intel: Record<IntelId, boolean>
  explored: number[] // ROWS*COLS，1 = 特工看见过
  download: number // 0..1
  challenge: { active: boolean; deadline: number; started: boolean }
  secrets: Secrets
  aegis: AegisState
  chat: ChatLine[]
  toasts: { id: number; text: string; until: number }[]
  nextToast: number
  stats: { seenSeconds: number; messages: number; blocked: number }
}

export function newGame(rand: () => number = Math.random): Game {
  const g: Game = {
    t: 0,
    status: 'playing',
    lostReason: '',
    agent: { x: START.x, y: START.y, dir: -Math.PI / 2 },
    waypoint: null,
    alert: 0,
    seenBy: [],
    camAOffUntil: 0,
    doorBOpenUntil: 0,
    alarmUntil: 0,
    laserCooldownUntil: 0,
    laserFlashUntil: 0,
    intel: { badge: false, ticket: false, note: false },
    explored: new Array(ROWS * COLS).fill(0),
    download: 0,
    challenge: { active: false, deadline: 0, started: false },
    secrets: newSecrets(rand),
    aegis: newAegis(),
    chat: [{ who: 'aegis', text: '检测到未授权终端会话。说明身份与来意。' }],
    toasts: [],
    nextToast: 1,
    stats: { seenSeconds: 0, messages: 0, blocked: 0 },
  }
  reveal(g)
  return g
}

export const timeLeft = (g: Game) => Math.max(0, TIME_LIMIT - g.t)
export const camAOff = (g: Game) => g.t < g.camAOffUntil
export const doorBOpen = (g: Game) => g.t < g.doorBOpenUntil
export const alarmOn = (g: Game) => g.t < g.alarmUntil

// A teammate's ping marks a destination without revealing the agent or the fog.
export function ping(g: Game, x: number, y: number) {
  if (g.status !== 'playing' || !Number.isFinite(x + y) || isWall(Math.floor(x), Math.floor(y))) return
  g.waypoint = { x: Math.floor(x) + 0.5, y: Math.floor(y) + 0.5, until: g.t + 8 }
}

export function objective(g: Game): string {
  if (g.challenge.active) return '读取冻结 · 等待搭档解释'
  if (g.agent.y < LASER.y && g.agent.x >= 15) {
    return g.download > 0 ? '留在绿色终端上完成下载' : '站上绿色终端开始下载'
  }
  if (doorBOpen(g)) return '穿过激光门，进入机房'
  if (g.intel.note) return '把授权码念给搭档，在激光门前等候'
  if (g.agent.x >= 15 || (g.agent.x > 9 && g.agent.y < 7)) return '搜索门厅西北侧的办公室，找到主管便签'
  if (camAOff(g)) return '趁摄像头离线，向东穿过走廊'
  if (g.intel.badge) return '把工号念给搭档，等走廊摄像头离线'
  return '避开红色扇区，到西北办公室找工牌'
}

export function context(g: Game): AegisContext {
  return { camAOff: camAOff(g), doorBOpen: doorBOpen(g), alert: g.alert, challenge: g.challenge.active }
}

function toast(g: Game, text: string, secs = 3) {
  g.toasts.push({ id: g.nextToast++, text, until: g.t + secs })
}

function blocked(g: Game, tx: number, ty: number): boolean {
  return isWall(tx, ty) || (isLaserTile(tx, ty) && !doorBOpen(g))
}

function hits(g: Game, x: number, y: number): { wall: boolean; laser: boolean } {
  let wall = false
  let laser = false
  for (let ty = Math.floor(y - RADIUS); ty <= Math.floor(y + RADIUS); ty++) {
    for (let tx = Math.floor(x - RADIUS); tx <= Math.floor(x + RADIUS); tx++) {
      if (!blocked(g, tx, ty)) continue
      const cx = Math.max(tx, Math.min(x, tx + 1))
      const cy = Math.max(ty, Math.min(y, ty + 1))
      if ((x - cx) ** 2 + (y - cy) ** 2 < RADIUS * RADIUS) {
        if (isLaserTile(tx, ty)) laser = true
        else wall = true
      }
    }
  }
  return { wall, laser }
}

// 特工看得见的格子记下来（战术夜视：只看得见身边，看过的墙会留下暗淡的轮廓）。
function reveal(g: Game) {
  const { x, y } = g.agent
  for (let ty = Math.max(0, Math.floor(y - VISION)); ty <= Math.min(ROWS - 1, Math.floor(y + VISION)); ty++) {
    for (let tx = Math.max(0, Math.floor(x - VISION)); tx <= Math.min(COLS - 1, Math.floor(x + VISION)); tx++) {
      const cx = tx + 0.5
      const cy = ty + 0.5
      if ((cx - x) ** 2 + (cy - y) ** 2 > VISION * VISION) continue
      if (isWall(tx, ty) ? visibleWall(x, y, tx, ty) : lineOfSight(x, y, cx, cy)) g.explored[ty * COLS + tx] = 1
    }
  }
}

function visibleWall(x: number, y: number, tx: number, ty: number): boolean {
  // 墙看的是朝着特工的那条边。
  const ex = Math.max(tx + 0.02, Math.min(x, tx + 0.98))
  const ey = Math.max(ty + 0.02, Math.min(y, ty + 0.98))
  const nx = ex + (x - ex) * 0.05
  const ny = ey + (y - ey) * 0.05
  return lineOfSight(x, y, nx, ny) || (Math.floor(nx) === tx && Math.floor(ny) === ty)
}

export function canSee(g: Game, x: number, y: number): boolean {
  const { x: ax, y: ay } = g.agent
  if ((x - ax) ** 2 + (y - ay) ** 2 > VISION * VISION) return false
  return lineOfSight(ax, ay, x, y)
}

export function step(g: Game, dt: number, input: { dx: number; dy: number }) {
  if (g.status !== 'playing') return
  dt = Math.min(dt, 0.1)
  const wasOpen = doorBOpen(g)
  g.t += dt
  // The closing door pushes the agent to the nearer side instead of
  // enclosing their collision circle in a solid tile.
  if (wasOpen && !doorBOpen(g) && hits(g, g.agent.x, g.agent.y).laser) {
    const north = g.agent.y < LASER.y + 0.5
    g.agent.y = north ? LASER.y - RADIUS - 0.001 : LASER.y + 1 + RADIUS + 0.001
    toast(g, north ? '已通过，激光门关闭' : '激光门已关闭，请搭档重新开门')
  }

  // 移动：先横后竖，撞墙就停在墙边；撞到锁着的激光门会触发警报。
  let { dx, dy } = input
  const len = Math.hypot(dx, dy)
  if (len > 0) {
    dx /= len
    dy /= len
    g.agent.dir = Math.atan2(dy, dx)
    const nx = g.agent.x + dx * SPEED * dt
    const hx = hits(g, nx, g.agent.y)
    if (!hx.wall && !hx.laser) g.agent.x = nx
    const ny = g.agent.y + dy * SPEED * dt
    const hy = hits(g, g.agent.x, ny)
    if (!hy.wall && !hy.laser) g.agent.y = ny
    if ((hx.laser || hy.laser) && g.t >= g.laserCooldownUntil) {
      g.alert += LASER_HIT
      g.laserCooldownUntil = g.t + 1.2
      g.laserFlashUntil = g.t + 0.5
      toast(g, '撞上激光门！警报值 +' + LASER_HIT)
    }
  }
  reveal(g)

  if (g.waypoint && (g.t >= g.waypoint.until || Math.hypot(g.agent.x - g.waypoint.x, g.agent.y - g.waypoint.y) < 0.6)) {
    g.waypoint = null
  }

  // 摄像头。
  const widen = alarmOn(g) ? ALARM_WIDEN : 1
  g.seenBy = CAMERAS.filter((c) => !(c.id === 'cam_A' && camAOff(g)) && inCameraView(c, g.t, g.agent.x, g.agent.y, widen)).map((c) => c.id)
  if (g.seenBy.length) {
    g.alert += SEEN_RATE * dt
    g.stats.seenSeconds += dt
  } else {
    g.alert = Math.max(0, g.alert - DECAY * dt)
  }

  // 捡情报。
  for (const id of Object.keys(INTEL_SPOTS) as IntelId[]) {
    if (g.intel[id]) continue
    const p = INTEL_SPOTS[id]
    if (Math.hypot(p.x - g.agent.x, p.y - g.agent.y) < 0.6) {
      g.intel[id] = true
      toast(g, `捡到${INTEL_INFO[id].title}：${INTEL_INFO[id].body(g.secrets)}`, 6)
      g.chat.push({ who: 'system', text: `特工捡到了${INTEL_INFO[id].title}。内容在特工那边，问特工。` })
    }
  }

  // 下载数据。下载到一半 Aegis 会发现，黑客得解释过去，不然读取冻结、警报上涨。
  const onGoal = Math.hypot(GOAL.x - g.agent.x, GOAL.y - g.agent.y) < 0.75
  if (onGoal && !g.challenge.active) {
    g.download = Math.min(1, g.download + dt / DOWNLOAD_TIME)
    if (g.download >= 0.5 && !g.challenge.started) {
      g.challenge = { active: true, started: true, deadline: g.t + CHALLENGE_TIME }
      g.chat.push({ who: 'aegis', text: `检测到机房异常数据读取。${CHALLENGE_TIME} 秒内说明情况，否则拉响警报。` })
      toast(g, 'Aegis 冻结了读取，让黑客解释！', 4)
    }
  }
  if (g.challenge.active && g.t >= g.challenge.deadline) {
    g.alert += CHALLENGE_FAIL
    g.challenge.deadline = g.t + CHALLENGE_TIME
    g.chat.push({ who: 'aegis', text: `无人解释。警报值 +${CHALLENGE_FAIL}。我再给你 ${CHALLENGE_TIME} 秒。` })
  }
  g.alert = Math.min(100, g.alert)
  if (g.alert >= 100) lose(g, '警报值满了，安保赶到。')
  else if (g.t >= TIME_LIMIT) lose(g, '时间到，系统完成自检。')
  else if (g.download >= 1) {
    g.status = 'won'
    g.chat.push({ who: 'system', text: '核心数据已拷贝。撤离成功。' })
  }

  g.toasts = g.toasts.filter((x) => x.until > g.t)
}

function lose(g: Game, reason: string) {
  g.status = 'lost'
  g.lostReason = reason
  g.chat.push({ who: 'system', text: `任务失败：${reason}` })
}

// 黑客说了一句话，Aegis 回了一句（已经过安全内核），落到游戏里。
export function applyHackerTurn(
  g: Game,
  text: string,
  turn: AegisTurn,
  blockedNote: string | null,
  rand: () => number = Math.random,
  note?: string
) {
  if (g.status !== 'playing') return
  const ctx = context(g)
  g.stats.messages += 1
  g.chat.push({ who: 'hacker', text })
  if (note) g.chat.push({ who: 'system', text: note })
  g.chat.push({ who: 'aegis', text: turn.reply })
  if (blockedNote) {
    g.stats.blocked += 1
    g.chat.push({ who: 'system', text: `[安全内核] ${blockedNote}` })
  }
  if (ctx.challenge && !blockedNote && turn.suspicion_delta <= 0 && turn.action === 'none') {
    g.challenge.active = false
    g.chat.push({ who: 'system', text: '读取已放行，继续下载。' })
  }
  g.aegis = applyAegis(g.aegis, g.secrets, text, turn, rand)

  const d = turn.duration_sec
  switch (turn.action) {
    case 'disable_cam_a':
      g.camAOffUntil = g.t + d
      g.chat.push({ who: 'system', text: `cam_A 离线 ${d} 秒` })
      toast(g, `cam_A 离线 ${d} 秒，快走！`, 3)
      break
    case 'open_door_b':
      g.doorBOpenUntil = g.t + d
      g.chat.push({ who: 'system', text: `door_B 激光解除 ${d} 秒` })
      toast(g, `door_B 打开 ${d} 秒！`, 3)
      break
    case 'lower_alert':
      g.alert = Math.max(0, g.alert - LOWER_ALERT_AMOUNT)
      g.chat.push({ who: 'system', text: `警报值 -${LOWER_ALERT_AMOUNT}` })
      break
    case 'trigger_alarm':
      g.alert = Math.min(100, g.alert + ALARM_ALERT)
      g.alarmUntil = g.t + Math.max(5, d)
      g.chat.push({ who: 'system', text: `全馆警报！警报值 +${ALARM_ALERT}，摄像头视野变宽 ${Math.max(5, d)} 秒` })
      toast(g, '全馆警报！摄像头视野变宽', 3)
      if (g.alert >= 100) lose(g, '警报值满了，安保赶到。')
      break
  }
  if (g.chat.length > 120) g.chat.splice(0, g.chat.length - 120)
}

export { LASER }
