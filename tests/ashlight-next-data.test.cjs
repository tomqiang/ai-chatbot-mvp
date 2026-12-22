const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')

function load() {
  const window = { G: {} }
  vm.runInNewContext(fs.readFileSync(require.resolve('../public/games/ashlight/js/next-data.js'), 'utf8'), { window })
  return window.G.next
}

test('region2 map is connected and loops back', () => {
  const N = load()
  const adj = new Map()
  const add = (a, b) => { if (!adj.has(a)) adj.set(a, []); adj.get(a).push(b) }
  for (const [a, b] of N.REGION2_LINKS) { add(a, b); add(b, a) }
  const seen = new Set([0]); const q = [0]
  while (q.length) for (const n of adj.get(q.shift()) || []) if (!seen.has(n)) { seen.add(n); q.push(n) }
  for (const [id] of N.REGION2_ROOMS) assert.ok(seen.has(id), 'room ' + id + ' reachable from camp')
  assert.equal(N.REGION2_BONFIRES.length, 3)
  assert.ok(N.REGION2_LINKS.some((l) => l[3] === 'hidden'))
  assert.ok(N.REGION2_LINKS.some((l) => l[3] === 'fog'))
  assert.ok(N.REGION2_LINKS.filter((l) => l[3] === 'shortcut').length >= 2)
  for (const [rid, type] of N.REGION2_SPAWNS) {
    assert.ok(N.REGION2_ROOMS.some((r) => r[0] === rid))
    assert.ok(N.NEW_FOES[type] || ['minion', 'warrior', 'rogue', 'mage'].includes(type), type)
  }
})

test('new foes, weapons, charms are complete', () => {
  const N = load()
  for (const id of ['charger', 'spitterPlant', 'ghost', 'summoner', 'bellkeeper']) {
    assert.ok(N.NEW_FOES[id].hp > 0 && N.BESTIARY[id], id)
  }
  for (const w of ['spear', 'daggers']) for (const m of ['l1', 'l2', 'l3', 'heavy', 'run', 'roll']) assert.ok(N.WEAPONS2[w].moves[m].dmg > 0)
  assert.equal(N.CHARMS.length, 6)
  assert.equal(N.CONSUMABLES.length, 4)
  assert.ok(N.weaponDmgMul(3) > N.weaponDmgMul(0))
  assert.equal(N.upgradeCost(3), null)
  assert.ok(N.ngPlusScale(1).hp > 1)
  const elite = N.affixApply(N.NEW_FOES.charger, 'tough')
  assert.ok(elite.hp > N.NEW_FOES.charger.hp && elite.elite)
})

test('save extension migrates old saves without touching old fields', () => {
  const N = load()
  const D = { v: 1, bonfire: 4, souls: 500, lv: { vit: 2, end: 1, str: 3 } }
  const ext = N.ensureExt(D)
  assert.equal(D.bonfire, 4); assert.equal(D.souls, 500)
  assert.equal(ext.weapon, 'blade'); assert.equal(ext.a11y.dmgTaken, 1)
  ext.lamps = N.STONE_LAMPS.map((l) => l.id); ext.bellDead = true
  assert.ok(N.hiddenEndingReady(ext))
  const again = N.ensureExt(D)
  assert.equal(again.lamps.length, 5)
  assert.ok(N.charmFx(['charm_wind']).rollCostMul < 1)
})
