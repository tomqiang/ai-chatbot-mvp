import test from 'node:test'
import assert from 'node:assert/strict'
import {
  choices,
  furnish,
  goods,
  initial,
  newRoom,
  perDay,
  settings,
  welcome,
  ActionError,
} from '../features/cottage/model'

test('every new home is independent and starts with a complete free layout', () => {
  const home = newRoom()
  for (const slot of settings) {
    assert.ok(home.owned.includes(initial[slot]))
    assert.ok(choices[slot].some((item) => item === initial[slot]))
    for (const id of choices[slot]) assert.ok(goods[id][1] >= 0)
  }
  home.layout.left = 'none'
  assert.equal(newRoom().layout.left, 'fern')
})

test('both residents can reuse the same purchase, only the buyer pays', () => {
  const room = newRoom(),
    a = { spent: 0 },
    b = { spent: 0 }
  furnish(room, a, 0, 'left', 'pine')
  furnish(room, a, 0, 'left', 'fern')
  furnish(room, b, 0, 'right', 'pine')
  assert.equal(a.spent, goods.pine[1])
  assert.equal(b.spent, 0)
  assert.equal(room.owned.filter((x) => x === 'pine').length, 1)
  assert.equal(room.layout.right, 'pine')
})

test('only valid purchases within the earned balance can change the room', () => {
  const room = newRoom(),
    wallet = { spent: welcome }
  assert.throws(() => furnish(room, wallet, 10, 'rug', 'rose'), ActionError)
  assert.throws(() => furnish(room, wallet, 1, 'rug', 'berry'), ActionError)
  assert.deepEqual(room, newRoom())
  assert.equal(wallet.spent, welcome)
  furnish(room, wallet, 2, 'rug', 'berry')
  assert.equal(wallet.spent, welcome + perDay * 2)
  furnish(room, wallet, 0, 'rug', 'honey')
  furnish(room, wallet, 0, 'rug', 'berry')
  assert.equal(room.layout.rug, 'berry')
})
