import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { cities, eras, nearest, stops, yearText } from '../features/earth/history'
import { cameraAt, displayName, type Atlas } from '../features/earth/atlas'

test('历史节点有序，版图与选定的年份一致，城市记录不借用邻近年份的国界', () => {
  assert.equal(eras.length,20)
  assert.equal(eras.filter(e=>e.region).length,13)
  assert.equal(eras.find(e=>e.year===1200)?.region,undefined)
  for (const [i,e] of eras.entries()) {
    if (i) assert.ok(e.year > eras[i-1].year)
    assert.ok(cities.some(c => c.records[e.year]))
    if (!e.region) continue
    const data:Atlas = JSON.parse(readFileSync('public/earth/history/'+e.year+'.json','utf8'))
    assert.equal(data.year,e.year)
    assert.ok(data.regions.some(r=>r.name===e.region))
    assert.ok(displayName(e.region,e.year)!==e.region)
    for (const region of data.regions) for (const part of region.parts) for (const ring of part) {
      assert.ok(ring.length>=6 && ring.length%2===0)
      assert.ok(ring.every((n,j)=>Number.isInteger(n) && Math.abs(n)<=(j%2 ? 900 : 1800)))
    }
  }
})

test('追踪城市时只跳到有记录的时间点，辨别辽南京和今天的南京',()=>{
  assert.equal(yearText(-221),'公元前 221 年')
  for (const c of cities) {
    const track = stops(c.name)
    assert.equal(track.length,Object.keys(c.records).length)
    for(const e of eras) assert.ok(c.records[nearest(track,e.year).year])
  }
  assert.equal(cities.find(c=>c.name==='北京')?.records[1100][0],'南京析津府')
  assert.equal(cities.find(c=>c.name==='南京')?.records[1100][0],'江宁府')
  assert.equal(nearest(stops('上海'),1400).year,1500)
  assert.equal(stops('').length,eras.length)
})

test('历史地图缩放和平移不超出世界经度',()=>{
  assert.deepEqual(cameraAt(180,89,500),{x:0,y:75,span:360})
  assert.deepEqual(cameraAt(-180,-89,1),{x:-171,y:-75,span:18})
})
