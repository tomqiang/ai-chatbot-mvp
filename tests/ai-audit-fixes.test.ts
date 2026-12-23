import test from 'node:test'
import assert from 'node:assert/strict'
import { chatParams, STRONG_MODEL } from '../shared/lib/aiModel'
import { estimateCostUsd } from '../shared/lib/aiUsage'
import { cachedSummaryBeforeDay, diaryModel, storyModel } from '../features/story/llm/openaiHelper'
import { WORKOUT_SUMMARY_MODEL, coachFacts } from '../features/workout/lib/summary'
import { workoutAnalysisModel, workoutCoachModel } from '../features/workout/lib/parse'
import { diaryBackoffMs, diaryInBackoff } from '../features/adventure/store'
import { buildSystemPrompt, enforceTruthLock, newGame } from '../features/interrogation/lib/engine'

function withEnv(vars: Record<string, string | undefined>, fn: () => void) {
  const saved = Object.fromEntries(Object.keys(vars).map((k) => [k, process.env[k]]))
  for (const [k, v] of Object.entries(vars)) {
    if (v === undefined) delete process.env[k]
    else process.env[k] = v
  }
  try {
    fn()
  } finally {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k]
      else process.env[k] = v
    }
  }
}

test('story, diary and weekly summary default to the strong model, env still overrides', () => {
  withEnv({ STORY_MODEL: undefined, DIARY_MODEL: undefined }, () => {
    assert.equal(storyModel(), 'gpt-6-sol')
    assert.equal(diaryModel(), 'gpt-6-sol')
  })
  withEnv({ STORY_MODEL: 'gpt-6-luna', DIARY_MODEL: 'gpt-5.6-sol' }, () => {
    assert.equal(storyModel(), 'gpt-6-luna')
    assert.equal(diaryModel(), 'gpt-5.6-sol')
  })
  // WORKOUT_SUMMARY_MODEL is read at module load; the test env does not set it.
  assert.equal(WORKOUT_SUMMARY_MODEL, STRONG_MODEL)
  // sol takes reasoning none + temperature like luna.
  assert.deepEqual(chatParams('gpt-6-sol', 3000, 0.6), {
    reasoning_effort: 'none',
    temperature: 0.6,
    max_completion_tokens: 3000,
  })
})

test('gpt-6-sol is priced as itself, with cached input at the cached rate', () => {
  assert.equal(estimateCostUsd('gpt-6-sol', 1_000_000, 1_000_000), 12)
  assert.equal(estimateCostUsd('gpt-6-sol-2026-12-01', 1_000_000, 0), 2)
  // Half the input cached: 0.5M * $2 + 0.5M * $0.2 = $1.10
  assert.ok(Math.abs(estimateCostUsd('gpt-6-sol', 1_000_000, 0, 500_000)! - 1.1) < 1e-9)
  // Cached count is clamped to the input size; models without a cached
  // price bill cached tokens at the normal input rate.
  assert.equal(estimateCostUsd('gpt-6-sol', 1_000_000, 0, 5_000_000), 0.2)
  assert.equal(estimateCostUsd('gpt-6-luna', 1_000_000, 0, 500_000), 0.1)
})

test('coach and analysis have their own model env, defaulting to the workout model', () => {
  withEnv({ WORKOUT_COACH_MODEL: undefined, WORKOUT_ANALYSIS_MODEL: undefined }, () => {
    assert.equal(workoutCoachModel(), 'gpt-6-luna')
    assert.equal(workoutAnalysisModel(), 'gpt-6-luna')
  })
  withEnv({ WORKOUT_COACH_MODEL: 'gpt-6-sol', WORKOUT_ANALYSIS_MODEL: 'gpt-4o-mini' }, () => {
    assert.equal(workoutCoachModel(), 'gpt-6-sol')
    // A retired model falls back instead of breaking the feature.
    assert.equal(workoutAnalysisModel(), 'gpt-6-luna')
  })
})

test('rewrite summary comes from the previous chapter cache when present', () => {
  const entries = [
    { day: 1, summaryAfter: '第一天之后' },
    { day: 2, summaryAfter: '第二天之后' },
    { day: 3 },
  ]
  assert.equal(cachedSummaryBeforeDay(entries, 3), '第二天之后')
  assert.equal(cachedSummaryBeforeDay(entries, 4), null)
  assert.equal(cachedSummaryBeforeDay([{ day: 2, summaryAfter: '  ' }], 3), null)
})

test('diary failure backoff grows, caps, and resets when the material changes', () => {
  assert.equal(diaryBackoffMs(1), 30 * 60_000)
  assert.equal(diaryBackoffMs(2), 60 * 60_000)
  assert.equal(diaryBackoffMs(20), 6 * 60 * 60_000)
  const now = new Date('2026-12-22T12:00:00Z')
  const failure = { at: now.getTime() - 10 * 60_000, fingerprint: 'a', count: 1 }
  assert.equal(diaryInBackoff(failure, 'a', now), true)
  assert.equal(diaryInBackoff(failure, 'b', now), false)
  assert.equal(diaryInBackoff({ ...failure, at: now.getTime() - 31 * 60_000 }, 'a', now), false)
  assert.equal(diaryInBackoff(null, 'a', now), false)
})

test('coach facts keep candidates and trends only for the latest week', () => {
  const week = (label: string) => ({
    count: 1,
    facts: [
      `这周练了 3 天（${label}）。`,
      '健身 卧推 最近五周每周最好估算 1RM（lb）：100 → 100。',
      '候选建议（下周计划只能从这里挑）：\n- 卧推下次试 102.5 lb。',
    ].join('\n'),
  })
  const facts = coachFacts([week('旧'), week('新')])
  assert.match(facts, /这周练了 3 天（旧）/)
  assert.equal(facts.match(/候选建议/g)?.length, 1)
  assert.equal(facts.match(/最近五周每周最好/g)?.length, 1)
})

test('interrogation prompt only carries unlocked truth, never the full story', () => {
  const fresh = buildSystemPrompt(newGame(), { role: 'A', text: '昨晚几点睡的？' })
  for (const secret of ['当铺', '担保', '九点半', '九点五十', '花园', '欠了债', '出过后门'])
    assert.ok(!fresh.includes(secret), secret)
  const watch = buildSystemPrompt({ unlocked: ['clue_watch'] }, { role: 'A', text: '怀表呢？' })
  assert.ok(watch.includes('欠了债'))
  for (const secret of ['当铺', '担保', '九点半', '出过后门']) assert.ok(!watch.includes(secret), secret)
  // The question that touches a gate may already know that clue's fact.
  const touching = buildSystemPrompt(newGame(), { role: 'B', text: '后院的泥脚印怎么解释？' })
  assert.ok(touching.includes('出过后门'))
  assert.ok(!touching.includes('欠了债'))
})

test('truth lock blocks debt, guarantee and timeline leaks before they unlock', () => {
  const s = newGame()
  const q = { role: 'A' as const, text: '昨晚吃了什么？' }
  const reply = (text: string) => enforceTruthLock({ reply: text, emotion: 'calm', stress_delta: 0 }, s, q).reply
  for (const leak of [
    '我欠了债，债主天天上门。',
    '我是替儿子担保才欠的钱。',
    '九点半我进书房拿了东西。',
    '表我拿去当铺了。',
  ])
    assert.notEqual(reply(leak), leak, leak)
  // An honest denial about debt is not a leak.
  assert.equal(reply('我没欠谁的钱，警官。'), '我没欠谁的钱，警官。')
})
