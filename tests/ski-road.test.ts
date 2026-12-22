import test from 'node:test'
import assert from 'node:assert/strict'
import { classifyRoad, getConditions, verdictForAwd } from '../features/ski/lib/conditions'

test('each direction is judged alone and the strictest one wins', () => {
  const east = 'Chains required on all vehicles.'
  const west = 'Chains required on all vehicles except all wheel drive.'
  assert.equal(verdictForAwd([east, west]).level, 'chains')
  assert.equal(verdictForAwd([west, east]).level, 'chains')
  assert.equal(classifyRoad([east, west]).summary, '所有车都要上链')
  assert.equal(verdictForAwd([west, 'No restrictions']).level, 'carry')
  assert.equal(classifyRoad(['Chains required except AWD', 'No restrictions']).summary, '需要上链（四驱除外）')
})

test('a closed ramp or lane is not a closed pass, a closed road is', () => {
  for (const text of ['No restrictions. Exit 52 ramp closed for repair', 'Right lane is closed at milepost 50', 'Expect lane closures overnight', 'No closures', 'Exit 54 closed'])
    assert.equal(verdictForAwd([text]).level, 'go', text)
  for (const text of ['I-90 is closed at exit 34', 'All eastbound lanes closed', 'Pass closed for avalanche control', 'Closed in both directions', 'Exit 52 ramp closed. Eastbound I-90 closed at milepost 47'])
    assert.equal(verdictForAwd(['No restrictions', text]).level, 'closed', text)
})

test('chain rules for heavy trucks do not apply to a car', () => {
  assert.equal(verdictForAwd(['Traction tires required, vehicles over 10,000 gross vehicle weight chains required']).level, 'tires')
  assert.equal(verdictForAwd(['Traction tires advised']).detail.startsWith('只是建议'), true)
  assert.equal(verdictForAwd(['Snow and slush on roadway', 'Traction tires advised', 'No restrictions']).detail.startsWith('只是建议'), true)
  assert.equal(verdictForAwd(['', '']).level, 'go')
})

test('conditions hours later are fetched again, and a failure never shows old data', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-22T00:00:00Z') })
  let calls = 0
  let down = false
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    calls++
    assert.equal(init.cache, 'no-store')
    if (down) throw new Error('offline')
    const body = String(url).includes('wsdot')
      ? { features: [{ attributes: { RoadCondition: 'report ' + calls, TravelDirection1: 'Eastbound', PublicMessage1: 'No restrictions' } }] }
      : {}
    return new Response(JSON.stringify(body))
  })
  const road = (c: Awaited<ReturnType<typeof getConditions>>) => (c.road.ok ? c.road.road : 'fail')
  const first = await getConditions('2026-12-21')
  t.mock.timers.setTime(Date.parse('2026-12-22T00:02:00Z'))
  const soon = await getConditions('2026-12-21')
  assert.equal(road(soon), road(first))
  assert.equal(soon.fetchedAt, '2026-12-22T00:00:00.000Z')
  t.mock.timers.setTime(Date.parse('2026-12-22T14:57:00Z'))
  const morning = await getConditions('2026-12-22')
  assert.notEqual(road(morning), road(first))
  assert.equal(morning.fetchedAt, '2026-12-22T14:57:00.000Z')
  t.mock.timers.setTime(Date.parse('2026-12-22T20:00:00Z'))
  down = true
  assert.equal(road(await getConditions('2026-12-22')), 'fail')
})

test('negated chain and tire requirements are not requirements', () => {
  assert.equal(verdictForAwd(['No chains required']).level, 'go')
  assert.equal(verdictForAwd(['No traction tires required']).level, 'go')
  assert.equal(verdictForAwd(['Chains are not required at this time']).level, 'go')
  assert.equal(verdictForAwd(['No chains required eastbound. Chains required westbound']).level, 'chains')
})
