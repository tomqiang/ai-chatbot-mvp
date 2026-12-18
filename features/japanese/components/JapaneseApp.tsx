'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ANIME, PHRASES, SCENES, animeName, sceneOf, type AnimeId, type Phrase, type SceneId } from '../lib/phrases'
import { useSpeech } from './useSpeech'
import { KanaSection, type KanaScores } from './KanaSection'
import styles from './japanese.module.css'

interface Progress {
  learned: string[]
  listen: Record<string, { level: number; at: number }>
  kana: KanaScores
}

type Tab = 'phrases' | 'kana'

type View = { kind: 'home' } | { kind: 'scene'; scene: SceneId } | { kind: 'practice'; scene: SceneId | null }
type Filter = AnimeId | 'all'

const SLOW_RATE = 0.7
const PRACTICE_SIZE = 10

function textOf(p: Phrase): string {
  return p.speak ?? p.jp
}

function matches(p: Phrase, filter: Filter): boolean {
  return filter === 'all' || p.anime.includes(filter)
}

async function loadProgress(): Promise<Progress> {
  const res = await fetch('/api/japanese/progress')
  if (res.status === 401) {
    window.location.href = `/login?callbackUrl=${encodeURIComponent(window.location.pathname)}`
    throw new Error('请先登录。')
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data?.error || `出错了（${res.status}）`)
  return { learned: data.learned ?? [], listen: data.listen ?? {}, kana: data.kana ?? {} }
}

async function storeProgress(progress: Progress): Promise<void> {
  const res = await fetch('/api/japanese/progress', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(progress),
  })
  if (!res.ok) {
    const data = await res.json().catch(() => ({}))
    throw new Error(data?.error || `保存失败（${res.status}）`)
  }
}

// ---------- 小图标 ----------

function PlayIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
      <path d="M5 3.2v9.6c0 .5.5.8.9.5l7.4-4.8c.4-.2.4-.8 0-1L5.9 2.7c-.4-.3-.9 0-.9.5Z" fill="currentColor" />
    </svg>
  )
}

function StopIcon({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
      <rect x="3.5" y="3.5" width="9" height="9" rx="1.5" fill="currentColor" />
    </svg>
  )
}

function CheckIcon({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M3.5 8.5l3 3 6-7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

// ---------- 主组件 ----------

export function JapaneseApp() {
  const speech = useSpeech()
  const [view, setView] = useState<View>({ kind: 'home' })
  const [filter, setFilter] = useState<Filter>('all')
  const [slow, setSlow] = useState(false)
  const [tab, setTab] = useState<Tab>('phrases')
  const [progress, setProgress] = useState<Progress>({ learned: [], listen: {}, kana: {} })
  const progressRef = useRef(progress)
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [playingId, setPlayingId] = useState<string | null>(null)

  useEffect(() => {
    setSlow(window.localStorage.getItem('jp-slow') === '1')
    if (window.localStorage.getItem('jp-tab') === 'kana') setTab('kana')
    loadProgress()
      .then((p) => {
        progressRef.current = p
        setProgress(p)
      })
      .catch((e: Error) => setError('进度没有读出来：' + e.message))
      .finally(() => setLoaded(true))
  }, [])

  const toggleSlow = () => {
    setSlow((s) => {
      window.localStorage.setItem('jp-slow', s ? '0' : '1')
      return !s
    })
  }

  // 改进度：页面上马上变，同时存到服务器。
  const update = useCallback((change: (p: Progress) => Progress) => {
    const next = change(progressRef.current)
    progressRef.current = next
    setProgress(next)
    storeProgress(next).catch((e: Error) => setError('进度没存上：' + e.message))
  }, [])

  const toggleLearned = (id: string) =>
    update((p) => ({
      ...p,
      learned: p.learned.includes(id) ? p.learned.filter((x) => x !== id) : [...p.learned, id],
    }))

  const play = async (p: Phrase, text = textOf(p)) => {
    speech.stop()
    setPlayingId(p.id)
    await speech.speak(text, slow ? SLOW_RATE : 1)
    setPlayingId((cur) => (cur === p.id ? null : cur))
  }

  const learned = useMemo(() => new Set(progress.learned), [progress.learned])
  const visible = useMemo(() => PHRASES.filter((p) => matches(p, filter)), [filter])

  const switchTab = (next: Tab) => {
    speech.stop()
    setPlayingId(null)
    setTab(next)
    setView({ kind: 'home' })
    window.localStorage.setItem('jp-tab', next)
    window.scrollTo({ top: 0 })
  }

  const scoreKana = (key: string, correct: boolean) =>
    update((p) => {
      const old = p.kana[key]?.score ?? 0
      const score = correct ? Math.min(5, old + 1) : Math.max(0, old - 2)
      return { ...p, kana: { ...p.kana, [key]: { score, at: Date.now() } } }
    })

  const go = (next: View) => {
    speech.stop()
    setPlayingId(null)
    setView(next)
    window.scrollTo({ top: 0 })
  }

  return (
    <div className={`${styles.page} ${tab === 'kana' ? styles.pageWide : ''}`}>
      {!speech.hasJapanese && <VoiceTip unsupported={speech.state === 'unsupported'} />}
      {error && (
        <div className={styles.error} role="alert">
          {error}
          <button type="button" onClick={() => setError(null)} className={styles.errorClose} aria-label="关闭">
            ×
          </button>
        </div>
      )}

      {(view.kind === 'home' || tab === 'kana') && (
        <div className={styles.tabs} role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'phrases'} className={tab === 'phrases' ? styles.tabOn : styles.tab} onClick={() => switchTab('phrases')}>
            动漫常用句
          </button>
          <button type="button" role="tab" aria-selected={tab === 'kana'} className={tab === 'kana' ? styles.tabOn : styles.tab} onClick={() => switchTab('kana')}>
            五十音
          </button>
        </div>
      )}

      {tab === 'kana' && (
        <KanaSection scores={progress.kana} onScore={scoreKana} speak={speech.speak} stop={speech.stop} slow={slow} toggleSlow={toggleSlow} />
      )}

      {tab === 'phrases' && view.kind === 'home' && (
        <Home
          visible={visible}
          learned={learned}
          filter={filter}
          setFilter={setFilter}
          loaded={loaded}
          onScene={(scene) => go({ kind: 'scene', scene })}
          onPractice={() => go({ kind: 'practice', scene: null })}
        />
      )}

      {tab === 'phrases' && view.kind === 'scene' && (
        <SceneList
          scene={view.scene}
          phrases={visible.filter((p) => p.scene === view.scene)}
          filter={filter}
          setFilter={setFilter}
          learned={learned}
          slow={slow}
          toggleSlow={toggleSlow}
          playingId={playingId}
          onPlay={play}
          onPlayAll={(list) => {
            speech.speakAll(list.map(textOf), slow ? SLOW_RATE : 1, (i) => setPlayingId(i >= 0 ? list[i].id : null))
          }}
          onStop={() => {
            speech.stop()
            setPlayingId(null)
          }}
          onToggle={toggleLearned}
          onBack={() => go({ kind: 'home' })}
          onPractice={() => go({ kind: 'practice', scene: view.scene })}
        />
      )}

      {tab === 'phrases' && view.kind === 'practice' && (
        <Practice
          key={`${view.scene ?? 'all'}-${filter}`}
          pool={view.scene ? visible.filter((p) => p.scene === view.scene) : visible}
          title={view.scene ? sceneOf(view.scene).name : filter === 'all' ? '全部句子' : animeName(filter)}
          progress={progress}
          slow={slow}
          toggleSlow={toggleSlow}
          speak={(text, rate) => {
            speech.stop()
            return speech.speak(text, rate)
          }}
          onMark={(id, level) => update((p) => ({ ...p, listen: { ...p.listen, [id]: { level, at: Date.now() } } }))}
          onLearned={(id) => {
            if (!learned.has(id)) toggleLearned(id)
          }}
          onExit={() => go(view.scene ? { kind: 'scene', scene: view.scene } : { kind: 'home' })}
        />
      )}
    </div>
  )
}

// ---------- 没有日语语音时的提示 ----------

function VoiceTip({ unsupported }: { unsupported: boolean }) {
  return (
    <div className={styles.tip}>
      {unsupported ? (
        <p>这个浏览器不能朗读，换成 Chrome、Edge 或 Safari 再打开。</p>
      ) : (
        <>
          <p>这个浏览器找不到日语语音，点 ▶ 可能没有声音。</p>
          <p className={styles.tipSmall}>
            Windows：设置 → 时间和语言 → 语音 → 添加语音，选「日本語」，装好后重开浏览器。Edge 和 Chrome 一般自带日语语音。
          </p>
        </>
      )}
    </div>
  )
}

// ---------- 动漫筛选 ----------

function Chips({ filter, setFilter }: { filter: Filter; setFilter: (f: Filter) => void }) {
  return (
    <div className={styles.chips} role="group" aria-label="按动漫筛选">
      <button type="button" className={`${styles.chip} ${filter === 'all' ? styles.chipOn : ''}`} onClick={() => setFilter('all')}>
        全部动漫
      </button>
      {ANIME.map((a) => (
        <button
          key={a.id}
          type="button"
          className={`${styles.chip} ${filter === a.id ? styles.chipOn : ''}`}
          onClick={() => setFilter(a.id)}
          title={a.name}
        >
          {a.short}
        </button>
      ))}
    </div>
  )
}

// ---------- 首页：场景方块 ----------

function Home({
  visible,
  learned,
  filter,
  setFilter,
  loaded,
  onScene,
  onPractice,
}: {
  visible: Phrase[]
  learned: Set<string>
  filter: Filter
  setFilter: (f: Filter) => void
  loaded: boolean
  onScene: (s: SceneId) => void
  onPractice: () => void
}) {
  const done = visible.filter((p) => learned.has(p.id)).length
  const scenes = SCENES.map((s) => {
    const list = visible.filter((p) => p.scene === s.id)
    return { scene: s, total: list.length, done: list.filter((p) => learned.has(p.id)).length }
  }).filter((x) => x.total > 0)

  return (
    <>
      <header className={styles.head}>
        <h1 className={styles.h1}>动漫日语</h1>
        <p className={styles.sub}>
          {loaded ? `已学会 ${done} / ${visible.length} 句` : '读取进度…'} · 点 ▶ 听发音
        </p>
        <div className={styles.bar}>
          <div className={styles.barFill} style={{ width: `${visible.length ? (done / visible.length) * 100 : 0}%` }} />
        </div>
      </header>

      <Chips filter={filter} setFilter={setFilter} />

      <button type="button" className={styles.practiceBtn} onClick={onPractice} disabled={visible.length === 0}>
        <span className={styles.practiceIcon}>
          <PlayIcon size={18} />
        </span>
        <span>
          <strong>听力练习</strong>
          <small>先听再看答案，没听懂的句子会更常出现</small>
        </span>
      </button>

      <div className={styles.tiles}>
        {scenes.map(({ scene, total, done }) => (
          <button key={scene.id} type="button" className={styles.tile} style={{ background: scene.gradient }} onClick={() => onScene(scene.id)}>
            <span className={styles.tileName}>{scene.name}</span>
            <span className={styles.tileDesc}>{scene.desc}</span>
            <span className={styles.tileCount}>
              学会 {done} / {total}
            </span>
            <span className={styles.tileBar}>
              <span style={{ width: `${(done / total) * 100}%` }} />
            </span>
          </button>
        ))}
      </div>
      {scenes.length === 0 && <p className={styles.empty}>这部动漫还没有句子。</p>}
    </>
  )
}

// ---------- 一个场景里的句子 ----------

function SceneList({
  scene,
  phrases,
  filter,
  setFilter,
  learned,
  slow,
  toggleSlow,
  playingId,
  onPlay,
  onPlayAll,
  onStop,
  onToggle,
  onBack,
  onPractice,
}: {
  scene: SceneId
  phrases: Phrase[]
  filter: Filter
  setFilter: (f: Filter) => void
  learned: Set<string>
  slow: boolean
  toggleSlow: () => void
  playingId: string | null
  onPlay: (p: Phrase, text?: string) => void
  onPlayAll: (list: Phrase[]) => void
  onStop: () => void
  onToggle: (id: string) => void
  onBack: () => void
  onPractice: () => void
}) {
  const s = sceneOf(scene)
  const [all, setAll] = useState(false)
  useEffect(() => {
    if (playingId === null) setAll(false)
  }, [playingId])

  return (
    <>
      <button type="button" className={styles.back} onClick={onBack}>
        ← 全部场景
      </button>
      <header className={styles.sceneHead}>
        <h1 className={styles.h1}>{s.name}</h1>
        <p className={styles.sub}>
          {phrases.length} 句 · 学会 {phrases.filter((p) => learned.has(p.id)).length}
        </p>
      </header>

      <Chips filter={filter} setFilter={setFilter} />

      <div className={styles.tools}>
        {all ? (
          <button type="button" className={styles.toolOn} onClick={onStop}>
            <StopIcon /> 停止
          </button>
        ) : (
          <button
            type="button"
            className={styles.tool}
            disabled={phrases.length === 0}
            onClick={() => {
              setAll(true)
              onPlayAll(phrases)
            }}
          >
            <PlayIcon size={14} /> 全部连播
          </button>
        )}
        <button type="button" className={slow ? styles.toolOn : styles.tool} onClick={toggleSlow} aria-pressed={slow}>
          慢速
        </button>
        <button type="button" className={styles.tool} onClick={onPractice} disabled={phrases.length === 0}>
          练这一组
        </button>
      </div>

      <ul className={styles.list}>
        {phrases.map((p) => (
          <li key={p.id} className={`${styles.row} ${playingId === p.id ? styles.rowPlaying : ''}`}>
            <button type="button" className={styles.play} onClick={() => onPlay(p)} aria-label={`播放 ${p.jp}`}>
              <PlayIcon />
            </button>
            <div className={styles.rowText}>
              <p className={styles.jp} lang="ja">
                {p.jp}
              </p>
              {p.kana !== p.jp && (
                <p className={styles.kana} lang="ja">
                  {p.kana}
                </p>
              )}
              <p className={styles.zh}>{p.zh}</p>
              {p.polite && (
                <p className={styles.polite}>
                  礼貌说法：
                  <button type="button" className={styles.politeBtn} onClick={() => onPlay(p, p.polite)} lang="ja">
                    {p.polite} <PlayIcon size={11} />
                  </button>
                </p>
              )}
              {(p.anime.length > 0 || p.note) && (
                <p className={styles.meta}>
                  {p.anime.length > 0 && <>出处：{p.anime.map(animeName).join('、')}</>}
                  {p.anime.length > 0 && p.note && ' · '}
                  {p.note}
                </p>
              )}
            </div>
            <button
              type="button"
              className={`${styles.mark} ${learned.has(p.id) ? styles.markOn : ''}`}
              onClick={() => onToggle(p.id)}
              aria-pressed={learned.has(p.id)}
              aria-label={learned.has(p.id) ? '取消学会' : '标记学会'}
              title={learned.has(p.id) ? '已学会，点一下取消' : '标记学会'}
            >
              <CheckIcon />
            </button>
          </li>
        ))}
      </ul>
      {phrases.length === 0 && <p className={styles.empty}>这个场景里没有这部动漫的句子，换一个筛选看看。</p>}
    </>
  )
}

// ---------- 听力练习 ----------

function buildQueue(pool: Phrase[], progress: Progress): Phrase[] {
  // 没练过的和没听懂的排前面，同一档里随机。
  const rank = (p: Phrase) => {
    const m = progress.listen[p.id]
    return m ? m.level : -1
  }
  return pool
    .map((p) => ({ p, r: rank(p), k: Math.random() }))
    .sort((a, b) => a.r - b.r || a.k - b.k)
    .slice(0, PRACTICE_SIZE)
    .map((x) => x.p)
}

function Practice({
  pool,
  title,
  progress,
  slow,
  toggleSlow,
  speak,
  onMark,
  onLearned,
  onExit,
}: {
  pool: Phrase[]
  title: string
  progress: Progress
  slow: boolean
  toggleSlow: () => void
  speak: (text: string, rate: number) => Promise<void>
  onMark: (id: string, level: number) => void
  onLearned: (id: string) => void
  onExit: () => void
}) {
  // 只在开始时排一次队，练习中途进度变化不打乱顺序。
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const queue = useMemo(() => buildQueue(pool, progress), [])
  const [index, setIndex] = useState(0)
  const [shown, setShown] = useState(false)
  const [results, setResults] = useState<number[]>([])
  const current = queue[index]
  const rate = slow ? SLOW_RATE : 1

  useEffect(() => {
    if (current) speak(textOf(current), rate)
    // 换到下一句时自动读一遍
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index])

  if (queue.length === 0) {
    return (
      <div className={styles.card}>
        <p className={styles.empty}>没有可以练的句子。</p>
        <button type="button" className={styles.tool} onClick={onExit}>
          返回
        </button>
      </div>
    )
  }

  if (!current) {
    const got = results.filter((r) => r === 2).length
    return (
      <>
        <header className={styles.head}>
          <h1 className={styles.h1}>练完了</h1>
          <p className={styles.sub}>
            {title} · {queue.length} 句里听懂了 {got} 句
          </p>
        </header>
        <div className={styles.answers}>
          <button type="button" className={styles.tool} onClick={onExit}>
            返回
          </button>
          <button
            type="button"
            className={styles.toolOn}
            onClick={() => {
              setIndex(0)
              setShown(false)
              setResults([])
            }}
          >
            再练一轮
          </button>
        </div>
      </>
    )
  }

  const answer = (level: number) => {
    onMark(current.id, level)
    if (level === 2) onLearned(current.id)
    setResults((r) => [...r, level])
    setShown(false)
    setIndex((i) => i + 1)
  }

  return (
    <>
      <button type="button" className={styles.back} onClick={onExit}>
        ← 结束练习
      </button>
      <header className={styles.practiceHead}>
        <h1 className={styles.h1}>听力练习</h1>
        <span className={styles.sub}>
          {title} · 第 {index + 1} / {queue.length} 句
        </span>
      </header>
      <div className={styles.bar}>
        <div className={styles.barFill} style={{ width: `${(index / queue.length) * 100}%` }} />
      </div>

      <div className={styles.card}>
        {!shown && <p className={styles.cardHint}>先听，猜猜是什么意思</p>}
        <button type="button" className={styles.bigPlay} onClick={() => speak(textOf(current), rate)} aria-label="再听一遍">
          <PlayIcon size={40} />
        </button>
        <div className={styles.cardTools}>
          <button type="button" className={styles.tool} onClick={() => speak(textOf(current), rate)}>
            再听一遍
          </button>
          <button type="button" className={slow ? styles.toolOn : styles.tool} onClick={toggleSlow} aria-pressed={slow}>
            慢速
          </button>
        </div>

        {shown ? (
          <div className={styles.reveal}>
            <p className={styles.bigJp} lang="ja">
              {current.jp}
            </p>
            {current.kana !== current.jp && (
              <p className={styles.kana} lang="ja">
                {current.kana}
              </p>
            )}
            <p className={styles.bigZh}>{current.zh}</p>
            {current.polite && <p className={styles.polite}>礼貌说法：{current.polite}</p>}
            {(current.anime.length > 0 || current.note) && (
              <p className={styles.meta}>
                {current.anime.length > 0 && <>出处：{current.anime.map(animeName).join('、')}</>}
                {current.anime.length > 0 && current.note && ' · '}
                {current.note}
              </p>
            )}
          </div>
        ) : (
          <button type="button" className={styles.showBtn} onClick={() => setShown(true)}>
            看答案
          </button>
        )}
      </div>

      {shown && (
        <div className={styles.answers}>
          <button type="button" className={`${styles.answer} ${styles.answerBad}`} onClick={() => answer(0)}>
            没听懂
          </button>
          <button type="button" className={`${styles.answer} ${styles.answerMid}`} onClick={() => answer(1)}>
            有点印象
          </button>
          <button type="button" className={`${styles.answer} ${styles.answerGood}`} onClick={() => answer(2)}>
            听懂了
          </button>
        </div>
      )}
      <p className={styles.foot}>选「听懂了」的句子会自动标记为学会。</p>
    </>
  )
}
