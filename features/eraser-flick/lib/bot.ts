// 电脑对手：试很多种弹法，在脑子里弹一遍，挑结果最好的，再抖一下手。
// 没有搭档的时候练手用，也用来检查规则公不公平。

import { act, left, settle, SIZES, type Action, type Game, type Side, type Size } from './game'

export type Level = 'easy' | 'normal' | 'hard'
const TRIES = { easy: 10, normal: 34, hard: 90 }
const SHAKE = { easy: 0.11, normal: 0.05, hard: 0.02 }

function worth(g: Game, side: Side): number {
  const foe = (1 - side) as Side
  let v = (left(g, side) - left(g, foe)) * 100
  // 自己离桌边远一点好，对方近一点好
  for (const b of g.world.bodies) {
    if (b.out || b.side < 0) continue
    const room = Math.min(g.world.desk.x - Math.abs(b.x), g.world.desk.y - Math.abs(b.y), 120)
    v += (b.side === side ? 1 : -1) * room * 0.12
  }
  return v
}

export function think(g: Game, side: Side, level: Level, rnd: () => number = Math.random): Action {
  const mine = g.world.bodies.filter((b) => b.side === side && !b.out)
  const foes = g.world.bodies.filter((b) => b.side === 1 - side && !b.out)
  let best: { a: Action; v: number } | null = null
  for (let i = 0; i < TRIES[level]; i++) {
    const me = mine[Math.floor(rnd() * mine.length)]
    const to = foes[Math.floor(rnd() * foes.length)]
    if (!me || !to) break
    const dx = to.x - me.x + (rnd() - 0.5) * 60
    const dy = to.y - me.y + (rnd() - 0.5) * 60
    const far = Math.sqrt(dx * dx + dy * dy) || 1
    const reach = 960 * (1120 / 2600) // 挑弹满力能飞多远
    const hop = g.hops[side] > 0 && far < reach && rnd() < 0.5
    const need = hop ? far / reach : Math.sqrt(2 * 900 * me.grip * far) / SIZES[me.kind as Size].speed + 0.12 + rnd() * 0.5
    const k = Math.max(0.08, Math.min(1, need)) * 1000
    const a: Action = { t: 'flick', id: me.id, dx: Math.trunc((dx / far) * k), dy: Math.trunc((dy / far) * k), hop }
    const after = act(g, a, side)
    if (after === g) continue
    const v = worth(settle(after), side)
    if (!best || v > best.v) best = { a, v }
  }
  if (!best || best.a.t !== 'flick') return { t: 'skip' }
  const s = SHAKE[level]
  const turn = (rnd() + rnd() - 1) * s * 1.4
  const force = 1 + (rnd() + rnd() - 1) * s * 1.6
  let dx = (best.a.dx - best.a.dy * turn) * force
  let dy = (best.a.dy + best.a.dx * turn) * force
  const len = Math.sqrt(dx * dx + dy * dy)
  if (len > 1000) {
    dx *= 1000 / len
    dy *= 1000 / len
  }
  return { ...best.a, dx: Math.trunc(dx), dy: Math.trunc(dy) }
}
