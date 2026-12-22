'use client'

import { accountKey } from '@/shared/lib/accountClient'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { animeName } from '../lib/phrases'
import { NEW_ORDER, VOCAB_TOPICS, WORDS, exampleSay, wordSay, wordText, type Word } from '../lib/vocab'
import {
  DAY,
  finishDay,
  goalPassed,
  goalPerDay,
  intervalDays,
  isDue,
  isSolid,
  markKnown,
  unmarkKnown,
  retrievability,
  review,
  sameDay,
  startOfDay,
  type Card,
  type Rating,
} from '../lib/srs'
import { exampleClip, VOCAB_AUDIO, VOCAB_AUDIO_VOICE, wordClip } from '../lib/vocabAudio'
import { useListening, type Speech } from './useSpeech'
import { DataPage, WordList } from './VocabExtras'
import styles from './japanese.module.css'

// 听词：学法照着墨墨背单词来。先只听声音，自己判断认识、模糊还是忘记，再看意思和例句。
// 忘记和模糊的词这一轮里隔几个词再出现，直到选「认识」；认识的词按记忆曲线排到以后复习。

export type VocabCards = Record<string, Card>

const BY_ID = new Map(WORDS.map((w) => [w.id, w]))
const readings = new Map<string, number>()
for (const w of WORDS) readings.set(w.kana, (readings.get(w.kana) ?? 0) + 1)
const NEW_CHOICES = [10, 20, 30, 50]
const RETRY_GAP = 4 // 没记住的词，隔几个词再出现
const MAX_REVIEWS = 200

type Phase = { kind: 'idle' } | { kind: 'study' } | { kind: 'done' }
type Page = 'study' | 'list' | 'data'
const PAGES: [Page, string][] = [
  ['study', '背词'],
  ['list', '词表'],
  ['data', '数据'],
]

function PlayIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
      <path d="M5 3.2v9.6c0 .5.5.8.9.5l7.4-4.8c.4-.2.4-.8 0-1L5.9 2.7c-.4-.3-.9 0-.9.5Z" fill="currentColor" />
    </svg>
  )
}

function topicName(id: string) {
  return VOCAB_TOPICS.find((t) => t.id === id)?.name ?? id
}

// 今天第一次学的新词（没学就直接标熟知的不算）
function countLearnedToday(cards: VocabCards, now: number) {
  return Object.entries(cards).filter(([id, c]) => BY_ID.has(id) && c.reps > 0 && sameDay(c.first, now)).length
}

// 设了目标日期就按日期算每天几个新词；没设，或者日期已经过了，就用选的数
export function dailyNew(cards: VocabCards, newPerDay: number, goal: string | undefined, now: number) {
  const remaining = WORDS.filter((w) => !cards[w.id]).length
  const learnedToday = countLearnedToday(cards, now)
  const perDay = goal && !goalPassed(goal, now) ? goalPerDay(goal, remaining, learnedToday, now) : newPerDay
  return { perDay, remaining, finish: remaining > 0 ? finishDay(remaining, perDay, learnedToday, now) : null }
}

// 今天要复习的词和还能学的新词
function plan(cards: VocabCards, limit: number, topic: string, now: number) {
  const due = WORDS.filter((w) => cards[w.id] && isDue(cards[w.id], now))
    .sort((a, b) => cards[a.id].due - cards[b.id].due)
    .slice(0, MAX_REVIEWS)
  const learnedToday = countLearnedToday(cards, now)
  let newLeft = Math.max(0, limit - learnedToday)
  // 复习多的时候少学新词，免得越积越多（墨墨也是这样调新词数量的）
  const cut = due.length > 60 ? Math.ceil((due.length - 60) / 2) : 0
  const reduced = cut > 0 && newLeft > 0
  newLeft = Math.max(0, newLeft - cut)
  // 新词按 NEW_ORDER：先学最常用的一级，各话题轮流出；选了话题就只出这个话题的词
  const fresh = NEW_ORDER.filter((w) => !cards[w.id] && (topic === 'all' || w.t === topic))
  return { due, fresh, newLeft, learnedToday, reduced }
}

export function VocabSection({
  cards,
  newPerDay,
  setNewPerDay,
  onRate,
  onMark,
  onFocusChange,
  stars,
  onStar,
  goal,
  setGoal,
  audio,
  loaded,
}: {
  cards: VocabCards
  newPerDay: number
  setNewPerDay: (n: number) => void
  onRate: (id: string, card: Card, rating: Rating, correction?: boolean) => void
  onMark: (id: string, card: Card | undefined, rating: 0 | 4) => void
  onFocusChange?: (focus: boolean) => void
  stars: Set<string>
  onStar: (id: string) => void
  goal: string | undefined
  setGoal: (goal: string | undefined) => void
  audio: Speech
  loaded: boolean
}) {
  const [topic, setTopic] = useState('all')
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' })
  const [queue, setQueue] = useState<string[]>([])
  const [turn, setTurn] = useState(0)
  const [rated, setRated] = useState<Rating | null>(null)
  const [before, setBefore] = useState<Card | undefined>(undefined) // 打分前的状态，「记错了」用
  const [stats, setStats] = useState({ reviews: 0, fresh: 0, again: 0, seen: new Set<string>() })
  const [now, setNow] = useState(() => Date.now())
  // 专注模式：只显示当前的词，话题和曲线点开才看。触屏（iPad）默认打开。
  const [focus, setFocus] = useState(false)
  const [sheet, setSheet] = useState<'topics' | 'curve' | null>(null)
  const [page, setPage] = useState<Page>('study')
  const [hint, setHint] = useState(false) // 选了模糊，先听例句再决定
  // 这一轮里已经先学过一遍的新词：第一次出现直接给意思，没有「忘记」；隔几个词再出现时才用三个按钮考
  const [introduced, setIntroduced] = useState<Set<string>>(new Set())
  // 刚标了熟知的词，可以撤销
  const [undo, setUndo] = useState<{ id: string; prev: Card | undefined } | null>(null)

  useEffect(() => {
    const saved = window.localStorage.getItem(accountKey('jp-vocab-topic'))
    if (saved && (saved === 'all' || VOCAB_TOPICS.some((t) => t.id === saved))) setTopic(saved)
    const savedFocus = window.localStorage.getItem(accountKey('jp-vocab-focus'))
    setFocus(savedFocus ? savedFocus === '1' : window.matchMedia('(pointer: coarse)').matches)
    const timer = setInterval(() => setNow(Date.now()), 60000)
    return () => clearInterval(timer)
  }, [])

  // 专注模式时外面的声音条和大分页也藏起来，整屏只剩背词
  useEffect(() => {
    onFocusChange?.(focus)
  }, [focus, onFocusChange])
  useEffect(() => () => onFocusChange?.(false), [onFocusChange])

  const daily = useMemo(() => dailyNew(cards, newPerDay, goal, now), [cards, newPerDay, goal, now])
  const today = useMemo(() => plan(cards, daily.perDay, topic, now), [cards, daily.perDay, topic, now])
  const word = phase.kind === 'study' ? BY_ID.get(queue[0]) : undefined
  // The memory panel also appears inside the focus-mode sheet. Keep the answer hidden in both.
  const visibleWord = word && (rated || (!cards[word.id] && !introduced.has(word.id))) ? word : undefined

  const start = (extraNew = 0) => {
    const t = Date.now()
    const p = plan(cards, dailyNew(cards, newPerDay, goal, t).perDay, topic, t)
    // 「再学 10 个」只加新词，不受每天新词数的限制
    const ids = extraNew
      ? p.fresh.slice(0, extraNew).map((w) => w.id)
      : [...p.due.map((w) => w.id), ...p.fresh.slice(0, p.newLeft).map((w) => w.id)]
    setNow(t)
    if (ids.length === 0) return
    setQueue(ids)
    setRated(null)
    setHint(false)
    setUndo(null)
    setIntroduced(new Set())
    setTurn((n) => n + 1)
    setStats({ reviews: 0, fresh: 0, again: 0, seen: new Set() })
    setPhase({ kind: 'study' })
  }

  const pickTopic = (id: string) => {
    setTopic(id)
    setSheet(null)
    window.localStorage.setItem(accountKey('jp-vocab-topic'), id)
  }

  const toggleFocus = () => {
    window.localStorage.setItem(accountKey('jp-vocab-focus'), focus ? '0' : '1')
    setFocus(!focus)
    setSheet(null)
  }

  useEffect(() => {
    if (!sheet) return
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSheet(null)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [sheet])

  const rate = useCallback(
    (r: Rating) => {
      if (!word || rated) return
      const prev = cards[word.id]
      const next = review(prev, r)
      setBefore(prev)
      setRated(r)
      setHint(false)
      setUndo(null)
      onRate(word.id, next, r)
      setStats((s) => {
        const first = !s.seen.has(word.id)
        const seen = new Set(s.seen).add(word.id)
        return {
          seen,
          reviews: s.reviews + (first && prev ? 1 : 0),
          fresh: s.fresh + (first && !prev ? 1 : 0),
          again: s.again + (r < 3 ? 1 : 0),
        }
      })
      // 看详情时把词和例句连着读一遍
      void audio.run(
        [
          { text: wordSay(word), clip: wordClip(word.id) },
          { text: exampleSay(word), clip: exampleClip(word.id) },
        ],
        'vocab-detail',
      )
    },
    [word, rated, cards, onRate, audio],
  )

  // 选了「认识」，看了意思发现想错了
  const wrong = useCallback(() => {
    if (!word || rated !== 3) return
    const next = review(before, 1)
    setRated(1)
    onRate(word.id, next, 1, true)
    setStats((s) => ({ ...s, again: s.again + 1 }))
  }, [word, rated, before, onRate])

  const advance = useCallback(() => {
    if (!word || !rated) return
    audio.stop()
    const rest = queue.slice(1)
    if (rated < 3) rest.splice(Math.min(rest.length, RETRY_GAP), 0, word.id)
    setRated(null)
    setBefore(undefined)
    setHint(false)
    setUndo(null)
    setTurn((n) => n + 1)
    if (rest.length === 0) {
      setQueue([])
      setNow(Date.now())
      setPhase({ kind: 'done' })
    } else setQueue(rest)
  }, [word, rated, queue, audio])

  // 新词第一次出现：看完意思点「记住了」，这时还不存进度，隔几个词再考一次，第一次打分才开始记忆曲线
  const learned = useCallback(() => {
    if (!word) return
    audio.stop()
    setIntroduced((s) => new Set(s).add(word.id))
    const rest = queue.slice(1)
    rest.splice(Math.min(rest.length, RETRY_GAP), 0, word.id)
    setUndo(null)
    setTurn((n) => n + 1)
    setQueue(rest)
  }, [word, queue, audio])

  // 模糊：先只听例句（不看中文），再决定想起来没有
  const fuzzy = useCallback(() => {
    if (!word || rated) return
    setHint(true)
    void audio.speak(exampleSay(word), undefined, exampleClip(word.id))
  }, [word, rated, audio])

  // 熟知：这个词已经会了，以后不再出现。保留已经打过的分数和复习次数。
  const known = useCallback(() => {
    if (!word) return
    audio.stop()
    const prev = cards[word.id]
    onMark(word.id, markKnown(prev), 4)
    setUndo({ id: word.id, prev })
    const rest = queue.filter((id) => id !== word.id)
    setRated(null)
    setBefore(undefined)
    setHint(false)
    setTurn((n) => n + 1)
    if (rest.length === 0) {
      setQueue([])
      setNow(Date.now())
      setPhase({ kind: 'done' })
    } else setQueue(rest)
  }, [word, cards, queue, onMark, audio])

  // 撤销熟知：写回原来的状态，这个词放回下一个
  const undoKnown = useCallback(() => {
    if (!undo) return
    onMark(undo.id, undo.prev, 0)
    setQueue((q) => [undo.id, ...q.filter((id) => id !== undo.id)])
    setUndo(null)
    setRated(null)
    setHint(false)
    setTurn((n) => n + 1)
    setPhase({ kind: 'study' })
  }, [undo, onMark])

  // 词表里标熟知或取消
  const listKnown = useCallback(
    (w: Word, on: boolean) => {
      const card = cards[w.id]
      if (on) onMark(w.id, markKnown(card), 4)
      else if (card) onMark(w.id, unmarkKnown(card), 0)
    },
    [cards, onMark],
  )

  const switchPage = (next: Page) => {
    audio.stop()
    setSheet(null)
    setPage(next)
    window.scrollTo({ top: 0 })
  }

  const pageTabs = (
    <div className={styles.vocabPages} role="tablist" aria-label="听词">
      {PAGES.map(([id, name]) => (
        <button key={id} type="button" role="tab" aria-selected={page === id} className={page === id ? styles.vocabPageOn : styles.vocabPage} onClick={() => switchPage(id)}>
          {name}
        </button>
      ))}
    </div>
  )

  if (page !== 'study') {
    return (
      <>
        {pageTabs}
        <div className={styles.vocabWide}>
          {page === 'list' ? (
            <WordList cards={cards} stars={stars} onStar={onStar} onKnown={listKnown} audio={audio} />
          ) : (
            <DataPage cards={cards} goal={goal && !goalPassed(goal, now) ? goal : undefined} perDay={daily.perDay} finish={daily.finish} />
          )}
        </div>
      </>
    )
  }

  // 专注模式只显示背词，分页藏起来；点「显示面板」退出专注模式就能看到词表和数据
  return (
    <>
    {!focus && pageTabs}
    <div className={`${styles.vocab} ${focus ? styles.vocabFocus : ''}`}>
      {focus ? (
        <div className={styles.vocabBar}>
          <button type="button" onClick={() => setSheet('topics')}>
            话题：{topic === 'all' ? '全部' : topicName(topic)}
          </button>
          <button type="button" onClick={() => setSheet('curve')}>
            记忆曲线和计划
          </button>
          <button type="button" className={styles.vocabBarEnd} onClick={toggleFocus}>
            显示面板
          </button>
        </div>
      ) : (
        <aside className={styles.vocabLeft}>
          <TopicPanel cards={cards} topic={topic} pickTopic={pickTopic} />
        </aside>
      )}

      <section className={styles.vocabMain}>
        {!focus && (
          <div className={styles.vocabModeRow}>
            <button type="button" onClick={toggleFocus}>
              专注模式
            </button>
          </div>
        )}
        {focus && audio.error && <p className={styles.error} role="alert">{audio.error}</p>}
        {undo && phase.kind !== 'idle' && (
          <div className={styles.vocabUndo} role="status">
            <span>
              已标为熟知：<span lang="ja">{BY_ID.get(undo.id) ? wordText(BY_ID.get(undo.id)!) : ''}</span>，以后不再出现
            </span>
            <button type="button" onClick={undoKnown}>
              撤销
            </button>
          </div>
        )}
        {phase.kind === 'idle' && (
          <Start
            today={today}
            newPerDay={newPerDay}
            setNewPerDay={setNewPerDay}
            goal={goal}
            setGoal={setGoal}
            daily={daily}
            topic={topic}
            loaded={loaded}
            onStart={() => start()}
          />
        )}
        {phase.kind === 'study' && word && (
          <StudyCard
            key={turn}
            word={word}
            turn={turn}
            card={cards[word.id]}
            isNew={rated ? !before : !cards[word.id]}
            learn={!rated && !cards[word.id] && !introduced.has(word.id)}
            retest={!cards[word.id] || (!!rated && !before)}
            onLearned={learned}
            left={queue.length}
            rated={rated}
            hint={hint}
            starred={stars.has(word.id)}
            audio={audio}
            onRate={rate}
            onFuzzy={fuzzy}
            onKnown={known}
            onStar={() => onStar(word.id)}
            onWrong={wrong}
            onNext={advance}
            onQuit={() => {
              audio.stop()
              setNow(Date.now())
              setPhase({ kind: 'done' })
            }}
          />
        )}
        {phase.kind === 'done' && (
          <Done
            stats={stats}
            today={today}
            onMore={() => start(10)}
            onBack={() => {
              setNow(Date.now())
              setPhase({ kind: 'idle' })
            }}
            onContinue={() => start()}
          />
        )}
      </section>

      {!focus && (
        <aside className={styles.vocabRight}>
          <CurvePanel word={visibleWord} card={visibleWord ? cards[visibleWord.id] : undefined} />
          <PlanPanel cards={cards} now={now} />
        </aside>
      )}

      {focus && sheet && (
        <div className={styles.vocabSheetBack} onClick={() => setSheet(null)}>
          <div className={styles.vocabSheet} role="dialog" aria-label={sheet === 'topics' ? '话题' : '记忆曲线和计划'} onClick={(e) => e.stopPropagation()}>
            <button type="button" className={styles.vocabSheetClose} onClick={() => setSheet(null)}>
              关闭
            </button>
            {sheet === 'topics' ? (
              <TopicPanel cards={cards} topic={topic} pickTopic={pickTopic} />
            ) : (
              <>
                <CurvePanel word={visibleWord} card={visibleWord ? cards[visibleWord.id] : undefined} />
                <PlanPanel cards={cards} now={now} />
              </>
            )}
          </div>
        </div>
      )}
    </div>
    </>
  )
}

// ---------- 开始前：今天的任务 ----------

function dateText(ms: number) {
  const d = new Date(ms)
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日`
}

function localDay(ms: number) {
  const d = new Date(ms)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function Start({
  today,
  newPerDay,
  setNewPerDay,
  goal,
  setGoal,
  daily,
  topic,
  loaded,
  onStart,
}: {
  today: ReturnType<typeof plan>
  newPerDay: number
  setNewPerDay: (n: number) => void
  goal: string | undefined
  setGoal: (goal: string | undefined) => void
  daily: ReturnType<typeof dailyNew>
  topic: string
  loaded: boolean
  onStart: () => void
}) {
  const fresh = Math.min(today.newLeft, today.fresh.length)
  const total = today.due.length + fresh
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.repeat || e.target instanceof HTMLButtonElement || document.querySelector('[role="dialog"]')) return
      if (e.key === 'Enter' && total > 0 && !(e.target instanceof HTMLSelectElement) && !(e.target instanceof HTMLInputElement)) onStart()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [total, onStart])

  return (
    <div className={styles.vocabCard}>
      <h1 className={styles.vocabTitle}>听词</h1>
      <p className={styles.sub}>只听声音，想想是什么意思。按记忆曲线安排复习，忘了的词会更常出现。</p>
      <div className={styles.vocabToday}>
        <div>
          <b>{today.due.length}</b>
          <span>要复习</span>
        </div>
        <div>
          <b>{fresh}</b>
          <span>新词</span>
        </div>
      </div>
      {today.reduced && <p className={styles.vocabNote}>今天要复习的词比较多，先少学几个新词。</p>}
      {fresh === 0 && today.newLeft > 0 && today.fresh.length === 0 && (
        <p className={styles.vocabNote}>{topic === 'all' ? '所有词都学过了。' : `「${topicName(topic)}」的词都学过了，可以换个话题。`}</p>
      )}
      {today.newLeft === 0 && !today.reduced && daily.remaining > 0 && (
        <p className={styles.vocabNote}>今天的 {daily.perDay} 个新词学完了，可以明天再来，或者学完后选「再学 10 个」。</p>
      )}
      <button type="button" className={styles.vocabStart} disabled={total === 0} onClick={onStart}>
        {total === 0 ? '今天没有要复习的词' : `开始（${total} 个词）`}
      </button>
      {goal ? (
        <div className={styles.vocabSetting}>
          {goalPassed(goal)
            ? `目标日期 ${dateText(new Date(goal + 'T00:00:00').getTime())} 已经过了，先按平时每天 ${daily.perDay} 个新词。可以定个新日期。`
            : `目标 ${dateText(new Date(goal + 'T00:00:00').getTime())} 学完，每天 ${daily.perDay} 个新词`}
          <button type="button" className={styles.chip} onClick={() => setGoal(undefined)}>
            取消目标
          </button>
        </div>
      ) : (
        <div className={styles.vocabSetting}>
          每天新词
          {NEW_CHOICES.map((n) => (
            <button key={n} type="button" className={`${styles.chip} ${n === newPerDay ? styles.chipOn : ''}`} onClick={() => setNewPerDay(n)}>
              {n}
            </button>
          ))}
        </div>
      )}
      <label className={styles.vocabSetting}>
        {goal ? '改目标日期' : '或者定个日期学完'}
        <input
          type="date"
          className={styles.vocabDate}
          min={localDay(Date.now() + DAY)}
          value={goal ?? ''}
          onChange={(e) => setGoal(/^\d{4}-\d{2}-\d{2}$/.test(e.target.value) ? e.target.value : undefined)}
        />
      </label>
      {daily.finish !== null ? (
        <p className={styles.vocabPanelNote}>
          还有 {daily.remaining} 个新词，照每天 {daily.perDay} 个，{dateText(daily.finish)}学完全部 {WORDS.length} 个。
          {goal && !goalPassed(goal) && daily.perDay >= 100 ? '每天最多排 100 个，目标可能来不及。' : ''}
        </p>
      ) : (
        <p className={styles.vocabPanelNote}>所有 {WORDS.length} 个词都学过了，接下来只复习。</p>
      )}
      {!loaded && <p className={styles.vocabNote}>进度没连上，这次学的不会保存。</p>}
      <p className={styles.vocabPanelNote}>
        {VOCAB_AUDIO.size > 0
          ? `听词的发音是 ${VOCAB_AUDIO_VOICE}，可在面板里调整语速。`
          : '听词暂时用浏览器自带的日语声音，可在面板里调整语速。'}
      </p>
      <p className={styles.keyHint}>回车 开始 · 学的时候 1 认识 · 2 模糊 · 3 忘记 · 空格 再听 · K 熟知</p>
    </div>
  )
}

// ---------- 学习卡片 ----------

function StudyCard({
  word,
  turn,
  card,
  isNew,
  left,
  rated,
  hint,
  learn,
  retest,
  onLearned,
  starred,
  audio,
  onRate,
  onFuzzy,
  onKnown,
  onStar,
  onWrong,
  onNext,
  onQuit,
}: {
  word: Word
  turn: number
  card: Card | undefined
  isNew: boolean
  left: number
  rated: Rating | null
  hint: boolean
  learn: boolean
  retest: boolean
  onLearned: () => void
  starred: boolean
  audio: Speech
  onRate: (r: Rating) => void
  onFuzzy: () => void
  onKnown: () => void
  onStar: () => void
  onWrong: () => void
  onNext: () => void
  onQuit: () => void
}) {
  const say = wordSay(word)
  // 新词第一次出现：连着读词和例句；其他时候只读词，听完才能打分
  const listening = useListening(audio, learn ? undefined : say, turn, wordClip(word.id))
  const canRate = listening.ready
  const ambiguous = (readings.get(word.kana) ?? 0) > 1
  const replay = useCallback(
    () => (learn ? audio.speak(say, undefined, wordClip(word.id)) : listening.replay()),
    [learn, audio, say, word, listening],
  )
  useEffect(() => {
    if (!learn) return
    void audio.run(
      [
        { text: say, clip: wordClip(word.id) },
        { text: exampleSay(word), clip: exampleClip(word.id) },
      ],
      'vocab-learn',
    )
    return audio.stop
    // 只在这张卡第一次出现时读一遍
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const playExample = useCallback(() => {
    void audio.speak(exampleSay(word), undefined, exampleClip(word.id))
  }, [audio, word])

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (el && (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA')) return
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || document.querySelector('[role="dialog"]')) return
      if (e.key === ' ') {
        e.preventDefault()
        void replay()
      } else if (e.key === 'e' || e.key === 'E') playExample()
      else if (e.key === 'k' || e.key === 'K') onKnown()
      else if (learn) {
        if (e.key === 'Enter' || e.key === 'ArrowRight') {
          e.preventDefault()
          onLearned()
        }
      }
      else if (!rated && hint && (e.key === '1' || e.key === '2')) onRate(e.key === '1' ? 2 : 1)
      else if (!rated && !hint && canRate && e.key === '2') onFuzzy()
      else if (!rated && !hint && canRate && (e.key === '1' || e.key === '3')) onRate((4 - Number(e.key)) as Rating)
      else if (rated && (e.key === 'Enter' || e.key === 'ArrowRight')) {
        e.preventDefault()
        onNext()
      } else if (rated === 3 && (e.key === 'x' || e.key === 'X')) onWrong()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [replay, playExample, rated, hint, learn, canRate, onRate, onFuzzy, onKnown, onLearned, onNext, onWrong])

  return (
    <div className={styles.vocabCard}>
      <div className={styles.vocabTop}>
        <span className={isNew ? styles.vocabTagNew : styles.vocabTagReview}>
          {learn ? '新词' : isNew && retest ? '新词 · 考一考' : isNew ? '新词' : card && card.lapses > 0 ? '容易忘的词' : '复习'}
        </span>
        <span className={styles.sub}>还剩 {left} 个</span>
        <button type="button" className={styles.vocabKnownBtn} onClick={onKnown} title="已经会了，以后不再出现（K）">
          熟知
        </button>
        <button type="button" className={styles.vocabQuit} onClick={onQuit}>
          先学到这里
        </button>
      </div>

      <button type="button" className={styles.bigPlay} onClick={() => void replay()} aria-label="再听一遍">
        <PlayIcon size={40} />
      </button>
      <button
        type="button"
        className={styles.vocabSlow}
        onClick={() => void (learn ? audio.speak(say, 0.65, wordClip(word.id)) : listening.replay(0.65))}
      >
        慢听 0.65×
      </button>
      {learn && (
        <div className={styles.vocabDetail}>
          <p className={styles.vocabWord}>
            <span lang="ja">{wordText(word)}</span>
            <button
              type="button"
              className={starred ? styles.vlStarOn : styles.vlStar}
              onClick={onStar}
              aria-label={starred ? '移出生词本' : '加入生词本'}
              aria-pressed={starred}
            >
              {starred ? '★' : '☆'}
            </button>
          </p>
          <p className={styles.vocabReading} lang="ja">
            {word.kanji ? `${word.kana} · ` : ''}
            {word.romaji}
          </p>
          <p className={styles.vocabZh}>{word.zh}</p>
          <button type="button" className={styles.vocabExample} onClick={playExample}>
            <span className={styles.vocabExPlay}>
              <PlayIcon size={12} />
            </span>
            <span>
              <span lang="ja" className={styles.vocabExJp}>
                {word.ex}
              </span>
              <span className={styles.vocabExZh}>{word.exZh}</span>
            </span>
          </button>
          {(word.anime?.length || word.songs?.length) && (
            <p className={styles.vocabSource}>
              {word.anime?.length ? <>常在{word.anime.map((a) => `《${animeName(a)}》`).join('')}里听到</> : null}
              {word.anime?.length && word.songs?.length ? ' · ' : null}
              {word.songs?.length ? <>YOASOBI {word.songs.map((s) => `《${s}》`).join('')}的歌名里有这个词</> : null}
            </p>
          )}
          <p className={styles.vocabResult}>新词先听几遍记一下，过几个词会再考你一次。早就会了可以点右上角「熟知」。</p>
          <div className={styles.vocabNextRow}>
            <button type="button" className={styles.vocabNext} onClick={onLearned}>
              记住了，下一个<span className={styles.vocabKey}>Enter</span>
            </button>
          </div>
        </div>
      )}
      {!learn && !rated && hint && (
        <>
          <p className={styles.cardHint}>听听这个词在句子里的用法，想起来了吗？</p>
          <button type="button" className={styles.tool} onClick={playExample}>
            再听例句 <span className={styles.vocabKey}>E</span>
          </button>
          <div className={styles.vocabRates}>
            <button type="button" className={`${styles.answer} ${styles.answerMid}`} onClick={() => onRate(2)}>
              想起来了<span className={styles.vocabKey}>1</span>
            </button>
            <button type="button" className={`${styles.answer} ${styles.answerBad}`} onClick={() => onRate(1)}>
              没想起来<span className={styles.vocabKey}>2</span>
            </button>
          </div>
        </>
      )}
      {!learn && !rated && !hint && (
        <>
          <p className={styles.cardHint}>{canRate
              ? ambiguous ? '有几个词读法相同，听例句再判断意思。' : '听到这个词，想起它的意思了吗？'
              : audio.position ? '正在播放…' : '点上面的按钮听发音'}</p>
          <button type="button" className={styles.tool} onClick={playExample}>
            {ambiguous ? '听例句辨义' : '想不起来？听例句'} <span className={styles.vocabKey}>E</span>
          </button>
          <div className={styles.vocabRates}>
            <button type="button" className={`${styles.answer} ${styles.answerGood}`} disabled={!canRate} onClick={() => onRate(3)}>
              认识<span className={styles.vocabKey}>1</span>
            </button>
            <button type="button" className={`${styles.answer} ${styles.answerMid}`} disabled={!canRate} onClick={onFuzzy}>
              模糊<span className={styles.vocabKey}>2</span>
            </button>
            <button type="button" className={`${styles.answer} ${styles.answerBad}`} disabled={!canRate} onClick={() => onRate(1)}>
              忘记<span className={styles.vocabKey}>3</span>
            </button>
          </div>
        </>
      )}

      {rated && (
        <div className={styles.vocabDetail}>
          <p className={styles.vocabWord}>
            <span lang="ja">{wordText(word)}</span>
            <button
              type="button"
              className={starred ? styles.vlStarOn : styles.vlStar}
              onClick={onStar}
              aria-label={starred ? '移出生词本' : '加入生词本'}
              aria-pressed={starred}
            >
              {starred ? '★' : '☆'}
            </button>
          </p>
          <p className={styles.vocabReading} lang="ja">
            {word.kanji ? `${word.kana} · ` : ''}
            {word.romaji}
          </p>
          <p className={styles.vocabZh}>{word.zh}</p>
          <button type="button" className={styles.vocabExample} onClick={() => void audio.speak(exampleSay(word), undefined, exampleClip(word.id))}>
            <span className={styles.vocabExPlay}>
              <PlayIcon size={12} />
            </span>
            <span>
              <span lang="ja" className={styles.vocabExJp}>
                {word.ex}
              </span>
              <span className={styles.vocabExZh}>{word.exZh}</span>
            </span>
          </button>
          {(word.anime?.length || word.songs?.length) && (
            <p className={styles.vocabSource}>
              {word.anime?.length ? <>常在{word.anime.map((a) => `《${animeName(a)}》`).join('')}里听到</> : null}
              {word.anime?.length && word.songs?.length ? ' · ' : null}
              {word.songs?.length ? <>YOASOBI {word.songs.map((s) => `《${s}》`).join('')}的歌名里有这个词</> : null}
            </p>
          )}
          <p className={styles.vocabResult}>
            {rated === 3 ? '记住了，按记忆曲线安排下次复习。' : '这个词等一会儿还会再出现。'}
          </p>
          <div className={styles.vocabNextRow}>
            {rated === 3 && (
              <button type="button" className={`${styles.answer} ${styles.answerBad}`} onClick={onWrong}>
                记错了<span className={styles.vocabKey}>X</span>
              </button>
            )}
            <button type="button" className={styles.vocabNext} onClick={onNext}>
              下一个<span className={styles.vocabKey}>Enter</span>
            </button>
          </div>
        </div>
      )}
      <p className={styles.keyHint}>空格 再听 · E 听例句 · K 熟知</p>
    </div>
  )
}

// ---------- 学完一轮 ----------

function Done({
  stats,
  today,
  onMore,
  onBack,
  onContinue,
}: {
  stats: { reviews: number; fresh: number; again: number; seen: Set<string> }
  today: ReturnType<typeof plan>
  onMore: () => void
  onBack: () => void
  onContinue: () => void
}) {
  const left = today.due.length + Math.min(today.newLeft, today.fresh.length)
  return (
    <div className={styles.vocabCard}>
      <h1 className={styles.vocabTitle}>{left > 0 ? '先休息一下' : '今天的词学完了'}</h1>
      <div className={styles.vocabToday}>
        <div>
          <b>{stats.fresh}</b>
          <span>新词</span>
        </div>
        <div>
          <b>{stats.reviews}</b>
          <span>复习</span>
        </div>
        <div>
          <b>{stats.again}</b>
          <span>次没记住</span>
        </div>
      </div>
      <p className={styles.sub}>{left > 0 ? '还有词没练完，回来后可以继续。' : '下次复习时间已经按你的回答更新。'}</p>
      <div className={styles.vocabNextRow}>
        {left > 0 ? (
          <button type="button" className={styles.vocabNext} onClick={onContinue}>
            继续（还有 {left} 个）
          </button>
        ) : (
          today.fresh.length > 0 && (
            <button type="button" className={styles.vocabNext} onClick={onMore}>
              再学 10 个新词
            </button>
          )
        )}
        <button type="button" className={styles.tool} onClick={onBack}>
          返回
        </button>
      </div>
    </div>
  )
}

// ---------- 左边：话题进度 ----------

function TopicPanel({ cards, topic, pickTopic }: { cards: VocabCards; topic: string; pickTopic: (id: string) => void }) {
  const rows = useMemo(
    () =>
      VOCAB_TOPICS.map((t) => {
        const list = WORDS.filter((w) => w.t === t.id)
        const learned = list.filter((w) => cards[w.id]).length
        const solid = list.filter((w) => cards[w.id] && isSolid(cards[w.id])).length
        return { t, total: list.length, learned, solid }
      }),
    [cards],
  )
  const learned = Object.keys(cards).filter((id) => BY_ID.has(id)).length
  return (
    <div className={styles.vocabPanel}>
      <div className={styles.vocabPanelHead}>
        <strong>话题</strong>
        <small>
          学过 {learned} / {WORDS.length}
        </small>
      </div>
      <p className={styles.vocabPanelNote}>新词从选中的话题里出</p>
      <button type="button" className={topic === 'all' ? styles.vocabTopicOn : styles.vocabTopic} onClick={() => pickTopic('all')}>
        <span>全部话题（常用的先学，话题轮流）</span>
      </button>
      {rows.map(({ t, total, learned, solid }) => (
        <button
          key={t.id}
          type="button"
          className={topic === t.id ? styles.vocabTopicOn : styles.vocabTopic}
          onClick={() => pickTopic(t.id)}
          title={`${t.desc}｜学过 ${learned}，记牢 ${solid}`}
        >
          <span className={styles.between}>
            <span>{t.name}</span>
            <small>
              {learned}/{total}
            </small>
          </span>
          <span className={styles.vocabMini}>
            <span style={{ width: `${(learned / total) * 100}%` }} />
            <span className={styles.vocabMiniSolid} style={{ width: `${(solid / total) * 100}%` }} />
          </span>
        </button>
      ))}
      <p className={styles.vocabPanelNote}>浅色表示学过，深色表示熟知或预计复习间隔至少三周。</p>
    </div>
  )
}

// ---------- 右边：这个词的记忆曲线 ----------

function CurvePanel({ word, card }: { word: Word | undefined; card: Card | undefined }) {
  // 打分前显示原来的曲线；打分后 card 已经是新的状态。新词打分前没有曲线。
  if (!word) {
    return (
      <div className={styles.vocabPanel}>
        <strong>记忆曲线</strong>
        <p className={styles.vocabPanelNote}>
          刚学的词很快会忘。每次在快忘的时候复习一下，记忆就保持得更久，下次复习的间隔也越拉越长：1 天、几天、几周、几个月。
        </p>
        <Curve s={2.3} highlight={false} />
      </div>
    )
  }
  const show = card
  if (!show) {
    return (
      <div className={styles.vocabPanel}>
        <strong>记忆曲线</strong>
        <p className={styles.vocabPanelNote}>新词，打分以后显示它的记忆曲线和下次复习时间。</p>
      </div>
    )
  }
  const now = Date.now()
  const days = Math.max(0, Math.round((startOfDay(show.due) - startOfDay(now)) / DAY))
  const r = Math.round(retrievability(show.s, (now - show.last) / DAY) * 100)
  return (
    <div className={styles.vocabPanel}>
      <div className={styles.vocabPanelHead}>
        <strong>记忆曲线</strong>
        <small lang="ja">{wordText(word)}</small>
      </div>
      <Curve s={show.s} highlight />
      <dl className={styles.vocabFacts}>
        <div>
          <dt>下次复习</dt>
          <dd>{show.due <= now ? '今天，这一轮里' : days === 1 ? '明天' : `${days} 天后`}</dd>
        </div>
        <div>
          <dt>现在记得的把握</dt>
          <dd>{r}%</dd>
        </div>
        <div>
          <dt>记忆能保持</dt>
          <dd>{show.s < 1 ? '不到 1 天' : `约 ${Math.round(show.s)} 天`}</dd>
        </div>
        <div>
          <dt>复习 / 忘记</dt>
          <dd>
            {show.reps} 次 / {show.lapses} 次
          </dd>
        </div>
      </dl>
    </div>
  )
}

function Curve({ s, highlight }: { s: number; highlight: boolean }) {
  const next = intervalDays(s)
  const span = Math.max(3, Math.ceil(next * 3))
  const w = 240
  const h = 110
  const x = (t: number) => 28 + (t / span) * (w - 36)
  const y = (r: number) => 10 + ((1 - r) / 0.3) * (h - 30) // 纵轴从 100% 到 70%
  const pts = Array.from({ length: 41 }, (_, i) => {
    const t = (span * i) / 40
    return `${x(t).toFixed(1)},${Math.min(h - 20, y(retrievability(s, t))).toFixed(1)}`
  })
  const nx = x(next)
  const ny = y(0.9)
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className={styles.vocabCurve} role="img" aria-label={`大约 ${next} 天后记得的把握降到 90%，那时复习`}>
      <line x1="28" y1={y(1)} x2={w - 8} y2={y(1)} className={styles.vocabGrid} />
      <line x1="28" y1={ny} x2={w - 8} y2={ny} className={styles.vocabGrid} strokeDasharray="3 3" />
      <text x="2" y={y(1) + 4} className={styles.vocabAxis}>
        100%
      </text>
      <text x="6" y={ny + 4} className={styles.vocabAxis}>
        90%
      </text>
      <polyline points={pts.join(' ')} fill="none" stroke={highlight ? '#f472b6' : 'rgba(255,255,255,0.45)'} strokeWidth="2" />
      <circle cx={nx} cy={ny} r="4" fill="#7ee0c8" />
      <text x={Math.min(nx, w - 60)} y={ny + 16} className={styles.vocabAxis}>
        第 {next} 天复习
      </text>
      <text x="28" y={h - 4} className={styles.vocabAxis}>
        今天
      </text>
      <text x={w - 40} y={h - 4} className={styles.vocabAxis}>
        {span} 天
      </text>
    </svg>
  )
}

// ---------- 右边：复习计划 ----------

function PlanPanel({ cards, now }: { cards: VocabCards; now: number }) {
  const days = useMemo(() => {
    const start = startOfDay(now)
    const counts = Array.from({ length: 7 }, () => 0)
    for (const [id, c] of Object.entries(cards)) {
      if (!BY_ID.has(id)) continue
      const i = Math.max(0, Math.floor((c.due - start) / DAY))
      if (i < 7) counts[i]++
    }
    return counts
  }, [cards, now])
  const max = Math.max(1, ...days)
  const solid = Object.entries(cards).filter(([id, c]) => BY_ID.has(id) && !c.known && isSolid(c)).length
  const names = ['今天', '明天', '后天']
  return (
    <div className={styles.vocabPanel}>
      <div className={styles.vocabPanelHead}>
        <strong>复习计划</strong>
        <small>记牢 {solid} 个</small>
      </div>
      <div className={styles.vocabPlan}>
        {days.map((n, i) => {
          const d = new Date(startOfDay(now) + i * DAY)
          return (
            <div key={i} className={styles.vocabPlanDay} title={`${n} 个词`}>
              <small>{n || ''}</small>
              <span style={{ height: `${(n / max) * 56}px` }} />
              <small>{names[i] ?? `${d.getMonth() + 1}/${d.getDate()}`}</small>
            </div>
          )
        })}
      </div>
    </div>
  )
}
