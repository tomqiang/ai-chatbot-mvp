import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { keepInside, pickTargets, ROUND, START, viewpoint } from '../features/night-street/lib/walk'
import { Street } from '../features/night-street/lib/street'
import { STREET_WORDS, streetWords } from '../features/night-street/words'

const root = path.resolve(__dirname, '..')
const street = new Street()

test('街上每样能点的东西，动漫日语里都有词和录音', () => {
  const words = new Map(streetWords().map((w) => [w.id, w]))
  assert.equal(words.size, STREET_WORDS.length)
  for (const spot of street.spots) assert.ok(words.has(spot.word), spot.word)
  for (const w of words.values()) {
    assert.ok(w.clip, w.id)
    for (const file of [`${w.id}.mp3`, `${w.id}-ex.mp3`]) assert.ok(existsSync(path.join(root, 'public/audio/japanese/vocab', file)), file)
  }
  // 猫、雨、月亮、星星不是摆在街上的，其他每个词都真的在街上
  const placed = new Set(street.spots.map((s) => s.word))
  assert.deepEqual(STREET_WORDS.filter((w) => !placed.has(w)), ['v-neko', 'v-ame', 'v-tsuki', 'v-hoshi'])
})

test('招牌上的字，字体里都有', () => {
  // 字体是按 street.ts 里的字裁的，改了招牌要重新跑 scripts/night-street-font.py
  for (const id of ['fat', 'brush', 'hand', 'round', 'serif', 'dot']) {
    assert.equal(readFileSync(path.join(root, `public/fonts/night-street/${id}.woff2`)).subarray(0, 4).toString(), 'wOF2')
  }
  const code = readFileSync(path.join(root, 'features/night-street/lib/street.ts'), 'utf8').replace(/\/\/.*/g, '')
  const used = Array.from(new Set((code.match(/'[^'\n]*'/g) ?? []).join('').match(/[\u3000-\uffff]/g) ?? [])).sort().join('')
  assert.equal(used, readFileSync(path.join(root, 'public/fonts/night-street/chars.txt'), 'utf8').trim())
})

test('走到哪里都不会穿墙，也不会卡在东西里', () => {
  for (let i = 0; i < 4000; i++) {
    const p = keepInside(Math.sin(i * 1.7) * 9, 6 - (i % 60), street.solids)
    assert.ok(Math.abs(p.x) <= 2.05 && p.z <= 2.9 && p.z >= -47.3, JSON.stringify(p))
  }
  assert.deepEqual(keepInside(START.x, START.z, street.solids), START)
  assert.ok(Math.abs(keepInside(5, -46.5, []).x) <= 0.95)
})

test('每样东西前面都有站的地方，离得够近', () => {
  for (const s of street.spots) {
    const v = viewpoint(s.p.x, s.p.y, s.p.z)
    const p = keepInside(v.x, v.z, street.solids)
    assert.ok(Math.hypot(p.x - s.p.x, p.z - s.p.z) < 7.5, s.word)
  }
})

test('听声找：五个不一样的词，先考听过的，上一局的靠后', () => {
  const words = street.spots.map((s) => s.word)
  const heard = new Set(['v-raamen', 'v-hon', 'v-mizu', 'v-ringo', 'v-kasa', 'v-momo', 'v-soba'])
  const first = pickTargets(words, heard, [])
  assert.equal(new Set(first).size, ROUND)
  assert.ok(first.every((w) => heard.has(w)))
  const next = pickTargets(words, heard, first)
  for (const w of heard) if (!first.includes(w)) assert.ok(next.includes(w), w)
  const fresh = pickTargets(words, new Set(['v-hon']), [])
  assert.equal(fresh.length, ROUND)
  assert.ok(fresh.includes('v-hon'))
})
