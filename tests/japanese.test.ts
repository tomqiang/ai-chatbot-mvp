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

test('listening vocabulary: ids are unique, every word has a topic, meaning and example', async () => {
  const { WORDS, VOCAB_TOPICS } = await import('../features/japanese/lib/vocab')
  const topics = new Set(VOCAB_TOPICS.map((t) => t.id))
  assert.equal(new Set(WORDS.map((w) => w.id)).size, WORDS.length)
  assert.ok(WORDS.length >= 500)
  // 进度按 id 存：这些 id 上线后不能改，服务器也只收这种格式的 id
  for (const id of ['v-mizu', 'v-taberu', 'v-ninja', 'v-yoru', 'v-hana', 'v-hana-2'])
    assert.ok(
      WORDS.some((w) => w.id === id),
      id,
    )
  for (const w of WORDS) assert.match(w.id, /^v-[a-z0-9-]{1,60}$/)
  const { NEW_ORDER, wordLevel } = await import('../features/japanese/lib/vocab')
  assert.equal(NEW_ORDER.length, WORDS.length)
  assert.equal(new Set(NEW_ORDER).size, WORDS.length)
  for (let i = 1; i < NEW_ORDER.length; i++) assert.ok(wordLevel(NEW_ORDER[i - 1]) <= wordLevel(NEW_ORDER[i]))
  for (const w of WORDS) {
    assert.ok(topics.has(w.t), w.id)
    assert.ok(w.kana && w.zh && w.ex && w.exZh, w.id)
  }
})

test('listening vocabulary scheduling: forgotten words come back the same day, known words get longer gaps', async () => {
  const { review, DAY } = await import('../features/japanese/lib/srs')
  const start = new Date(2026, 11, 18, 10).getTime()
  const forgot = review(undefined, 1, start)
  assert.equal(forgot.due, start)
  const relearned = review(forgot, 3, start + 5 * 60000)
  assert.ok(relearned.due - start <= DAY, 'a word forgotten today comes back tomorrow')
  let card = review(undefined, 3, start)
  let gap = 0
  for (let i = 0; i < 3; i++) {
    const next = card.due - card.last
    assert.ok(next > gap)
    gap = next
    card = review(card, 3, card.due + 9 * 3600000)
  }
})

test('listening vocabulary audio: every word listed as having audio has both clips on disk', async () => {
  const { VOCAB_AUDIO, wordClip, exampleClip } = await import('../features/japanese/lib/vocabAudio')
  const { WORDS } = await import('../features/japanese/lib/vocab')
  const ids = new Set(WORDS.map((w) => w.id))
  assert.equal(VOCAB_AUDIO.size, ids.size)
  for (const id of VOCAB_AUDIO) {
    assert.ok(ids.has(id), id)
    for (const url of [wordClip(id), exampleClip(id)]) {
      assert.ok(url, id)
      assert.ok(statSync('public' + url!).size > 1000, url!)
    }
  }
})

test('listening vocabulary: known words leave the schedule, target date spreads new words', async () => {
  const { review, markKnown, unmarkKnown, goalPerDay, finishDay, DAY } = await import('../features/japanese/lib/srs')
  const now = new Date(2026, 11, 18, 10).getTime()
  // 没学过直接标熟知：不再复习，取消后当回新词
  const k = markKnown(undefined, now)
  assert.equal(k.known, true)
  assert.ok(k.due > now + 3650 * DAY)
  assert.equal(k.reps, 0)
  assert.equal(unmarkKnown(k, now + 1), undefined)
  // 学过再标熟知：保留次数，取消后今天就复习
  const learned = review(undefined, 3, now)
  const k2 = markKnown(learned, now + 1000)
  assert.equal(k2.reps, 1)
  assert.equal(k2.first, learned.first)
  const back = unmarkKnown(k2, now + 2000)
  assert.ok(back && back.known === false && back.due <= now + 2000)
  // 剩 100 个词，10 天后（含今天共 11 天）学完：每天 10 个；太远至少 5 个，太近最多 100 个
  assert.equal(goalPerDay('2026-12-28', 100, 0, now), 10)
  assert.equal(goalPerDay('2027-12-28', 100, 0, now), 5)
  assert.equal(goalPerDay('2026-12-18', 1000, 0, now), 100)
  // 今天已经学了 10 个，剩 90 个，每天 10 个：今天学完，再 9 天
  const end = finishDay(90, 10, 10, now)
  assert.equal(Math.round((end - new Date(2026, 11, 18).getTime()) / DAY), 9)
})

test('guided kana lesson resumes, retries a mistake only once and schedules spaced review', async () => {
  const { buildSession, advance, dueKeys, mark, extraReview, course } = await import('../features/japanese/lib/journey')
  const now = new Date(2026, 11, 18, 9).getTime()
  const s = buildSession({ kana: {} }, now)
  assert.equal(s.steps.length, 30)
  for (const kind of ['learn', 'read', 'listen']) assert.equal(s.steps.filter((x) => x.kind === kind).length, 10)
  assert.equal(course.length, ALL_KANA.length * 2)
  assert.equal(new Set(course.map((c) => c.key)).size, course.length)
  const state: import('../features/japanese/lib/journey').Study = { kana: {}, journey: s }
  let p = state
  for (let i = 0; i < 5; i++) p = advance(p, p.journey!, true, now)
  assert.equal(p.rewards, undefined)
  assert.equal(buildSession(p, now), p.journey)
  const wrong = s.steps[5].key
  while (p.journey!.cursor < p.journey!.steps.length) {
    p = advance(p, p.journey!, p.journey!.steps[p.journey!.cursor].key !== wrong, now)
  }
  assert.equal(p.journey!.steps.length, 31)
  assert.equal(p.journey!.steps[30]?.kind, 'retry')
  assert.equal(p.journey!.right, 18)
  assert.equal(dueKeys(p.kana, now + 599999).length, 0)
  assert.equal(extraReview(p.journey!, p.kana, now + 600000).steps.length, 41)
  assert.equal(buildSession(p, now + 86400000).number, 2)
  const first = mark(undefined, true, now)
  assert.equal(mark(first, true, now + 1).due, first.due)
  const second = mark(first, true, first.due!)
  assert.equal(new Date(second.due!).getHours(), 19)
  assert.equal(mark(second, false, now).due, now + 600000)
  assert.equal(buildSession({ kana: { 'h:a': { score: 3, at: 1 } } }, now).steps[0].kind, 'review')
})

test('guided words unlock with the right script, and choices never repeat a sound', async () => {
  const { available, course, optionsFor, buildSession, spell } = await import('../features/japanese/lib/journey')
  const { words } = await import('../features/japanese/lib/words')
  const { sameSound } = await import('../features/japanese/lib/kana')
  const s = buildSession({ kana: {} }, Date.now())
  const deck = Object.fromEntries(course.map((c) => [c.key, { score: 1, at: 0 }]))
  assert.equal(available(deck).length, words.length)
  assert.deepEqual(spell('かお'), ['h:ka', 'h:o'])
  assert.equal(spell('にんじゅつ').length, 4)
  assert.ok(spell('サイタマ').every((k) => k.startsWith('k:')))
  for (const { key } of course) {
    const options = optionsFor({ key, kind: 'listen' }, deck, s)
    assert.equal(options.length, 4)
    options.forEach((o, i) => assert.ok(!options.slice(0, i).some((x) => sameSound(o, x))))
  }
  for (const [id] of words) for (const v of VOICES) assert.ok(statSync('public' + clipUrl(v.id, 'word-' + id)).size > 2000)
})

test('a target date that has passed stops rushing new words', async () => {
  const { goalPassed } = await import('../features/japanese/lib/srs')
  const now = new Date(2026, 11, 22, 10).getTime()
  assert.equal(goalPassed('2026-12-21', now), true)
  assert.equal(goalPassed('2026-12-22', now), false)
  assert.equal(goalPassed('2026-12-23', now), false)
})

test('after every kana is learned, a new day builds a review-only session', async () => {
  const { buildSession, course } = await import('../features/japanese/lib/journey')
  const now = new Date(2026, 11, 18, 9).getTime()
  const kana = Object.fromEntries(course.map((c) => [c.key, { score: 3, at: now - 86400000, due: now - 1 }]))
  const s = buildSession({ kana } as never, now)
  assert.ok(s.steps.length > 0)
  assert.ok(s.steps.every((step) => step.kind !== 'learn'))
})
