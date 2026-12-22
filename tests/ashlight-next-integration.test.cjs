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

test('souls map expands to 雾林钟塔 with connected walkable rooms', () => {
  const G = setup()
  const L = G.world.generateSouls()
  assert.equal(L.H, 150)
  assert.ok(L._region2)
  for (let id = 12; id <= 20; id++) {
    assert.ok(L.rooms[id], 'room ' + id)
    assert.ok(L.rooms[id].tiles.length > 40, 'room ' + id + ' carved')
  }
  // BFS over walkable tiles from camp reaches every region2 room centre
  const W = L.W, seen = new Uint8Array(W * L.H)
  const start = L.rooms[0].cy * W + L.rooms[0].cx
  const q = [start]; seen[start] = 1
  // gates are locked in save state; unlock for connectivity check
  for (let h = 0; h < q.length; h++) {
    const i = q[h], x = i % W, y = (i / W) | 0
    for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const xx = x + dx, yy = y + dy
      if (xx < 0 || yy < 0 || xx >= W || yy >= L.H) continue
      const j = yy * W + xx
      if (!seen[j] && L.tiles[j] !== G.world.VOID && L.tiles[j] !== G.world.WALL) { seen[j] = 1; q.push(j) }
    }
  }
  for (let id = 12; id <= 20; id++) {
    const r = L.rooms[id]
    assert.ok(r.tiles.some((i) => seen[i]), 'room ' + id + ' reachable')
  }
})

test('expansion save ext, weapon swap and upgrade scaling', () => {
  const G = setup()
  const e = G.next.ext()
  assert.equal(e.weapon, 'blade')
  e.weaponsOwned.push('spear'); e.weapon = 'spear'; e.weaponLv.spear = 2
  G.next.applyWeapon()
  assert.ok(G.heroCtl.MOVES.l1.reach > 3.5, 'spear reach')
  assert.ok(G.next.currentWeapon.id === 'spear')
  e.weapon = 'blade'; G.next.applyWeapon()
  assert.equal(G.heroCtl.MOVES.l1.dmg, 26)
})

test('respec gives back exactly what the bonfire charged', () => {
  const G = setup()
  G.souls.levelCost = (lvl) => Math.round(90 * Math.pow(1.13, lvl - 1))
  let paid = 0
  for (let level = 1; level <= 30; level++) paid += G.souls.levelCost(level)
  assert.equal(G.next.respecRefund({ vit: 10, end: 5, str: 15 }), paid)
  assert.equal(G.next.respecRefund({ vit: 0, end: 0, str: 0 }), 0)
})

test('Boss Rush wins leave the story alone, and dying ends the rush', () => {
  const G = setup(), N = G.next
  G.souls.active = true
  const bell = (rush) => ({ type: 'bellkeeper', rush, def: { boss: true, souls: 1 }, x: 0, z: 0 })
  let next = 0; N.bossRushNext = () => { next++ }
  N.bossRush = { stage: 1 }
  G.emit('foeKilled', bell(true))
  assert.equal(next, 1)
  assert.equal(N.ext().bellDead, false)
  assert.equal(N.ext().achievements.length, 0)
  G.emit('heroDeath')
  assert.equal(N.bossRush, null)
  G.emit('foeKilled', bell(false)) // the real fight afterwards
  assert.equal(next, 1)
  assert.equal(N.ext().bellDead, true)
})
