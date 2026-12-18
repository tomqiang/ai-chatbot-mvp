'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { animeName } from '../lib/phrases'
import { NEW_ORDER, VOCAB_TOPICS, WORDS, exampleSay, wordSay, wordText, type Word } from '../lib/vocab'
import { DAY, intervalDays, isDue, isSolid, retrievability, review, sameDay, startOfDay, type Card, type Rating } from '../lib/srs'
import { exampleClip, VOCAB_AUDIO, VOCAB_AUDIO_VOICE, wordClip } from '../lib/vocabAudio'
import { useListening, type Speech } from './useSpeech'
import styles from './japanese.module.css'

// 听词：学法照着墨墨背单词来。先只听声音，自己判断认识、模糊还是忘记，再看意思和例句。
// 忘记和模糊的词这一轮里隔几个词再出现，直到选「认识」；认识的词按记忆曲线排到以后复习。

export type VocabCards = Record<string, Card>

const BY_ID = new Map(WORDS.map((w) => [w.id, w]))
const NEW_CHOICES = [10, 20, 30, 50]
const RETRY_GAP = 4 // 没记住的词，隔几个词再出现
const MAX_REVIEWS = 200

type Phase = { kind: 'idle' } | { kind: 'study' } | { kind: 'done' }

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

// 今天要复习的词和还能学的新词
function plan(cards: VocabCards, limit: number, topic: string, now: number) {
  const due = WORDS.filter((w) => cards[w.id] && isDue(cards[w.id], now))
    .sort((a, b) => cards[a.id].due - cards[b.id].due)
    .slice(0, MAX_REVIEWS)
  const learnedToday = Object.entries(cards).filter(([id, c]) => BY_ID.has(id) && sameDay(c.first, now)).length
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
  audio,
  loaded,
}: {
  cards: VocabCards
  newPerDay: number
  setNewPerDay: (n: number) => void
  onRate: (id: string, card: Card, rating: Rating) => void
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

  useEffect(() => {
    const saved = window.localStorage.getItem('jp-vocab-topic')
    if (saved && (saved === 'all' || VOCAB_TOPICS.some((t) => t.id === saved))) setTopic(saved)
    const savedFocus = window.localStorage.getItem('jp-vocab-focus')
    setFocus(savedFocus ? savedFocus === '1' : window.matchMedia('(pointer: coarse)').matches)
    const timer = setInterval(() => setNow(Date.now()), 60000)
    return () => clearInterval(timer)
  }, [])

  const today = useMemo(() => plan(cards, newPerDay, topic, now), [cards, newPerDay, topic, now])
  const word = phase.kind === 'study' ? BY_ID.get(queue[0]) : undefined

  const start = (extraNew = 0) => {
    const t = Date.now()
    const p = plan(cards, newPerDay, topic, t)
    // 「再学 10 个」只加新词，不受每天新词数的限制
    const ids = extraNew
      ? p.fresh.slice(0, extraNew).map((w) => w.id)
      : [...p.due.map((w) => w.id), ...p.fresh.slice(0, p.newLeft).map((w) => w.id)]
    setNow(t)
    if (ids.length === 0) return
    setQueue(ids)
    setRated(null)
    setTurn((n) => n + 1)
    setStats({ reviews: 0, fresh: 0, again: 0, seen: new Set() })
    setPhase({ kind: 'study' })
  }

  const pickTopic = (id: string) => {
    setTopic(id)
    setSheet(null)
    window.localStorage.setItem('jp-vocab-topic', id)
  }

  const toggleFocus = () => {
    window.localStorage.setItem('jp-vocab-focus', focus ? '0' : '1')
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
          { text: wordSay(word), clip: wordClip(word.id), gap: 700 },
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
    onRate(word.id, next, 1)
    setStats((s) => ({ ...s, again: s.again + 1 }))
  }, [word, rated, before, onRate])

  const advance = useCallback(() => {
    if (!word || !rated) return
    audio.stop()
    const rest = queue.slice(1)
    if (rated < 3) rest.splice(Math.min(rest.length, RETRY_GAP), 0, word.id)
    setRated(null)
    setBefore(undefined)
    setTurn((n) => n + 1)
    if (rest.length === 0) {
      setQueue([])
      setNow(Date.now())
      setPhase({ kind: 'done' })
    } else setQueue(rest)
  }, [word, rated, queue, audio])

  return (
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
        {phase.kind === 'idle' && (
          <Start today={today} newPerDay={newPerDay} setNewPerDay={setNewPerDay} topic={topic} loaded={loaded} onStart={() => start()} />
        )}
        {phase.kind === 'study' && word && (
          <StudyCard
            key={turn}
            word={word}
            turn={turn}
            card={cards[word.id]}
            isNew={rated ? !before : !cards[word.id]}
            left={queue.length}
            rated={rated}
            audio={audio}
            onRate={rate}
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
          <CurvePanel word={phase.kind === 'study' ? word : undefined} card={word ? cards[word.id] : undefined} />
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
                <CurvePanel word={phase.kind === 'study' ? word : undefined} card={word ? cards[word.id] : undefined} />
                <PlanPanel cards={cards} now={now} />
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

// ---------- 开始前：今天的任务 ----------

function Start({
  today,
  newPerDay,
  setNewPerDay,
  topic,
  loaded,
  onStart,
}: {
  today: ReturnType<typeof plan>
  newPerDay: number
  setNewPerDay: (n: number) => void
  topic: string
  loaded: boolean
  onStart: () => void
}) {
  const fresh = Math.min(today.newLeft, today.fresh.length)
  const total = today.due.length + fresh
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && total > 0 && !(e.target instanceof HTMLSelectElement)) onStart()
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
      {today.newLeft === 0 && !today.reduced && <p className={styles.vocabNote}>今天的 {newPerDay} 个新词学完了，可以明天再来，或者学完后选「再学 10 个」。</p>}
      <button type="button" className={styles.vocabStart} disabled={total === 0} onClick={onStart}>
        {total === 0 ? '今天没有要复习的词' : `开始（${total} 个词）`}
      </button>
      <div className={styles.vocabSetting}>
        每天新词
        {NEW_CHOICES.map((n) => (
          <button key={n} type="button" className={`${styles.chip} ${n === newPerDay ? styles.chipOn : ''}`} onClick={() => setNewPerDay(n)}>
            {n}
          </button>
        ))}
      </div>
      {!loaded && <p className={styles.vocabNote}>进度没连上，这次学的不会保存。</p>}
      <p className={styles.vocabPanelNote}>
        {VOCAB_AUDIO.size > 0
          ? `听词的发音是 ${VOCAB_AUDIO_VOICE}，上面选的声音不影响这里，速度可以调。`
          : '听词暂时用浏览器自带的日语声音，上面选的声音不影响这里，速度可以调。'}
      </p>
      <p className={styles.keyHint}>回车 开始 · 学的时候 1 认识 · 2 模糊 · 3 忘记 · 空格 再听</p>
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
  audio,
  onRate,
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
  audio: Speech
  onRate: (r: Rating) => void
  onWrong: () => void
  onNext: () => void
  onQuit: () => void
}) {
  const say = wordSay(word)
  const { ready, replay } = useListening(audio, say, turn, wordClip(word.id))
  const canRate = ready || !!audio.error
  const playExample = useCallback(() => {
    void audio.speak(exampleSay(word), undefined, exampleClip(word.id))
  }, [audio, word])

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (el && (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA')) return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === ' ') {
        e.preventDefault()
        void replay()
      } else if (e.key === 'e' || e.key === 'E') playExample()
      else if (!rated && canRate && (e.key === '1' || e.key === '2' || e.key === '3')) onRate((4 - Number(e.key)) as Rating)
      else if (rated && (e.key === 'Enter' || e.key === 'ArrowRight')) {
        e.preventDefault()
        onNext()
      } else if (rated === 3 && (e.key === 'x' || e.key === 'X')) onWrong()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [replay, playExample, rated, canRate, onRate, onNext, onWrong])

  return (
    <div className={styles.vocabCard}>
      <div className={styles.vocabTop}>
        <span className={isNew ? styles.vocabTagNew : styles.vocabTagReview}>{isNew ? '新词' : card && card.lapses > 0 ? '容易忘的词' : '复习'}</span>
        <span className={styles.sub}>还剩 {left} 个</span>
        <button type="button" className={styles.vocabQuit} onClick={onQuit}>
          先学到这里
        </button>
      </div>

      <button type="button" className={styles.bigPlay} onClick={() => void replay()} aria-label="再听一遍">
        <PlayIcon size={40} />
      </button>
      {!rated && (
        <>
          <p className={styles.cardHint}>{canRate ? '听到这个词，想起它的意思了吗？' : audio.position ? '正在播放…' : '点上面的按钮听发音'}</p>
          <button type="button" className={styles.tool} onClick={playExample}>
            想不起来？听例句 <span className={styles.vocabKey}>E</span>
          </button>
          <div className={styles.vocabRates}>
            <button type="button" className={`${styles.answer} ${styles.answerGood}`} disabled={!canRate} onClick={() => onRate(3)}>
              认识<span className={styles.vocabKey}>1</span>
            </button>
            <button type="button" className={`${styles.answer} ${styles.answerMid}`} disabled={!canRate} onClick={() => onRate(2)}>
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
          <p className={styles.vocabWord} lang="ja">
            {wordText(word)}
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
      <p className={styles.keyHint}>空格 再听 · E 听例句</p>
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
      <p className={styles.sub}>没记住的词今天已经重复到记住了，明天会再出现一次。</p>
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
      <p className={styles.vocabPanelNote}>浅色：学过 · 深色：记牢了（三周以上不会忘）</p>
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
  const solid = Object.entries(cards).filter(([id, c]) => BY_ID.has(id) && isSolid(c)).length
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
