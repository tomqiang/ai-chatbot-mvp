const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

// region 3 「沉钟水城」: map, brains and save defaults
function loadData() {
  const window = { G: { TEST: true } }
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../public/games/ashlight/js/r3-data.js'), 'utf8'), { window })
  return window.G.r3
}
const mk = (R3, type) => ({ type, def: R3.FOES[type], hp: R3.FOES[type].hp, maxHp: R3.FOES[type].hp, alive: true, state: 'idle', t: 0, aggro: false, cd: 0, cd2: 0, cds: {}, phase: 1, x: 0, z: 0 })
const env = (o) => Object.assign({ dist: 8, ang: 0, los: true, safe: false, dt: 1 / 60, rand: 0.5, wallAhead: false, px: 0, pz: 8 }, o)
const run = (R3, f, o, n) => { let out; for (let i = 0; i < n; i++) out = R3.step(f, env(o)); return out }

test('钟壳甲虫 rams after a tell and flips over when the ram misses', () => {
  const R3 = loadData(), f = mk(R3, 'shell')
  R3.step(f, env({ dist: 7 }))
  assert.equal(f.state, 'windup'); assert.equal(f.pending, 'ram')
  let out; for (let i = 0; i < 120 && f.state === 'windup'; i++) out = R3.step(f, env({ dist: 7 }))
  assert.equal(f.state, 'ram'); assert.equal(out.attack, 'ram')
  run(R3, f, { dist: 7 }, 70)
  assert.equal(f.state, 'flipped', 'a missed ram leaves it on its back')
  run(R3, f, { dist: 7 }, Math.ceil(R3.FOES.shell.flip * 60) + 2)
  assert.notEqual(f.state, 'flipped')
})

test('吊绳鬼 waits on its rope, warns, then drops; 溺灯人 lurks, rises, then grabs', () => {
  const R3 = loadData()
  const h = mk(R3, 'hanger'); h.state = 'hang'
  run(R3, h, { dist: 6 }, 30); assert.equal(h.state, 'hang')
  R3.step(h, env({ dist: 2 })); assert.equal(h.state, 'warn')
  let out; for (let i = 0; i < 90 && h.state === 'warn'; i++) out = R3.step(h, env({ dist: 2 }))
  assert.equal(out.attack, 'drop'); assert.equal(h.state, 'landed')
  const d = mk(R3, 'drowned'); d.state = 'lurk'
  run(R3, d, { dist: 8 }, 30); assert.equal(d.state, 'lurk')
  R3.step(d, env({ dist: 3 })); assert.equal(d.state, 'rise')
  for (let i = 0; i < 90 && d.state === 'rise'; i++) out = R3.step(d, env({ dist: 3 }))
  assert.equal(out.attack, 'grab')
})

test('沉钟巨像 winds up every swing, sticks after its leap, cracks at half HP', () => {
  const R3 = loadData(), C = R3.COLOSSUS
  const b = mk(R3, 'colossus'); b.state = 'chase'; b.t = 1
  let ev = []
  for (let i = 0; i < 400 && !ev.includes('land'); i++) ev = ev.concat(R3.colossusStep(b, env({ dist: 12 })).events)
  assert.ok(ev.includes('leapWind') && ev.includes('jump') && ev.includes('land'))
  assert.equal(b.state, 'stuck', 'stuck in the ground after landing')
  for (let i = 0; i < 400 && b.state === 'stuck'; i++) R3.colossusStep(b, env({ dist: 3 }))
  // up close it winds up a sweep or a slam, never less than 0.85 s in phase 1
  b.state = 'chase'; b.t = 1; let t = 0; ev = []
  for (let i = 0; i < 400; i++) { const e = R3.colossusStep(b, env({ dist: 3, rand: 0.9 })).events; ev = ev.concat(e); if (b.state === 'sweepW') t += 1 / 60; if (e.includes('sweep')) break }
  assert.ok(ev.includes('sweepWind') && ev.includes('sweep')); assert.ok(t >= C.sweep.wind[0] - 0.02)
  b.hp = b.maxHp * 0.4; b.state = 'chase'; b.t = 1
  const e2 = R3.colossusStep(b, env({ dist: 3 })).events
  assert.equal(b.phase, 2); assert.ok(e2.includes('crack'))
})

test('save defaults for region 3', () => {
  const R3 = loadData(), e = {}
  const s = R3.ensure(e)
  assert.deepEqual([s.open, s.bossDead, s.seen, s.items.length, s.lore.length], [false, false, false, 0, 0])
})

test('the map grows to 沉钟水城; the passage is the only way in and every room is reachable through it', () => {
  class C3 { constructor(r=0,g=0,b=0){this.r=r;this.g=g;this.b=b} scale(k){return new C3(this.r*k,this.g*k,this.b*k)} static FromHexString(){return new C3(.8,.6,.4)} static Black(){return new C3()} static White(){return new C3(1,1,1)} }
  class V3 { constructor(x=0,y=0,z=0){this.x=x;this.y=y;this.z=z} set(x,y,z){this.x=x;this.y=y;this.z=z} }
  const BABYLON = { Color3: C3, Vector3: V3, Matrix: class {}, Quaternion: class {}, TransformNode: class { constructor(){this.position=new V3();this.rotation={x:0,y:0,z:0,set(){}};this.scaling={set(){},setAll(){}}} setEnabled(){} dispose(){} } }
  const G = { TEST: true }, window = { G, localStorage: { getItem: () => null, setItem() {}, removeItem() {} } }
  const ctx = { window, BABYLON, performance, document: { getElementById: () => null, body: { classList: { toggle() {} } } } }
  for (const f of ['util', 'data', 'save', 'world', 'next-data', 'next-foes']) vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../public/games/ashlight/js', f + '.js'), 'utf8'), ctx)
  G.scene = {}; G.game = { difficultyHp: 1, _: { addInteract: (o) => o, disposeInteract() {} } }
  G.ui = { toast() {}, banner() {}, setBoss() {} }; G.audio = { play() {} }; G.fx = { spawn() {}, burst() {}, ring() {}, shake() {} }
  G.hero = { x: 0, z: 0, takeHit: () => 'hurt' }; G.heroCtl = { MOVES: {} }
  G.foes = { list: [], clear() {}, spawn: (o) => o, update() {}, damage: () => 'hit', nearest: () => null }
  G.souls = { active: false, data: () => ({ lit: [0], items: [] }), start() {}, leave() {}, safeAt: () => false }
  for (const f of ['next', 'r3-data', 'r3-models', 'r3']) vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../public/games/ashlight/js', f + '.js'), 'utf8'), ctx)
  const L = G.world.generateSouls()
  assert.equal(L.H, 200); assert.ok(L._region2 && L._region3)
  for (let id = 21; id <= 27; id++) assert.ok(L.rooms[id] && L.rooms[id].tiles.length > 40, 'room ' + id)
  // older rooms keep their ids and sizes
  assert.equal(L.rooms[17].name, '雾钟之庭'); assert.equal(L.rooms[8].name, '守灯人之庭')
  const reach = (lockPassage) => {
    const W = L.W, seen = new Uint8Array(W * L.H), q = [L.rooms[0].cy * W + L.rooms[0].cx]; seen[q[0]] = 1
    const blocked = new Set(lockPassage ? L._gates3.find((g) => g.gate === 'abyss').tiles : [])
    for (let h = 0; h < q.length; h++) {
      const i = q[h], x = i % W, y = (i / W) | 0
      for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
        const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= W || yy >= L.H) continue
        const j = yy * W + xx
        if (!seen[j] && !blocked.has(j) && L.tiles[j] !== G.world.VOID && L.tiles[j] !== G.world.WALL) { seen[j] = 1; q.push(j) }
      }
    }
    return (id) => L.rooms[id].tiles.some((i) => seen[i])
  }
  const open = reach(false), shut = reach(true)
  for (let id = 21; id <= 27; id++) { assert.ok(open(id), 'room ' + id + ' reachable once open'); assert.ok(!shut(id), 'room ' + id + ' sealed before 雾钟守望者 falls') }
  // flooded rooms: boardwalks reach every doorway, nothing solid stands on them, bells sit in the water
  const R3 = G.r3, T = G.TILE
  assert.equal(JSON.stringify([...L.sunk].sort()), JSON.stringify(R3.WATER_ROOMS.slice().sort()))
  for (const id of R3.WALK_ROOMS) {
    const w = L._walks.find((q) => q.room === id), r = L.rooms[id]
    assert.ok(w && w.segs.length >= 3, 'walk in room ' + id)
    for (const d of r.doors) {
      const near = w.segs.some((q) => R3.segDist(G.world.toWorld(d.i % L.W), G.world.toWorld((d.i / L.W) | 0), q[0], q[1], q[2], q[3]) < T * 2.2)
      assert.ok(near, 'room ' + id + ' walk reaches its doorway')
    }
    for (const q of w.segs) for (let k = 0; k <= 10; k++) {
      const x = q[0] + (q[2] - q[0]) * k / 10, z = q[1] + (q[3] - q[1]) * k / 10
      assert.notEqual(G.world.tile(L, Math.floor(x / T), Math.floor(z / T)), G.world.WALL, 'no pillar on the walk in room ' + id)
      assert.ok(R3.onWalk(L, x, z))
    }
  }
  assert.ok(!R3.onWalk(L, G.world.toWorld(L.rooms[27].cx), G.world.toWorld(L.rooms[27].cy)), 'the boss arena is open water')
  // 沉钟巨像 has its own Boss 试炼 entry
  assert.equal(typeof G.souls.colossusTrials, 'function'); assert.ok(G.souls.TRIALS.colossus.win && G.souls.TRIALS.colossus.tip)
  for (const [rid, dx, dy] of R3.BELLS) {
    const tx = L.rooms[rid].cx + dx, ty = L.rooms[rid].cy + dy
    assert.equal(L.roomId[ty * L.W + tx], rid, 'bell in room ' + rid); assert.equal(L.tiles[ty * L.W + tx], G.world.FLOOR, 'bell on open water in room ' + rid)
    assert.ok(!L._nearWalk(G.world.toWorld(tx), G.world.toWorld(ty), 1.2), 'bell beside, not on, the walk in room ' + rid)
  }
})

// Regression (review of Claude's region-3 round): the delayed-hit queue used to
// flush while the foes.update wrappers had lifted the mist-forest and region-3
// foes out of G.foes.list, so a fire pot's blast silently missed both kinds.
test('a fire pot blast hits classic, mist-forest and region-3 foes alike', () => {
  class C3 { constructor(r=0,g=0,b=0){this.r=r;this.g=g;this.b=b} scale(k){return new C3(this.r*k,this.g*k,this.b*k)} static FromHexString(){return new C3(.8,.6,.4)} static Black(){return new C3()} static White(){return new C3(1,1,1)} }
  class V3 { constructor(x=0,y=0,z=0){this.x=x;this.y=y;this.z=z} set(x,y,z){this.x=x;this.y=y;this.z=z} }
  const BABYLON = { Color3: C3, Vector3: V3, Matrix: class {}, Quaternion: class {}, TransformNode: class { constructor(){this.position=new V3();this.rotation={x:0,y:0,z:0,set(){}};this.scaling={set(){},setAll(){}}} setEnabled(){} dispose(){} } }
  const G = { TEST: true }, window = { G, localStorage: { getItem: () => null, setItem() {}, removeItem() {} } }
  const ctx = { window, BABYLON, performance, document: { getElementById: () => null, body: { classList: { toggle() {} } } } }
  for (const f of ['util', 'data', 'save', 'world', 'next-data', 'next-foes']) vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../public/games/ashlight/js', f + '.js'), 'utf8'), ctx)
  G.scene = {}; G.game = { difficultyHp: 1, _: { addInteract: (o) => o, disposeInteract() {} } }
  G.ui = { toast() {}, banner() {}, setBoss() {} }; G.audio = { play() {} }
  G.fx = { spawn() {}, burst() {}, ring() {}, shake() {}, number() {} }
  G.hero = { x: 0, z: 0, r: 0.55, facing: 0, alive: true, hp: 100, maxHp: 100, takeHit: () => 'hurt' }
  G.heroCtl = { MOVES: {} }
  const hurt = []
  G.foes = { list: [], boss: null, clear() {}, spawn: (o) => o, update() {}, nearest: () => null,
    damage: (f, dmg) => { hurt.push(f.type + ':' + dmg); return 'hit' }, parried() {}, canRiposte: () => false }
  const soulsData = { lit: [0], items: [] }
  G.souls = { active: false, trial: null, data: () => soulsData, start() {}, leave() {}, safeAt: () => false }
  for (const f of ['next', 'r3-data', 'r3-models', 'r3']) vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../public/games/ashlight/js', f + '.js'), 'utf8'), ctx)
  const L = G.world.generateSouls(); G.world.level = L; G.souls.level = L
  G.world.move = (Lv, f, dx, dz) => { f.x += dx; f.z += dz }
  G.world.los = () => true; G.world.blockedAt = () => false
  // the blast lands 5 m ahead of Bubu (facing 0); park one foe of each kind in it, frozen
  const classic = { type: 'minion', x: -1, z: 5, r: 0.6, alive: true, hp: 50, maxHp: 50, state: 'idle', def: { scale: 1 } }
  G.foes.list.push(classic)
  const ghost = G.next.spawnNew('ghost', 0, 5, 14, null)
  ghost.state = 'stagger'; ghost.stunDur = 99; ghost.t = 0
  const shell = G.r3.spawn('shell', 1, 5, 22)
  shell.state = 'stagger'; shell.stunDur = 99; shell.t = 0
  G.next.ext().consumables.firepot = 1
  assert.equal(G.next.useConsumable('firepot'), true)
  for (let i = 0; i < 40; i++) G.foes.update(1 / 60, L)
  assert.deepEqual(hurt.sort(), ['ghost:55', 'minion:55', 'shell:55'],
    'the delayed blast sees the whole foe list, not just the classic foes')
})

// Regression: the souls boss bar only watched SO.inBoss （守灯人）, so 雾钟守望者，
// 沉钟巨像 and every Boss Rush stage fought with no boss bar at all.
test('the souls boss bar watches every boss flag, with per-boss intent text', () => {
  const souls = fs.readFileSync(path.join(__dirname, '../public/games/ashlight/js/souls.js'), 'utf8')
  assert.match(souls, /const anyBoss = SO\.inBoss \|\| \(G\.next && \(G\.next\.inBoss2 \|\| G\.next\.bossRush\)\) \|\| \(G\.r3 && G\.r3\.inBoss\)/)
  assert.match(souls, /if \(B && B\.alive && anyBoss\)/)
  assert.match(souls, /B\.type==='bellkeeper'/)
  assert.match(souls, /B\.type==='colossus'/)
  assert.match(souls, /B\.state==='stuck' \? '钟卡住了 · 打胸口'/)
})
