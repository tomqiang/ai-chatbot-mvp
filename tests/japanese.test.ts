import test from 'node:test'
import assert from 'node:assert/strict'
import { statSync } from 'node:fs'
import { clips, clipUrl, PAIRS, playClip, REGISTER, VOICES } from '../features/japanese/lib/audio'
import { ALL_KANA } from '../features/japanese/lib/kana'
import { PHRASES } from '../features/japanese/lib/phrases'
import { emptyRewards, reward, today } from '../features/japanese/lib/rewards'

test('every kana, expression, polite variant and register has audio in every voice', () => {
  const items = [
    ...ALL_KANA.map((k) => k.hira),
    ...PHRASES.flatMap((p) => (p.polite ? [p.jp, p.polite] : [p.jp])),
    ...REGISTER.map((item) => item[1]),
    ...PAIRS.flat(),
  ]
  for (const text of items) {
    const id = clips.get(text)
    assert.ok(id, text)
    for (const voice of VOICES) {
      const path = 'public' + clipUrl(voice.id, id)
      assert.ok(statSync(path).size > 2000, path)
    }
  }
})

test('late events, an interruption or failed playback never count as a heard question', async () => {
  const audio = { play: () => Promise.resolve(), pause: () => {} } as unknown as HTMLAudioElement
  const run = (cancel = new AbortController()) => playClip(audio, 'test.mp3', 0.8, cancel.signal, () => {})
  const first = new AbortController()
  const pending = run(first)
  const old = audio.onended!
  first.abort()
  assert.equal(await pending, false)
  const second = run()
  old.call(audio, new Event('ended'))
  audio.onerror!(new Event('error'))
  assert.equal(await second, false)
  const third = run()
  audio.onended!(new Event('ended'))
  assert.equal(await third, true)
  audio.play = () => Promise.reject(new Error('blocked'))
  assert.equal(await run(), false)
})

test('each daily bonus is awarded once, preserving XP across year boundaries and gaps', () => {
  const dec = new Date(2026, 11, 31, 23, 45)
  let r = emptyRewards
  for (let i = 0; i < 11; i++) r = reward(r, 'correct', dec)
  for (let i = 0; i < 4; i++) r = reward(r, 'shadow', dec)
  assert.equal(r.xp, 33 + 20 + 20)
  assert.equal(r.streak, 1)
  assert.equal(today(r, '2027-1-1').shadows, 0)
  r = reward(r, 'attempt', new Date(2027, 0, 1))
  assert.equal(r.streak, 2)
  assert.equal(r.answers, 1)
  r = reward(r, 'correct', new Date(2027, 0, 3))
  assert.equal(r.streak, 1)
  assert.equal(r.best, 2)
  assert.equal(r.xp, 77)
})
