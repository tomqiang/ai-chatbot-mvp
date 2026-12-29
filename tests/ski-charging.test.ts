import test from 'node:test'
import assert from 'node:assert/strict'
import { backPlan, bandAt, CHARGERS, googleNav, priceText } from '../features/ski/lib/charging'

const outlets = CHARGERS.find((c) => c.id === 'outlets')!
const ta = CHARGERS.find((c) => c.id === 'ta')!

test('Outlets price by time of day', () => {
  assert.equal(bandAt(outlets, '09:59')!.price, 0.21)
  assert.equal(bandAt(outlets, '10:00')!.price, 0.46)
  assert.equal(bandAt(outlets, '20:59')!.price, 0.46)
  assert.equal(bandAt(outlets, '21:00')!.price, 0.21)
  assert.equal(bandAt(outlets, '23:59')!.price, 0.21)
  assert.equal(bandAt(ta, '14:00')!.price, 0.42)
  assert.equal(priceText(outlets), '10:00–21:00 $0.46，其余 $0.21/度')
  assert.equal(priceText(ta), '全天 $0.42/度')
})

test('back plan after a night session is cheap', () => {
  assert.deepEqual(backPlan('21:00'), { leave: '21:00', arrive: '21:30', price: 0.21, cheap: true, cheapFrom: null })
})

test('back plan after a day session says when it gets cheaper', () => {
  assert.deepEqual(backPlan('16:00'), { leave: '16:00', arrive: '16:30', price: 0.46, cheap: false, cheapFrom: '21:00' })
  assert.equal(backPlan(''), null)
})

test('navigation goes to the charger coordinates', () => {
  assert.match(googleNav(outlets), /destination=47\.490898%2C-121\.796272/)
})
