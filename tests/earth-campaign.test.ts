import test from 'node:test'
import assert from 'node:assert/strict'
import { chapters, eventAt, stamp, type Period, type Point } from '../features/earth/campaigns'
import { scene } from '../features/earth/territories'
import { trail } from '../features/earth/campaignMap'

// Test the authored regional sketches without requiring canvas or a browser.
function owner(period:Period, index:number, [x,y]:Point) {
  const {zones}=scene(period,chapters[period][index])
  return zones.reverse().find(zone=>{
    const p=zone.outline.slice(1,-1).split(/[L ]/).map(Number)
    let inside=false
    for(let i=0;i<p.length;i+=2){
      const next=(i+2)%p.length
      const a=p[i], b=p[i+1], c=p[next], d=p[next+1]
      if ((b>y)!==(d>y) && x<(c-a)*(y-b)/(d-b)+a) inside=!inside
    }
    return inside
  })?.owner
}

test('36 个事件按时间排列，各势力标签落在自己的区域内',()=>{
  assert.equal(chapters.states.length + chapters.three.length,36)
  for(const period of ['states','three'] as const) {
    const list=chapters[period]
    assert.equal(new Set(list.map(stamp)).size,list.length)
    list.forEach((e,i)=>{
      if(i) assert.ok(e.year>=list[i-1].year)
      const {zones,realms}=scene(period,e)
      assert.deepEqual(new Set(zones.map(z=>z.owner)),new Set(realms.map(r=>r.name)))
      for(const r of realms) {
        assert.match(r.color,/^#[0-9a-f]{6}$/i)
        assert.equal(owner(period,i,r.anchor),r.name,e.title+' · '+r.name)
      }
    })
  }
})

test('越灭吴、三家分晋与秦统一按阶段发生，赵亡后保留代地',()=>{
  const at=(year:number,p:Point)=>owner('states',eventAt('states',year),p)
  assert.equal(at(-506,[120.62,31.31]),'吴')
  assert.equal(at(-473,[120.62,31.31]),'越')
  assert.equal(at(-473,[114.49,36.61]),'晋')
  assert.equal(at(-403,[114.49,36.61]),'赵')
  assert.equal(at(-228,[114.49,36.61]),'秦')
  assert.equal(at(-228,[114.56,39.84]),'代')
  assert.equal(at(-222,[114.56,39.84]),'秦')
  assert.equal(at(-222,[118.3,36.8]),'齐')
  assert.equal(at(-221,[118.3,36.8]),'秦')
  assert.equal(at(-221,[116.3,33.95]),'秦')
})

test('219 年先取汉中再失江陵，263 年蜀亡，280 年吴亡',()=>{
  const summer=eventAt('three',219)
  const hanzhong:Point=[107.03,33.07], jiangling:Point=[112.2,30.34]
  assert.equal(owner('three',summer-1,hanzhong),'曹操')
  assert.equal(owner('three',summer,hanzhong),'刘备')
  assert.equal(owner('three',summer,jiangling),'刘备')
  assert.equal(owner('three',summer+1,jiangling),'孙权')
  assert.equal(owner('three',eventAt('three',263),[104.06,30.67]),'曹魏')
  assert.equal(owner('three',eventAt('three',266),[118.8,32.06]),'孙吴')
  assert.equal(owner('three',eventAt('three',280),[118.8,32.06]),'西晋')
})

test('行军箭头按实际线段长度推进，进度限制在起终点之间',()=>{
  const points:Point[]=[[0,0],[0,3],[1,3]]
  assert.deepEqual(trail(points,0.5).at(-1),[0,2])
  assert.deepEqual(trail(points,0.875).at(-1),[0.5,3])
  assert.deepEqual(trail(points,1.5).at(-1),[1,3])
})
