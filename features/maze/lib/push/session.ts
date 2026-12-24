// 《推墙》的一局：种子加上按顺序做过的动作，就是整盘棋。联机时谁的回合谁说了算。

import type { Link, Msg } from '../link'
import { validBase, type Spec } from '../shell/game'
import { act, legal, newPush, type Action, type PushState } from './rules'

export const KINDS = { quick: { label: '快局 · 2 件', goal: 2 }, std: { label: '标准 · 4 件', goal: 4 }, long: { label: '长局 · 5 件', goal: 5 } }

export function validSpec(v: unknown): v is Spec {
  return validBase(v, 0, Object.keys(KINDS)) && v.kind === 'random'
}

function readAction(v: unknown): Action | null {
  if (!v || typeof v !== 'object') return null
  const m = v as Record<string, unknown>
  if (m.a === 'push') return { a: 'push', slot: Number(m.slot), turns: Number(m.turns) }
  if (m.a === 'twist') return { a: 'twist', at: Number(m.at) }
  if (m.a === 'walk') return { a: 'walk', to: Number(m.to) }
  return m.a === 'skip' ? { a: 'skip' } : null
}

export class PushSession {
  readonly link: Link | null
  spec!: Spec
  state!: PushState
  epoch = 0
  log: Action[] = []
  pending: Action[] = [] // 搭档做了、这边还没播的
  aim: { slot: number; turns: number } | null = null // 搭档正在比划哪一个入口
  limit = true // 一回合 45 秒

  constructor(spec: Spec, link: Link | null, o: { epoch?: number; announce?: boolean } = {}) {
    if (!validSpec(spec)) throw new Error('没有这一局')
    this.link = link
    this.begin(spec, o.epoch ?? 1)
    if (link && o.announce !== false) this.announce()
  }

  get me(): 0 | 1 {
    return this.link?.seat ?? 0
  }
  // 现在是不是这台设备上的人走
  get mine(): boolean {
    return !this.link || this.state.turn === this.link.seat
  }

  private begin(spec: Spec, epoch: number) {
    this.spec = spec
    this.epoch = epoch
    const { diff, seed } = spec as { diff: keyof typeof KINDS; seed: number }
    this.state = newPush(seed, KINDS[diff].goal)
    this.log = []
    this.pending = []
    this.aim = null
  }

  private announce() {
    this.link?.send({ k: 'go', game: 'push', e: this.epoch, spec: this.spec })
  }

  start(spec: Spec) {
    this.begin(spec, this.epoch + 1)
    this.announce()
  }

  sendAll() {
    this.link?.send({ k: 'full', game: 'push', e: this.epoch, spec: this.spec, log: [...this.log, ...this.pending] })
  }

  // 自己做一个动作
  do(a: Action) {
    if (!this.mine || !legal(this.state, a)) return null
    this.link?.send({ k: 'act', e: this.epoch, n: this.log.length, act: a })
    this.log.push(a)
    this.aim = null
    return act(this.state, a)
  }

  // 播搭档的下一个动作
  next(): { a: Action; out: ReturnType<typeof act> } | null {
    const a = this.pending.shift()
    if (!a) return null
    if (!legal(this.state, a)) {
      this.pending = []
      this.link?.send({ k: 'need', e: this.epoch })
      return null
    }
    this.log.push(a)
    this.aim = null
    return { a, out: act(this.state, a) }
  }

  point(slot: number, turns: number) {
    this.link?.fast({ k: 'aim', e: this.epoch, slot, turns })
  }

  receive(m: Msg): boolean {
    if (m.k === 'go' || m.k === 'full') {
      if (m.game !== 'push' || !validSpec(m.spec) || typeof m.e !== 'number') return false
      const newer = m.e > this.epoch || (m.k === 'go' && m.e === this.epoch && this.me === 1)
      const list = Array.isArray(m.log) ? m.log.map(readAction) : []
      if (newer || (m.k === 'full' && m.e === this.epoch && list.length > this.log.length + this.pending.length)) {
        this.begin(m.spec, m.e)
        for (const a of list) {
          if (!a || !legal(this.state, a)) break
          this.log.push(a)
          act(this.state, a)
        }
      }
      return true
    }
    if (m.e !== this.epoch) return true
    if (m.k === 'need') this.sendAll()
    if (m.k === 'act' && m.n === this.log.length + this.pending.length) {
      const a = readAction(m.act)
      if (a) this.pending.push(a)
    }
    if (m.k === 'aim' && !this.mine && Number.isInteger(m.slot) && (m.slot as number) >= 0 && (m.slot as number) < 12 && Number.isInteger(m.turns)) {
      this.aim = { slot: m.slot as number, turns: m.turns as number }
    }
    return true
  }
}
