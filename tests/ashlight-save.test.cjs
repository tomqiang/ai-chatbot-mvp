const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')

test('game saves stay with their owner and legacy data is imported only on confirmation', () => {
  const legacy = 'ashlight.save.v1'
  const files = new Map([[legacy, JSON.stringify({ meta: { stardust: 42 } })]])
  const window = {
    G: {},
    confirm: () => false,
    localStorage: {
      getItem: (key) => files.get(key) ?? null,
      setItem: (key, value) => files.set(key, value),
      removeItem: (key) => files.delete(key),
    },
  }
  vm.runInNewContext(fs.readFileSync(require.resolve('../public/games/ashlight/js/save.js'), 'utf8'), { window })
  const save = window.G.save
  assert.throws(() => save.open(''))
  const a = 'a'.repeat(32)
  const b = 'b'.repeat(32)
  assert.equal(save.open(a).meta.stardust, 0)
  assert.ok(files.has(legacy))
  save.meta.stardust = 3
  save.write()
  window.confirm = () => true
  assert.equal(save.open(b).meta.stardust, 42)
  assert.ok(!files.has(legacy))
  save.reset()
  assert.equal(save.open(a).meta.stardust, 3)
  assert.equal(save.open(b).meta.stardust, 0)
})
