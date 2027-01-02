import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { cityAt, ageLabel, oldest, step, type EarthData } from '../features/earth/model'

const data: EarthData = JSON.parse(readFileSync('public/earth/plates.json', 'utf8'))

test('earth samples use unit rotations and cover all eleven dates', () => {
  assert.equal(data.locations.length, 1 + oldest / step)
  for (const { frames, points, start } of data.tracks) {
    assert.equal(points.length % 3, 0)
    assert.ok(points.length >= 9)
    assert.ok(start >= 0 && start + frames.length <= data.locations.length)
    for (const q of frames) assert.ok(Math.abs(Math.hypot(...q) - 1) < 0.000002)
  }
  for (let t = 0; t < data.locations.length; t++) {
    assert.ok(data.tracks.filter(r => t >= r.start && t < r.start + r.frames.length).length > 800)
    assert.equal(data.locations[t].length, data.cities.length)
  }
})

test('tracking preserves city positions at both ends and interpolates between them', () => {
  assert.equal(data.cities.length, 12)
  for (let i = 0; i < data.cities.length; i++) {
    for (let age = 0; age <= oldest; age++) {
      const [x,y] = cityAt(data,i,age)
      assert.ok(Math.abs(x) <= 180 && Math.abs(y) <= 90)
      if (age % step === 0) {
        const [lon,lat] = data.locations[age / step][i]
        assert.ok(Math.abs(lon - x) < 1e-6 && Math.abs(lat - y) < 1e-6)
      }
    }
  }
  const index = data.cities.indexOf('新德里')
  assert.ok(cityAt(data,index,100)[1] < 0)
  assert.ok(cityAt(data,index,0)[1] > 0)
  assert.equal(ageLabel(0),'今天')
  assert.equal(ageLabel(66),'6600 万年前')
  assert.equal(ageLabel(oldest),'2 亿年前')
})
