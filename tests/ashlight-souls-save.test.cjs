const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')

// vm-realm objects fail deepStrictEqual on prototypes; compare structurally
const eq = (a, b) => assert.equal(JSON.stringify(a), JSON.stringify(b))

const OWNER = 'a'.repeat(32)
const KEY = 'ashlight.save.v1:' + OWNER

function makeSave(files, opts = {}) {
  const window = {
    G: { TOTAL_FLOORS: 9, WEAPONS: { blade: {} } },
    localStorage: {
      getItem: (k) => files.get(k) ?? null,
      setItem: (k, v) => { if (opts.failWrite) throw new Error('quota'); files.set(k, v) },
      removeItem: (k) => files.delete(k),
    },
  }
  vm.runInNewContext(fs.readFileSync(require.resolve('../public/games/ashlight/js/save.js'), 'utf8'), { window })
  return window.G.save
}

test('partial old save is filled field by field, recognisable progress kept', () => {
  const files = new Map([[KEY, JSON.stringify({
    settings: { master: 0.3 },
    souls: { v: 1, souls: 777, lit: [0, 4], bonfire: 4 },
  })]])
  const d = makeSave(files).open(OWNER)
  assert.equal(d.settings.master, 0.3)
  assert.equal(d.settings.soulsGuide, 'wisp') // new default filled in
  assert.equal(d.settings.difficulty, 'normal')
  assert.equal(d.souls.souls, 777)
  eq(d.souls.lit, [0, 4])
  assert.equal(d.souls.bonfire, 4)
  eq(d.souls.lv, { vit: 0, end: 0, str: 0 })
  assert.equal(d.souls.flasksMax, 3)
  eq(d.souls.items, [])
  eq(d.souls.seen, [0])
})

test('dirty souls record is cleaned per field', () => {
  const files = new Map([[KEY, JSON.stringify({
    souls: {
      v: 1, bonfire: 11, lit: [0, 4, 4, 8, 99, 'x'], bossDead: false, gate: 'yes',
      items: ['ring', 'ring', 'hack', 42, 'emberheart'], seen: [0, 10, 11, 12, -1, 2.5],
      souls: -50, lv: { vit: -3, end: 4.9, str: 'big' }, flasksMax: 99,
      deaths: -1, kills: 12.7, time: 'long', drop: { x: 'east', z: 3, n: 100 },
    },
  })]])
  const s = makeSave(files).open(OWNER).souls
  eq(s.lit, [0, 4]) // 8 dropped: boss not dead; junk/dupes gone
  assert.equal(s.bonfire, 4) // 11 was not lit, fall back to last lit bonfire
  eq(s.items, ['ring', 'emberheart'])
  eq(s.seen, [0, 10, 11, 12]) // 12 = 雾林入口 (expansion rooms 12..20)
  assert.equal(s.souls, 0)
  eq(s.lv, { vit: 0, end: 4, str: 0 })
  assert.equal(s.flasksMax, 8) // clamped to 3..8
  assert.equal(s.deaths, 0)
  assert.equal(s.kills, 12)
  assert.equal(s.time, 0)
  assert.equal(s.drop, null) // non-finite coordinate discards the pile
})

test('flasksMax clamps low, valid drop and boss bonfire survive', () => {
  const files = new Map([[KEY, JSON.stringify({
    souls: { v: 1, bonfire: 8, lit: [0, 4, 11, 8], bossDead: true, flasksMax: 1, drop: { x: 12.5, z: -3, n: 250.9 } },
  })]])
  const s = makeSave(files).open(OWNER).souls
  assert.equal(s.flasksMax, 3)
  assert.equal(s.bonfire, 8)
  eq(s.lit, [0, 4, 11, 8])
  eq(s.drop, { x: 12.5, z: -3, n: 250 })
})

test('unknown save version migrates instead of wiping progress', () => {
  const files = new Map([[KEY, JSON.stringify({
    v: 99,
    souls: { v: 7, souls: 1234, lv: { vit: 5, end: 2, str: 3 }, lit: [0, 11], bonfire: 11, items: ['note3'] },
  })]])
  const d = makeSave(files).open(OWNER)
  assert.equal(d.v, 1)
  assert.equal(d.souls.v, 1)
  assert.equal(d.souls.souls, 1234)
  eq(d.souls.lv, { vit: 5, end: 2, str: 3 })
  assert.equal(d.souls.bonfire, 11)
  eq(d.souls.items, ['note3'])
})

test('type-mismatched sections fall back to defaults without crashing', () => {
  const files = new Map([[KEY, JSON.stringify({ settings: 'loud', souls: [1, 2], meta: 42, stats: null })]])
  const d = makeSave(files).open(OWNER)
  assert.equal(d.settings.master, 0.8)
  assert.equal(d.souls.bonfire, 0)
  assert.equal(d.meta.stardust, 0)
  assert.equal(d.stats.runs, 0)
})

test('corrupt JSON is backed up and the .bak copy is loaded', () => {
  const good = JSON.stringify({ souls: { v: 1, souls: 555, lit: [0, 4], bonfire: 4 } })
  const files = new Map([[KEY, '{not json!!'], [KEY + '.bak', good]])
  const save = makeSave(files)
  const d = save.open(OWNER)
  assert.equal(d.souls.souls, 555)
  assert.equal(files.get(KEY + '.corrupt'), '{not json!!')
  assert.equal(save.ok, true)
})

test('corrupt JSON with no backup yields defaults and ok=false', () => {
  const files = new Map([[KEY, '###']])
  const save = makeSave(files)
  const d = save.open(OWNER)
  assert.equal(d.souls.souls, 0)
  assert.equal(files.get(KEY + '.corrupt'), '###')
  assert.equal(save.ok, false)
})

test('write backs up the previous save to .bak and reports success/failure', () => {
  const files = new Map()
  const save = makeSave(files)
  save.open(OWNER)
  save.data.souls.souls = 10
  assert.equal(save.write(), true)
  const first = files.get(KEY)
  save.data.souls.souls = 20
  assert.equal(save.write(), true)
  assert.equal(files.get(KEY + '.bak'), first)
  assert.equal(JSON.parse(files.get(KEY)).souls.souls, 20)

  const failing = makeSave(new Map(), { failWrite: true })
  failing.open(OWNER)
  assert.equal(failing.write(), false)
  assert.equal(failing.ok, false)
  assert.equal(failing.reset(), false)
})

test('reset keeps settings, clears souls progress, returns write result', () => {
  const files = new Map()
  const save = makeSave(files)
  save.open(OWNER)
  save.settings.master = 0.25
  save.data.souls.souls = 999
  save.data.souls.lit = [0, 4, 11]
  assert.equal(save.reset(), true)
  assert.equal(save.settings.master, 0.25)
  assert.equal(save.data.souls.souls, 0)
  eq(save.data.souls.lit, [0])
  assert.equal(JSON.parse(files.get(KEY)).souls.souls, 0)
})
