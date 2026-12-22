const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

function setup() {
  class C3 { constructor(r=0,g=0,b=0){this.r=r;this.g=g;this.b=b} scale(k){return new C3(this.r*k,this.g*k,this.b*k)} clone(){return new C3(this.r,this.g,this.b)} static FromHexString(){return new C3(.8,.6,.4)} static Black(){return new C3()} static White(){return new C3(1,1,1)} }
  class V3 { constructor(x=0,y=0,z=0){this.set(x,y,z)} set(x,y,z){this.x=x;this.y=y;this.z=z} }
  const BABYLON = { Color3: C3, Vector3: V3, Matrix: class {}, TransformNode: class { constructor(){this.position=new V3();this.rotation={x:0,y:0,z:0,set(){}};this.scaling={set(){},setAll(){}}} setEnabled(){} dispose(){} } }
  const G = { TEST: true }
  const window = { G, localStorage: { getItem: () => null, setItem() {}, removeItem() {} } }
  for (const f of ['util', 'data', 'save', 'world', 'next-data', 'next-foes']) {
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../public/games/ashlight/js', f + '.js'), 'utf8'), { window, BABYLON, performance })
  }
  // next.js needs souls/foes/hero/ui/game surfaces; stub the minimum it wraps
  G.scene = {}; G.game = { difficultyHp: 1, _: { addInteract: (o) => o, disposeInteract() {} } }
  G.ui = { toast() {}, banner() {}, setBoss() {}, top: () => null }
  G.audio = { play() {}, ready: false }
  G.fx = { spawn() {}, burst() {}, ring() {}, shake() {}, number() {} }
  G.hero = { x: 0, z: 0, r: 0.55, alive: true, hp: 100, maxHp: 100, takeHit: () => 'hurt' }
  G.heroCtl = { MOVES: { l1:{dmg:26}, l2:{dmg:28}, l3:{dmg:42}, heavy:{dmg:66}, run:{dmg:34}, roll:{dmg:30}, riposte:{dmg:94} }, dress() {} }
  G.foes = { list: [], boss: null, clear() { this.list = [] }, spawn(o) { const f = { ...o, def: { hp: 50, poise: 10, souls: 10, scale: 1 }, hp: 50, maxHp: 50, alive: true, state: 'idle' }; this.list.push(f); return f }, update() {}, nearest: () => null, damage: () => 'hit', parried() {} }
  G.souls = { active: false, trial: null, bonfires: [], data: () => G.save.data.souls || (G.save.data.souls = { v: 1, bonfire: 0, lit: [0], items: [], souls: 0, lv: { vit: 0, end: 0, str: 0 } }),
    start() {}, leave() {}, openBonfire() {}, pause() {}, safeAt: () => false, refreshShadows() {}, bigText() {} }
  G.buddy = { say() {} }
  for (const f of ['next', 'next-hero', 'next-ui']) {
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../public/games/ashlight/js', f + '.js'), 'utf8'), { window, BABYLON, performance, document: { getElementById: () => null, body: { classList: { toggle() {} } } } })
  }
  return G
}


// A paused game does not call G.foes.update, so a hit scheduled on game time must not land until play resumes.
test('a delayed attack does not land while the game is paused', async () => {
  const G = setup()
  const N = G.next
  const L = G.world.generateSouls(); G.world.level = L
  G.world.move = (L, f, dx, dz) => { f.x += dx; f.z += dz }
  G.world.los = () => true; G.world.blockedAt = () => false
  let hits = 0
  G.hero = { x: 0, z: 2, r: 0.55, alive: true, hp: 100, maxHp: 100, takeHit: () => { hits++; return 'hurt' } }
  const g = N.spawnNew('ghost', 0, 0, 14, null)
  g.aggro = true; g.facing = 0; g.state = 'windup'; g.pending = 'dive'; g.windup = 0.6; g.t = 0.6
  G.foes.update(1 / 60, L)            // the dive starts; its hit is due 0.26 s of game time later
  assert.equal(hits, 0)
  await new Promise((r) => setTimeout(r, 450)) // paused: real time passes, game time does not
  assert.equal(hits, 0, 'no hit while paused')
  g.x = 0; g.z = 0
  for (let i = 0; i < 30; i++) G.foes.update(1 / 60, L)
  assert.equal(hits, 1, 'the hit lands once play resumes')
})

test('the watcher leaps through the air and lands on its marked spot', () => {
  const G = setup()
  const N = G.next
  const L = G.world.generateSouls(); G.world.level = L
  G.world.move = (L, f, dx, dz) => { f.x += dx; f.z += dz }
  G.world.los = () => true; G.world.blockedAt = () => false
  let hits = 0
  G.hero = { x: 0, z: 10, r: 0.55, alive: true, hp: 100, maxHp: 100, takeHit: () => { hits++; return 'hurt' } }
  const b = N.spawnNew('bellkeeper', 0, 0, 17, null)
  b.aggro = true; b.state = 'chase'; b.t = 1; b.cd = 0; b.bellT = 99
  G.foes.update(1 / 60, L)
  assert.ok(b.leap, 'leap started')
  G.foes.update(0.3, L)
  assert.ok(b.z > 0.5 && b.z < 10, 'in flight, part way to the mark')
  assert.equal(hits, 0)
  for (let i = 0; i < 60 && b.leap; i++) G.foes.update(1 / 60, L)
  assert.ok(!b.leap); assert.ok(Math.abs(b.z - 10) < 0.01, 'landed on the mark')
  assert.equal(hits, 1)
})
