import test from 'node:test'
import { defaults, fits, zones } from '../features/cottage/placement'
import assert from 'node:assert/strict'
import {
  decor,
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

test('a legacy home keeps its living room, with independent decor in each new room', () => {
  const home = newRoom()
  const wallet = { spent: 0 }
  furnish(home, wallet, 10, 'wall', 'rose')
  for (const zone of zones) assert.ok(fits(zone, decor(home, zone), defaults(zone)))
  furnish(home, wallet, 10, 'wall', 'mint', 'study')
  assert.equal(decor(home, 'living').wall, 'rose')
  assert.equal(decor(home, 'study').wall, 'mint')
  assert.equal(decor(home, 'bedroom').wall, 'blush')
  furnish(home, wallet, 10, 'wall', 'mint', 'bedroom')
  assert.equal(wallet.spent, goods.rose[1] + goods.mint[1])
})

test('reject furniture outside the room, through residents, in other objects or behind the fireplace', () => {
  const p = defaults('living')
  for (const pos of [
    { x: 4, z: 2 },
    { x: 0, z: 0 },
    { x: -2.65, z: 2.66 },
    { x: 0.68, z: -2.87 },
  ]) {
    assert.equal(fits('living', initial, { ...p, tea: { ...pos, turn: 0 } }), false)
  }
  assert.ok(fits('living', initial, { ...p, tea: { x: 2.4, z: 2.4, turn: 1 } }))
  assert.ok(fits('living', initial, { ...p, rug: { x: 0, z: 0, turn: 1 } }))
})
