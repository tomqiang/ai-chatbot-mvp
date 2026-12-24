// 两台设备：潜入者那台是主机，跑整局 step()；黑客那台只看快照、发话术和标路。
// 快照分两份：会一直变的每 0.1 秒发一次（丢了无所谓），大的和不能丢的（对话、情报内容、探索过的地方）变了才发。

import type { Game } from './game'

type Heavy = Pick<Game, 'chat' | 'secrets' | 'explored' | 'intel'>
export type Quick = Omit<Game, keyof Heavy>

export function quick(g: Game): Quick {
  const { chat: _c, secrets: _s, explored: _e, intel: _i, ...rest } = g
  return rest
}

export function heavy(g: Game): Heavy {
  return { chat: g.chat, secrets: g.secrets, explored: g.explored, intel: g.intel }
}

// 黑客这边：收到快照就换上。两张快照之间 t 自己往前走，倒计时和摄像头才不会一顿一顿的，
// 所以差得不多时留着自己的 t。
export function takeQuick(g: Game, s: unknown): boolean {
  const q = s as Quick | null
  if (!q || typeof q.t !== 'number' || !q.agent || !q.aegis || !q.challenge || !Array.isArray(q.toasts)) return false
  const t = Math.abs(g.t - q.t) < 0.3 && q.status === 'playing' ? Math.max(g.t, q.t) : q.t
  Object.assign(g, q, { t })
  return true
}

export function takeHeavy(g: Game, s: unknown): boolean {
  const h = s as Heavy | null
  if (!h || !Array.isArray(h.chat) || !h.secrets || !Array.isArray(h.explored) || !h.intel) return false
  Object.assign(g, { chat: h.chat, secrets: h.secrets, explored: h.explored, intel: h.intel })
  return true
}
