// 走路、碰撞和「听声找」挑词：不碰画面，方便测试。

export interface Solid {
  x: number
  z: number
  r: number
}

export const START = { x: 0.3, z: 1.6 }
const NORTH = 2.9 // 车站出口
const ARCH = -40
const TORII = -47.3 // 台阶前面
const BODY = 0.28

// 走到哪里为止：街上、桥洞、鸟居各有各的宽度，路上的东西绕过去
export function keepInside(x: number, z: number, solids: readonly Solid[]): { x: number; z: number } {
  for (const s of solids) {
    const dx = x - s.x
    const dz = z - s.z
    const d = Math.hypot(dx, dz)
    const need = s.r + BODY
    if (d >= need) continue
    if (d < 1e-4) x += need * (s.x > 0 ? -1 : 1)
    else {
      x = s.x + (dx / d) * need
      z = s.z + (dz / d) * need
    }
  }
  z = Math.min(NORTH, Math.max(TORII, z))
  const half = z > ARCH ? 2.05 : z > -45.4 ? 1.95 : 0.95
  return { x: Math.min(half, Math.max(-half, x)), z }
}

// 看一样东西时站在哪：街对面一点、正对着它
export function viewpoint(x: number, y: number, z: number): { x: number; z: number } {
  const back = y > 4 ? 4.2 : y > 2.6 ? 3.6 : 2.7
  if (Math.abs(x) < 1.2) return { x, z: z + back }
  const side = Math.sign(x)
  return { x: Math.max(-1.6, Math.min(1.6, x - side * back)), z: z + 0.9 }
}

export const ROUND = 5

// 先挑听过的，不够再用没听过的补上（猫会带路）。同一局不重复。
export function pickTargets(words: readonly string[], heard: ReadonlySet<string>, last: readonly string[], random: () => number = Math.random): string[] {
  const shuffle = (list: string[]) => {
    const out = [...list]
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1))
      ;[out[i], out[j]] = [out[j], out[i]]
    }
    return out
  }
  const all = Array.from(new Set(words))
  const recent = new Set(last)
  const score = (w: string) => (heard.has(w) ? 0 : 2) + (recent.has(w) ? 1 : 0)
  return shuffle(all)
    .sort((a, b) => score(a) - score(b))
    .slice(0, ROUND)
}
