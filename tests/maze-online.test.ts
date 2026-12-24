import test from 'node:test'
import assert from 'node:assert/strict'
import type { Link, Msg } from '../features/maze/lib/link'
import { MazeApp } from '../features/maze/lib/shell/app'
import { Progress } from '../features/maze/lib/shell/progress'
import type { Sounds } from '../features/maze/lib/shell/game'

const quiet = new Proxy({ on: false }, { get: (t, k) => (k === 'on' ? t.on : () => {}) }) as unknown as Sounds
const app = () => new MazeApp({ progress: new Progress({ load: () => null, save() {} }), sounds: quiet, today: () => '2026-12-24' })

function room() {
  const box: Msg[][] = [[], []]
  const link = (seat: 0 | 1): Link => ({ seat, mateHere: true, ping: 0, send: (m) => void box[1 - seat].push(JSON.parse(JSON.stringify(m))), fast() {}, take: () => box[seat].splice(0) })
  return { box, link }
}
// 只收消息，不画
const hear = (a: MazeApp) => a.link!.take().forEach((m) => a.receive(m))

test('一个人选关，另一台跟着进；换关、刷新、退出两边都一致', () => {
  const { box, link } = room()
  const a = app()
  let b = app()
  a.connect(link(0))
  b.connect(link(1))
  b.start({ kind: 'level', i: 4 })
  hear(a)
  assert.equal(a.screen, 'play')
  assert.deepEqual(a.current!.spec, { kind: 'level', i: 4 })
  a.start({ kind: 'level', i: 5 })
  hear(b)
  assert.deepEqual(b.current!.spec, { kind: 'level', i: 5 })

  // b 刷新
  b = app()
  box[1].length = 0
  b.connect(link(1))
  a.receive({ k: '@mate', fresh: true })
  hear(b)
  assert.equal(b.screen, 'play')
  assert.deepEqual(b.current!.spec, a.current!.spec)
  assert.equal(b.current!.epoch, a.current!.epoch)

  // a 点「选别的关」，两边都回去；再开一关时，轮次不会倒退
  const old = a.current!.epoch
  ;(a as unknown as { quit(): void }).quit()
  hear(b)
  assert.equal(b.screen, 'levels')
  b.start({ kind: 'random', diff: 'easy', seed: 7 })
  hear(a)
  assert.ok(a.current!.epoch > old)
  assert.deepEqual(a.current!.spec, b.current!.spec)

  // 退出房间回到单机
  a.disconnect()
  assert.equal(a.screen, 'levels')
  assert.equal(a.online, false)
})

test('乱七八糟的消息不会让游戏出错', () => {
  const { link } = room()
  const a = app()
  a.connect(link(0))
  for (const m of [{ k: 'go' }, { k: 'go', game: 'borrow', e: 3, spec: { kind: 'level', i: 99 } }, { k: 'full', game: 'nope', e: 1 }, { k: 'mv', at: 3 }, { k: '@bye' }, { k: 'quit' }] as Msg[]) a.receive(m)
  assert.equal(a.screen, 'home')
  assert.equal(a.current, null)
})
