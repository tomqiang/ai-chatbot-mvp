// 竖着拿手机时，把地图沿对角线翻过来画：长边对长边，每一格大一半。
// 只有画面翻了，规则和联机用的还是原来那张图。

import type { Dir, Pair } from '../types'
import type { Level } from './level'
import type { Borrow } from './rules'

export const flipDir = (d: Dir) => (3 - d) as Dir
export const flipAt = (at: number, w: number, h: number) => (at % w) * h + ((at / w) | 0)

const cache = new WeakMap<Level, Level>()

export function flipLevel(l: Level): Level {
  const hit = cache.get(l)
  if (hit) return hit
  const f = (at: number) => flipAt(at, l.w, l.h)
  const cells = new Array<string>(l.cells.length)
  l.cells.forEach((ch, i) => (cells[f(i)] = ch))
  const out: Level = {
    ...l,
    w: l.h,
    h: l.w,
    cells,
    start: [f(l.start[0]), f(l.start[1])],
    exit: [f(l.exit[0]), f(l.exit[1])],
    stars: l.stars.map((s) => ({ ...s, at: f(s.at) })),
    plates: l.plates.map((p) => ({ ...p, at: f(p.at) })),
    gates: l.gates.map((p) => ({ ...p, at: f(p.at) })),
  }
  cache.set(l, out)
  return out
}

// 只给画面看的一份，不能拿去走。
export function flipGame(g: Borrow): Borrow {
  const { w, h } = g.level
  const two = (p: Pair<number>): Pair<number> => [flipAt(p[0], w, h), flipAt(p[1], w, h)]
  return {
    ...g,
    level: flipLevel(g.level),
    pos: two(g.pos),
    from: two(g.from),
    face: [flipDir(g.face[0]), flipDir(g.face[1])],
    ping: g.ping.map((p) => p && { ...p, at: flipAt(p.at, w, h) }) as Borrow['ping'],
    bump: g.bump.map((b) => b && { ...b, dir: flipDir(b.dir) }) as Borrow['bump'],
    hint: g.hint.map((m) => ({ who: m.who, dir: flipDir(m.dir) })),
    route: g.route.map((r) => r.map((at) => flipAt(at, w, h))) as Borrow['route'],
  }
}
