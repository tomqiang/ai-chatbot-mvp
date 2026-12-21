'use client'

import { accountKey } from '@/shared/lib/accountClient'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ALL_KANA, GROUPS, ROWS, distractors, kanaText, progressKey, shuffle, type Kana, type KanaRow, type Script } from '../lib/kana'
import { useListening, type Speech } from './useSpeech'
import { ListenButtons } from './StudioBar'
import { PAIRS } from '../lib/audio'
import styles from './japanese.module.css'

export type KanaScores = import('../lib/journey').Deck

const KNOWN_SCORE = 3
const QUIZ_SIZE = 20

type ChartScript = Script | 'both'
type QuizMode = 'listen' | 'read'

interface Props {
  scores: KanaScores
  onScore: (key: string, correct: boolean) => void
  audio: Speech
}

function isKnown(scores: KanaScores, key: string): boolean {
  return (scores[key]?.score ?? 0) >= KNOWN_SCORE
}

function PlayIcon({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
      <path d="M5 3.2v9.6c0 .5.5.8.9.5l7.4-4.8c.4-.2.4-.8 0-1L5.9 2.7c-.4-.3-.9 0-.9.5Z" fill="currentColor" />
    </svg>
  )
}

function Seg<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className={styles.seg} role="group">
      {options.map(([v, label]) => (
        <button
          key={v}
          type="button"
          className={value === v ? styles.segOn : styles.segItem}
          onClick={() => onChange(v)}
          aria-pressed={value === v}
        >
          {label}
        </button>
      ))}
    </div>
  )
}

export function KanaSection(props: Props) {
  const [screen, setScreen] = useState<'chart' | 'setup' | 'quiz'>('chart')
  const [quiz, setQuiz] = useState<{ mode: QuizMode; script: Script; rows: string[] }>({ mode: 'listen', script: 'hira', rows: ['a', 'k', 's'] })

  useEffect(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(accountKey('jp-kana-quiz')) || 'null')
      if (saved && Array.isArray(saved.rows)) setQuiz((q) => ({ ...q, ...saved }))
    } catch {
      // 没存过就用默认
    }
  }, [])

  const saveQuiz = (q: typeof quiz) => {
    setQuiz(q)
    window.localStorage.setItem(accountKey('jp-kana-quiz'), JSON.stringify(q))
  }

  if (screen === 'setup') {
    return <QuizSetup quiz={quiz} setQuiz={saveQuiz} onBack={() => setScreen('chart')} onStart={() => setScreen('quiz')} />
  }
  if (screen === 'quiz') {
    return <Quiz {...props} {...quiz} onExit={() => setScreen('chart')} onSetup={() => setScreen('setup')} />
  }
  return <Chart {...props} onQuiz={() => setScreen('setup')} />
}

// ---------- 五十音表 ----------

function Chart({ scores, audio, onQuiz }: Props & { onQuiz: () => void }) {
  const [script, setScript] = useState<ChartScript>('hira')
  const [romaji, setRomaji] = useState(true)
  const [repeat, setRepeat] = useState(1)
  const [compare, setCompare] = useState(false)
  const [paused, setPaused] = useState<{ row: KanaRow; index: number } | null>(null)
  const { stop, position } = audio
  const activeRow = ROWS.find((r) => position?.group === 'row:' + r.id)
  const current = activeRow ?? paused?.row
  const pointer = activeRow ? position!.index : (paused?.index ?? 0)
  const scoreScript: Script = script === 'kata' ? 'kata' : 'hira'

  useEffect(() => {
    setRomaji(window.localStorage.getItem(accountKey('jp-romaji')) !== '0')
    return () => stop()
  }, [stop])

  const toggleRomaji = () => {
    setRomaji((r) => {
      window.localStorage.setItem(accountKey('jp-romaji'), r ? '0' : '1')
      return !r
    })
  }

  function halt() {
    setPaused(null)
    stop()
  }
  function playOne(kana: Kana) {
    setPaused(null)
    void audio.run(Array.from({ length: repeat }, () => ({ text: kana.hira })))
  }
  function playRow(row: KanaRow, start = 0) {
    setPaused(null)
    const steps = row.cells.filter((c): c is Kana => !!c).map((c) => ({ text: c.hira }))
    void audio.run(Array.from({ length: repeat }, () => steps).flat(), 'row:' + row.id, start)
  }
  const length = current ? current.cells.filter(Boolean).length * repeat : 0

  const basicTotal = ALL_KANA.filter((x) => ROWS.find((r) => r.group === 'basic' && r.cells.includes(x))).length
  const known = ALL_KANA.filter((x) => isKnown(scores, progressKey(x, scoreScript))).length

  return (
    <>
      <header className={styles.kanaHead}>
        <div>
          <h1 className={styles.h1}>五十音</h1>
          <p className={styles.sub}>点字听发音，点行首 ▶ 连读一行</p>
        </div>
        <span className={styles.knownCount}>
          认识 {known} / {ALL_KANA.length}
        </span>
      </header>

      <Seg<ChartScript>
        value={script}
        onChange={(v) => {
          halt()
          setScript(v)
        }}
        options={[
          ['hira', '平假名'],
          ['kata', '片假名'],
          ['both', '对照'],
        ]}
      />

      <div className={styles.tools}>
        <button type="button" className={romaji ? styles.toolOn : styles.tool} onClick={toggleRomaji} aria-pressed={romaji}>
          罗马字
        </button>
        <button
          type="button"
          className={styles.tool}
          onClick={() => {
            halt()
            setRepeat((n) => (n === 3 ? 1 : n + 1))
          }}
        >
          循环 ×{repeat}
        </button>
        <button
          type="button"
          className={compare ? styles.toolOn : styles.tool}
          aria-expanded={compare}
          onClick={() => {
            halt()
            setCompare(!compare)
          }}
        >
          辨音
        </button>
        <button type="button" className={styles.quizBtn} onClick={onQuiz}>
          小测
        </button>
      </div>

      {compare && (
        <section className={styles.panel}>
          <div className={styles.between}>
            <strong>易混发音</strong>
            <small>点中间的箭头对比听</small>
          </div>
          <div className={styles.pairs}>
            {PAIRS.map((pair) => (
              <div key={pair.join()}>
                {pair.map((text, i) => {
                  const k = ALL_KANA.find((item) => item.hira === text)!
                  return (
                    <div key={text}>
                      {i === 1 && (
                        <button
                          aria-label={'对比 ' + pair.join(' 和 ')}
                          onClick={() => {
                            halt()
                            void audio.run(Array.from({ length: repeat }, () => pair.map((t) => ({ text: t }))).flat(), 'pair')
                          }}
                        >
                          ↔
                        </button>
                      )}
                      <button aria-pressed={position?.text === text} onClick={() => playOne(k)}>
                        <span lang="ja">{kanaText(k, scoreScript)}</span>
                        {romaji && <small>{k.romaji}</small>}
                      </button>
                    </div>
                  )
                })}
              </div>
            ))}
          </div>
        </section>
      )}
      {current && (
        <div className={styles.transport}>
          <span>
            {current.name} · {pointer + 1}/{length}
          </span>
          <button disabled={!pointer} onClick={() => playRow(current, pointer - 1)} aria-label="上一个音">
            ‹
          </button>
          <button
            onClick={() => {
              if (activeRow) {
                stop()
                setPaused({ row: current, index: pointer })
              } else playRow(current, pointer)
            }}
          >
            {activeRow ? '暂停' : '继续'}
          </button>
          <button disabled={pointer + 1 >= length} onClick={() => playRow(current, pointer + 1)} aria-label="下一个音">
            ›
          </button>
          <button onClick={halt}>停止</button>
        </div>
      )}

      <div className={styles.kanaGroups}>
        {GROUPS.map((g) => (
          <section key={g.id} className={`${styles.kanaGroup} ${g.id === 'basic' ? styles.kanaGroupMain : ''}`}>
            <h2 className={styles.groupTitle}>
              {g.name}
              {g.id === 'basic' && <small> · {basicTotal} 个</small>}
            </h2>
            {ROWS.filter((r) => r.group === g.id).map((r) => (
              <div key={r.id} className={styles.kanaRow}>
                <button
                  type="button"
                  className={`${styles.rowPlay} ${activeRow === r ? styles.rowPlayOn : ''}`}
                  onClick={() => (activeRow === r ? halt() : playRow(r))}
                  aria-label={`连读${r.name}`}
                >
                  <PlayIcon size={12} />
                </button>
                <div className={r.cells.length === 3 ? styles.cells3 : styles.cells5}>
                  {r.cells.map((c, i) =>
                    c ? (
                      <button
                        key={c.id}
                        type="button"
                        className={`${styles.cell} ${isKnown(scores, progressKey(c, scoreScript)) ? styles.cellKnown : ''} ${
                          position?.playing && position.text === c.hira ? styles.cellPlaying : ''
                        }`}
                        onClick={() => playOne(c)}
                        aria-label={`${kanaText(c, scoreScript)} ${romaji ? c.romaji : ''}`}
                      >
                        <span className={styles.cellMain} lang="ja">
                          {script === 'kata' ? c.kata : c.hira}
                        </span>
                        {script === 'both' && (
                          <span className={styles.cellKata} lang="ja">
                            {c.kata}
                          </span>
                        )}
                        {romaji && <span className={styles.cellRomaji}>{c.romaji}</span>}
                      </button>
                    ) : (
                      <span key={`empty-${i}`} className={styles.cellEmpty} />
                    ),
                  )}
                </div>
              </div>
            ))}
            {g.id === 'voiced' && <p className={styles.groupNote}>ぢ、づ 和 じ、ず 读音一样，很少用。</p>}
          </section>
        ))}
      </div>
      <p className={styles.foot}>小测答对加 1 分，答错扣 2 分。达到 3 分的字会在表上变绿。</p>
    </>
  )
}

// ---------- 小测设置 ----------

function rowLabel(row: KanaRow, script: Script): string {
  const first = kanaText(row.cells[0] as Kana, script)
  return row.id === 'nn' ? first : first + '行'
}

function QuizSetup({
  quiz,
  setQuiz,
  onBack,
  onStart,
}: {
  quiz: { mode: QuizMode; script: Script; rows: string[] }
  setQuiz: (q: { mode: QuizMode; script: Script; rows: string[] }) => void
  onBack: () => void
  onStart: () => void
}) {
  const toggleRow = (id: string) => setQuiz({ ...quiz, rows: quiz.rows.includes(id) ? quiz.rows.filter((r) => r !== id) : [...quiz.rows, id] })
  const count = ROWS.filter((r) => quiz.rows.includes(r.id)).reduce((n, r) => n + r.cells.filter(Boolean).length, 0)

  return (
    <>
      <button type="button" className={styles.back} onClick={onBack}>
        ← 回到五十音表
      </button>
      <header className={styles.head}>
        <h1 className={styles.h1}>小测</h1>
        <p className={styles.sub}>选好练什么，每轮 {QUIZ_SIZE} 题</p>
      </header>

      <p className={styles.label}>题型</p>
      <Seg<QuizMode>
        value={quiz.mode}
        onChange={(mode) => setQuiz({ ...quiz, mode })}
        options={[
          ['listen', '听音选字'],
          ['read', '看字选音'],
        ]}
      />
      <p className={styles.label}>文字</p>
      <Seg<Script>
        value={quiz.script}
        onChange={(script) => setQuiz({ ...quiz, script })}
        options={[
          ['hira', '平假名'],
          ['kata', '片假名'],
        ]}
      />

      {GROUPS.map((g) => {
        const rows = ROWS.filter((r) => r.group === g.id)
        const allOn = rows.every((r) => quiz.rows.includes(r.id))
        return (
          <div key={g.id}>
            <div className={styles.labelRow}>
              <p className={styles.label}>{g.name}</p>
              <button
                type="button"
                className={styles.linkBtn}
                onClick={() =>
                  setQuiz({
                    ...quiz,
                    rows: allOn
                      ? quiz.rows.filter((id) => !rows.some((r) => r.id === id))
                      : Array.from(new Set([...quiz.rows, ...rows.map((r) => r.id)])),
                  })
                }
              >
                {allOn ? '全不选' : '全选'}
              </button>
            </div>
            <div className={styles.rowChips}>
              {rows.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  className={`${styles.chip} ${quiz.rows.includes(r.id) ? styles.chipOn : ''}`}
                  onClick={() => toggleRow(r.id)}
                  lang="ja"
                >
                  {rowLabel(r, quiz.script)}
                </button>
              ))}
            </div>
          </div>
        )
      })}

      <button type="button" className={styles.startBtn} onClick={onStart} disabled={count < 2}>
        {count < 2 ? '至少选一行' : `开始（${count} 个字里出题）`}
      </button>
    </>
  )
}

// ---------- 小测 ----------

interface Question {
  turn: number
  target: Kana
  options: Kana[]
}

function pickTarget(pool: Kana[], scores: KanaScores, script: Script, last: string | null): Kana {
  // 分数越低越容易被抽到；不连着出同一个字。
  const list = pool.length > 1 ? pool.filter((k) => k.id !== last) : pool
  const weights = list.map((k) => 6 - Math.min(5, scores[progressKey(k, script)]?.score ?? 0))
  let r = Math.random() * weights.reduce((a, b) => a + b, 0)
  for (let i = 0; i < list.length; i++) {
    r -= weights[i]
    if (r <= 0) return list[i]
  }
  return list[list.length - 1]
}

function Quiz({
  mode,
  script,
  rows,
  scores,
  onScore,
  audio,
  onExit,
  onSetup,
}: Props & { mode: QuizMode; script: Script; rows: string[]; onExit: () => void; onSetup: () => void }) {
  const pool = useMemo(() => ROWS.filter((r) => rows.includes(r.id)).flatMap((r) => r.cells.filter((c): c is Kana => c !== null)), [rows])
  const listening = mode === 'listen'

  const [round, setRound] = useState(0)
  const [index, setIndex] = useState(0)
  const [question, setQuestion] = useState<Question | null>(null)
  const [picked, setPicked] = useState<string | null>(null)
  const [streak, setStreak] = useState(0)
  const [right, setRight] = useState(0)
  const [missed, setMissed] = useState<Kana[]>([])
  const [retry, setRetry] = useState<{ kana: Kana; due: number }[]>([])

  const turn = round * QUIZ_SIZE + index
  const prompt = listening && question?.turn === turn ? question.target.hira : undefined
  const { ready, replay } = useListening(audio, prompt, turn)
  const locked = question?.turn !== turn || (listening && !ready)
  const advance = useRef<number>()
  useEffect(() => () => window.clearTimeout(advance.current), [])

  // 出下一题：先看有没有该重出的错题，没有就按分数抽。
  useEffect(() => {
    if (index >= QUIZ_SIZE) {
      setQuestion(null)
      return
    }
    const due = retry.find((r) => r.due <= index)
    const target = due ? due.kana : pickTarget(pool, scores, script, question?.target.id ?? null)
    if (due) setRetry((list) => list.filter((r) => r !== due))
    setQuestion({ turn, target, options: shuffle([target, ...distractors(target, pool, script, listening)]) })
    setPicked(null)
    // 只在换题时运行
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, round])

  const answer = (choice: Kana) => {
    if (!question || picked || locked) return
    const correct = choice.id === question.target.id
    setPicked(choice.id)
    onScore(progressKey(question.target, script), correct)
    if (correct) {
      setRight((n) => n + 1)
      setStreak((n) => n + 1)
      if (!listening) void audio.speak(question.target.hira)
      advance.current = window.setTimeout(() => setIndex((i) => (i === index ? i + 1 : i)), listening ? 650 : 1250)
    } else {
      setStreak(0)
      setMissed((m) => (m.some((k) => k.id === question.target.id) ? m : [...m, question.target]))
      setRetry((r) => [...r, { kana: question.target, due: index + 3 }])
      void audio.speak(question.target.hira)
    }
  }

  // 电脑上可以用键盘：1-4 选答案，空格或 R 再听一遍，回车下一题。
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || !question || index >= QUIZ_SIZE) return
      const target = e.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return
      if (target?.tagName === 'SELECT') return
      const n = Number(e.key)
      if (n >= 1 && n <= question.options.length && !picked) {
        e.preventDefault()
        answer(question.options[n - 1])
      } else if (e.key === 'Enter' && picked && picked !== question.target.id) {
        e.preventDefault()
        audio.stop()
        setIndex((i) => i + 1)
      } else if (e.key === ' ' || e.key === 'r' || e.key === 'R') {
        e.preventDefault()
        if (listening) void replay()
        else void audio.speak(question.target.hira)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const restart = () => {
    setIndex(0)
    setRight(0)
    setStreak(0)
    setMissed([])
    setRetry([])
    setRound((r) => r + 1)
  }

  if (index >= QUIZ_SIZE) {
    return (
      <>
        <header className={styles.head}>
          <h1 className={styles.h1}>这一轮做完了</h1>
          <p className={styles.sub}>
            {QUIZ_SIZE} 题答对 {right} 题
          </p>
        </header>
        {missed.length > 0 && (
          <>
            <p className={styles.label}>这几个字要再练练，点一下听发音</p>
            <div className={styles.missed}>
              {missed.map((k) => (
                <button key={k.id} type="button" className={styles.cell} onClick={() => audio.speak(k.hira)}>
                  <span className={styles.cellMain} lang="ja">
                    {kanaText(k, script)}
                  </span>
                  <span className={styles.cellRomaji}>{k.romaji}</span>
                </button>
              ))}
            </div>
          </>
        )}
        <div className={styles.endBtns}>
          <button type="button" className={styles.tool} onClick={onExit}>
            回到五十音表
          </button>
          <button type="button" className={styles.tool} onClick={onSetup}>
            换范围
          </button>
          <button type="button" className={styles.toolOn} onClick={restart}>
            再来一轮
          </button>
        </div>
      </>
    )
  }

  if (!question) return null
  const done = picked !== null
  const wrong = done && picked !== question.target.id

  return (
    <>
      <button type="button" className={styles.back} onClick={onExit}>
        ← 结束小测
      </button>
      <header className={styles.practiceHead}>
        <h1 className={styles.h1}>{listening ? '听音选字' : '看字选音'}</h1>
        <span className={styles.sub}>
          第 {index + 1} / {QUIZ_SIZE} 题{streak >= 3 && <span className={styles.streak}> · 连对 {streak}</span>}
        </span>
      </header>
      <div className={styles.bar}>
        <div className={styles.barFill} style={{ width: `${(index / QUIZ_SIZE) * 100}%` }} />
      </div>

      <div className={styles.quizCard}>
        {listening ? (
          <>
            <p className={styles.cardHint}>听一听，是哪个字？</p>
            <button type="button" className={styles.bigPlay} onClick={() => replay()} aria-label="再听一遍">
              <PlayIcon size={40} />
            </button>
            <ListenButtons replay={replay} />
            <div className={styles.listenState} role="status">
              {locked ? (audio.position ? '正在播放…' : '点播放后再答题') : '可以作答'}
            </div>
          </>
        ) : (
          <>
            <p className={styles.cardHint}>这个字怎么读？</p>
            <p className={styles.quizKana} lang="ja">
              {kanaText(question.target, script)}
            </p>
          </>
        )}
      </div>

      <div className={styles.options}>
        {question.options.map((o, i) => {
          const isTarget = o.id === question.target.id
          const cls = done ? (isTarget ? styles.optRight : o.id === picked ? styles.optWrong : styles.optDim) : ''
          return (
            <button key={o.id} type="button" className={`${styles.option} ${cls}`} onClick={() => answer(o)} disabled={done || locked}>
              <span className={styles.optKey}>{i + 1}</span>
              {listening ? (
                <span className={styles.optKana} lang="ja">
                  {kanaText(o, script)}
                </span>
              ) : (
                <span className={styles.optRomaji}>{o.romaji}</span>
              )}
            </button>
          )
        })}
      </div>

      <p className={styles.keyHint}>键盘：1–4 选答案 · 空格再听一遍 · 回车下一题</p>

      {wrong && (
        <div className={styles.feedback}>
          <p>
            答案是「<span lang="ja">{kanaText(question.target, script)}</span>」{question.target.romaji}
          </p>
          {listening && (
            <button
              className={styles.tool}
              onClick={() =>
                audio.run(
                  [{ text: question.options.find((o) => o.id === picked)!.hira }, { text: question.target.hira }],
                  'correction',
                )
              }
            >
              听对比 · 你的选择 → 正确读音
            </button>
          )}
          <button
            type="button"
            className={styles.startBtn}
            onClick={() => {
              audio.stop()
              setIndex((i) => i + 1)
            }}
          >
            下一题
          </button>
        </div>
      )}
    </>
  )
}
