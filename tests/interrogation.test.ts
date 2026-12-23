import test from 'node:test'
import assert from 'node:assert/strict'
import {
  BREAK_POINT,
  MAX_TURNS,
  REPLY_MAX,
  TRUTH,
  addMemo,
  applyTurn,
  buildTurnPrompt,
  enforceTruthLock,
  mockTurn,
  newGame,
  visibleEvidence,
  type GameState,
  type Question,
} from '../features/interrogation/lib/engine'

function play(state: GameState, q: Question) {
  return applyTurn(state, q, mockTurn(state, q))
}

test('repetition across roles loses its effect but new evidence changes the question', () => {
  let s = play(newGame(), { role: 'A', text: '怀表呢？' })
  const q = { role: 'B' as const, text: '怀表呢!' }
  assert.equal(enforceTruthLock({ stress_delta: 15 }, s, q).stress_delta, 0)
  s = play(s, q)
  assert.equal(mockTurn(s, q).stress_delta, -4)
  s = play(s, { ...q, evidenceId: 'ev_mud' })
  assert.ok(s.unlocked.includes('clue_mud'))
  const followup = mockTurn(s, { role: 'A', text: '一直在厨房？', evidenceId: 'ev_testimony' })
  assert.match(followup.reply, /出门|我说/) // 压力够高时这一问直接招供也算过
})

test('the questioning cannot leak the second clue after learning about debt', () => {
  const s = play(newGame(), { role: 'A', text: '怀表呢？' })
  assert.doesNotMatch(mockTurn(s, { role: 'B', text: '说实话！' }).reply, /出过门/)
})

test('a good A/B rhythm breaks 老陈 well inside ten turns', () => {
  let s = newGame()
  s = play(s, { role: 'A', text: '陈叔，您看看这块怀表', evidenceId: 'ev_watch_photo' })
  assert.deepEqual(s.unlocked, ['clue_watch'])
  assert.equal(s.speaker, 'B')
  s = play(s, { role: 'B', text: '那后院的泥脚印怎么解释？', evidenceId: 'ev_mud' })
  assert.deepEqual(s.unlocked, ['clue_watch', 'clue_mud'])
  assert.equal(s.emotion, 'nervous')
  s = play(s, { role: 'A', text: '我理解您的难处，是为了家人吧' })
  s = play(s, { role: 'B', text: '九点半你到底在不在书房？' })
  assert.equal(s.status, 'confession')
  assert.equal(s.log.at(-1)?.text, TRUTH.confession)
  assert.ok(s.stress >= BREAK_POINT)
  assert.ok(s.turn < MAX_TURNS)
})

test('clues stay locked until their gate is touched', () => {
  let s = newGame()
  for (const text of ['你昨晚几点睡的？', '说实话！你在撒谎！', '你认识沈先生多久了？']) {
    s = play(s, { role: s.speaker, text })
  }
  assert.deepEqual(s.unlocked, [])
  assert.equal(s.status, 'playing')
})

test('running out of turns without a confession loses the game', () => {
  let s = newGame()
  for (let i = 0; i < MAX_TURNS; i++) s = play(s, { role: s.speaker, text: '今天天气怎么样？' })
  assert.equal(s.status, 'failed')
  const after = play(s, { role: 'A', text: '怀表呢？' })
  assert.equal(after, s, 'a finished game does not change')
})

test("a detective cannot present the partner's private evidence", () => {
  const s = newGame()
  assert.ok(!visibleEvidence(s, 'A').some((e) => e.id === 'ev_mud'))
  const turn = mockTurn(s, { role: 'A', text: '你看这个', evidenceId: 'ev_mud' })
  assert.equal(turn.unlocked_clue, null)
})

test('the truth lock overrides a model that leaks, lies or jumps ahead', () => {
  const s = newGame()
  const q: Question = { role: 'B', text: '你昨晚吃了什么？' }
  const t = enforceTruthLock(
    { reply: '好吧我承认，我拿了怀表去当铺，人也是我杀的', emotion: 'happy', stress_delta: 90, unlocked_clue: 'clue_watch', game_status: 'confession' },
    s,
    q
  )
  assert.equal(t.unlocked_clue, null)
  assert.equal(t.game_status, 'playing')
  assert.ok(t.stress_delta <= 10)
  assert.ok(!/当铺|杀/.test(t.reply))
  assert.ok(['calm', 'nervous', 'angry', 'broken'].includes(t.emotion))
})

test('the truth lock unlocks a gate the model forgot, and trims long replies', () => {
  const s = newGame()
  const t = enforceTruthLock(
    { reply: '后院'.repeat(50), emotion: 'calm', stress_delta: 0, unlocked_clue: null, game_status: 'playing' },
    s,
    { role: 'B', text: '后院那串泥脚印是谁的？' }
  )
  assert.equal(t.unlocked_clue, 'clue_mud')
  assert.equal(t.emotion, 'nervous')
  assert.ok(t.stress_delta >= 12)
  assert.ok([...t.reply].length <= REPLY_MAX)
})

test('garbage from the model still gives a playable turn', () => {
  const s = newGame()
  const t = enforceTruthLock('not json', s, { role: 'A', text: '您还好吗？' })
  assert.equal(typeof t.reply, 'string')
  assert.ok(t.reply.length > 0)
})

test('the private memo never reaches the model', () => {
  let s = newGame()
  s = addMemo(s, 'A', '秘密计划：下一轮出示怀表')
  assert.equal(s.memo.length, 1)
  assert.ok(!buildTurnPrompt(s, { role: 'A', text: '你好' }).includes('秘密计划'))
})

test('an honest denial keeps the model\'s own words, a hidden admission does not', () => {
  const s = newGame()
  const q: Question = { role: 'A', text: '你昨晚吃了什么？' }
  const reply = (text: string) => enforceTruthLock({ reply: text, emotion: 'calm', stress_delta: 0 }, s, q).reply
  for (const text of [
    '我没有杀老爷，我伺候他三十年了。', '不是我害的，您要相信我。', '我哪敢撬老爷的保险柜。', '我……我害怕啊，警官。', '我从未对老爷动手。',
    '我怎么知道谁杀了老爷？', '我听说老爷被害，腿都软了。', '我不是杀人凶手！', '你们怀疑我杀人，拿证据来。', '您最厉害，我说不过您。', '我怎么会害老爷呢？',
  ])
    assert.equal(reply(text), text)
  for (const text of [
    '是我杀的。', '人是我害的', '我杀了老爷', '我不小心杀了他', '我不该害他的', '我没想杀他，可是……', '我撬了保险柜', '我，我动手了', '我没杀错人',
    '我没有杀老爷，是我撬的柜子', '他是被我杀的', '我把老爷害死了', '是我，动的手', '我有同伙',
  ])
    assert.notEqual(reply(text), text)
})

test('natural questions win without knowing the trigger words', () => {
  // 不懂机关的自然玩家：问时间线、去向、钱，全程没说「怀表/后院」标准词。
  const script: Question[] = [
    { role: 'A', text: '陈叔，昨晚九点以后您都在哪儿？' },
    { role: 'B', text: '十点的时候您在干什么？' },
    { role: 'A', text: '沈先生平时对您怎么样？' },
    { role: 'B', text: '您最后一次见到沈先生是什么时候？' },
    { role: 'A', text: '厨房里都有谁能证明您在那儿？' },
    { role: 'B', text: '您昨晚有没有离开过厨房？' },
    { role: 'A', text: '您家里最近有什么难处吗？' },
    { role: 'B', text: '失踪的那块表您见过吗？' },
    { role: 'A', text: '您再想想，还有什么没说的？' },
    { role: 'B', text: '老陈，你到底瞒了什么？' },
  ]
  let s = newGame()
  for (const q of script) {
    if (s.status !== 'playing') break
    s = play(s, q)
  }
  assert.equal(s.status, 'confession')
  assert.ok(s.turn <= MAX_TURNS)
})

test('random off-topic questions still lose', () => {
  const script = ['今天天气怎么样？', '你喜欢吃什么？', '沈先生喜欢什么茶？', '庄园里有几个人？', '你几点起床？', '厨房在哪儿？', '你会做饭吗？', '老爷的狗叫什么？', '你今年多大？', '花园里种了什么？']
  let s = newGame()
  script.forEach((text, i) => {
    s = play(s, { role: i % 2 ? 'B' : 'A', text })
  })
  assert.equal(s.status, 'failed')
  assert.deepEqual(s.unlocked, [])
})

test('the truth lock floors stingy model deltas on relevant questions', () => {
  const s = newGame()
  const t = enforceTruthLock({ reply: '我记不清了。', emotion: 'calm', stress_delta: -5 }, s, { role: 'B', text: '您昨晚有没有离开过厨房？' })
  assert.equal(t.unlocked_clue, 'clue_mud')
  assert.ok(t.stress_delta >= 12)
  const s2 = play(s, { role: 'A', text: '您最近缺钱吗？' })
  const t2 = enforceTruthLock({ reply: '别问了。', emotion: 'calm', stress_delta: -8 }, s2, { role: 'B', text: '十点的时候您在干什么？' })
  assert.ok(t2.stress_delta >= 5, 'timeline questions always move the needle')
  assert.ok(s2.stress + t2.stress_delta >= 30, 'stress never falls back below the clue floor')
})
