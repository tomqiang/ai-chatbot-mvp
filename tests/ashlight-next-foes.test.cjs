const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')

function load() {
  const window = { G: { TEST: true } }
  for (const f of ['next-data', 'next-foes']) {
    vm.runInNewContext(fs.readFileSync(require.resolve('../public/games/ashlight/js/' + f + '.js'), 'utf8'), { window })
  }
  return window.G.next
}
const mk = (N, type) => ({ type, def: N.NEW_FOES[type], hp: N.NEW_FOES[type].hp, maxHp: N.NEW_FOES[type].hp, alive: true, state: 'idle', t: 0, aggro: false, cd: 0 })
const env = (o) => Object.assign({ dist: 8, los: true, safe: false, wallAhead: false, dt: 1 / 60, ang: 0, rand: 0.2, summonedAlive: 0 }, o)

test('charger telegraphs, charges, crashes into wall and staggers', () => {
  const N = load(); const f = mk(N, 'charger'); f.aggro = true
  let out = N.foes.step(f, env({ dist: 9 }))
  assert.equal(f.state, 'windup'); assert.ok(out.telegraph)
  for (let i = 0; i < 60 && f.state === 'windup'; i++) out = N.foes.step(f, env({ dist: 9 }))
  assert.equal(f.state, 'charge'); assert.equal(out.attack, 'charge')
  out = N.foes.step(f, env({ dist: 5, wallAhead: true }))
  assert.equal(f.state, 'stagger'); assert.ok(out.crashed); assert.ok(f.stunDur >= 2)
})

test('ghost dives, plant spits, summoner summons then respects cap', () => {
  const N = load()
  const g = mk(N, 'ghost'); g.aggro = true
  N.foes.step(g, env({ dist: 7 })); assert.equal(g.state, 'windup')
  let out; for (let i = 0; i < 60 && g.state === 'windup'; i++) out = N.foes.step(g, env({ dist: 7 }))
  assert.equal(out.attack, 'dive')

  const p = mk(N, 'spitterPlant'); p.aggro = true
  N.foes.step(p, env({ dist: 10 })); assert.equal(p.state, 'windup')
  for (let i = 0; i < 60 && p.state === 'windup'; i++) out = N.foes.step(p, env({ dist: 10 }))
  assert.equal(out.attack, 'spit')

  const s = mk(N, 'summoner'); s.aggro = true; s.summonT = 0.01
  out = N.foes.step(s, env({ dist: 9, summonedAlive: 0 }))
  assert.equal(out.attack, 'summon')
  s.state = 'chase'; s.t = 0; s.summonT = 0.01
  out = N.foes.step(s, env({ dist: 9, summonedAlive: 99 }))
  assert.notEqual(out.attack, 'summon')
})

test('bellkeeper phases and bell attack; safe zone de-aggroes', () => {
  const N = load(); const b = mk(N, 'bellkeeper'); b.aggro = true; b.bellT = 0.01
  let out = N.foes.step(b, env({ dist: 9 }))
  assert.equal(out.attack, 'bell'); assert.equal(b.phase, 1)
  b.hp = b.maxHp * 0.4; b.state = 'chase'; b.t = 0; b.bellT = 99; b.cd = 0
  out = N.foes.step(b, env({ dist: 3 }))
  // close up it winds up first (a readable tell) and the swing lands when the windup ends
  assert.equal(b.phase, 2); assert.equal(b.state, 'windup'); assert.ok(out.telegraph)
  assert.ok(['sweep', 'slam'].includes(b.pending)); assert.ok(b.windup >= 0.7)
  let frames = 0
  for (; frames < 120 && b.state === 'windup'; frames++) out = N.foes.step(b, env({ dist: 3 }))
  assert.ok(['sweep', 'slam'].includes(out.attack)); assert.ok(frames / 60 >= 0.7, 'at least 0.7 s to react')
  const c = mk(N, 'charger'); c.aggro = true
  N.foes.step(c, env({ dist: 5, safe: true }))
  assert.equal(c.aggro, false)
})
