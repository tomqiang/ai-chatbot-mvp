'use client'

import { Loading, Trouble } from '@/shared/ui/States'
import { accountKey, accountFetch } from '@/shared/lib/accountClient'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ANIME, PHRASES, SCENES, animeName, sceneOf, type AnimeId, type Phrase, type SceneId } from '../lib/phrases'
import { useListening, useSpeech, type Speech } from './useSpeech'
import { Credits, ListenButtons, StudioBar } from './StudioBar'
import { Shadow } from './Shadow'
import { REGISTER } from '../lib/audio'
import { emptyRewards, reward } from '../lib/rewards'
import { Journey } from './Journey'
import { scoreAnswer } from '../lib/journey'
import { SaveNote } from '@/shared/ui/SaveNote'
import { applyWords, keep, kept, mergeProgress, type Progress, type WordOp } from '../lib/sync'
import { KanaSection } from './KanaSection'
import dynamic from 'next/dynamic'
import type { VocabCards } from './VocabSection'

const VocabSection = dynamic(() => import('./VocabSection').then((m) => m.VocabSection), {
  loading: () => <Loading>正在打开听词…</Loading>,
})
import type { Card, Rating } from '../lib/srs'
import styles from './japanese.module.css'

type Tab = 'today' | 'phrases' | 'kana' | 'vocab'

type View = { kind: 'home' } | { kind: 'scene'; scene: SceneId } | { kind: 'practice'; scene: SceneId | null }
type Filter = AnimeId | 'all'

const PRACTICE_SIZE = 10

function matches(p: Phrase, filter: Filter): boolean {
  return filter === 'all' || p.anime.includes(filter)
}

async function loadProgress(): Promise<Progress> {
  const res = await accountFetch('/api/japanese/progress')
  if (res.status === 401) {
    window.location.href = `/login?callbackUrl=${encodeURIComponent(window.location.pathname)}`
    throw new Error('请先登录。')
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data?.error || `出错了（${res.status}）`)
  return {
    journey: data.journey,
    rewards: data.rewards,
    learned: data.learned ?? [],
    listen: data.listen ?? {},
    kana: data.kana ?? {},
    vocabNew: data.vocabNew,
    vocabStar: data.vocabStar,
    vocabGoal: data.vocabGoal,
  }
}

async function loadVocab(): Promise<VocabCards> {
  const res = await accountFetch('/api/japanese/vocab')
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data?.error || `出错了（${res.status}）`)
  return data.cards ?? {}
}

// 听词打分时只存这一个词，词库再大也不用整份重写。
// rating 4 是标熟知，0 是撤销熟知（写回原来的状态）；card 是 undefined 时删掉这个词的记录。
async function storeWord({ id, card, rating, at, correction }: WordOp): Promise<void> {
  const res = await accountFetch('/api/japanese/vocab', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(card ? { id, card, rating, at, correction } : { id, remove: true, at }),
  })
  if (!res.ok) {
    const data = await res.json().catch(() => ({}))
    if (res.status === 400) throw new Refused(data?.error || '这个词的数据不对')
    throw new Error(data?.error || `保存失败（${res.status}）`)
  }
}

// 服务器明确说数据不对：再试也不会成功。
class Refused extends Error {}

async function storeProgress(progress: Progress): Promise<void> {
  const res = await accountFetch('/api/japanese/progress', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(progress),
  })
  if (!res.ok) {
    const data = await res.json().catch(() => ({}))
    if (res.status === 400) throw new Refused(data?.error || '进度数据不对')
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
  const [shadow, setShadow] = useState<Phrase | null>(null)
  const [tab, setTab] = useState<Tab>('today')
  const [progress, setProgress] = useState<Progress>({ learned: [], listen: {}, kana: {} })
  const progressRef = useRef(progress)
  const baseRef = useRef(progress) // 确认已经在服务器上的那份；和 progressRef 不是同一个，就是有没存上的
  const words = useRef<WordOp[]>([]) // 还没存上的打分，按顺序
  const syncing = useRef(false)
  const recheck = useRef(false) // 存之前要先看服务器：上次没存上，或页面刚从后台回来
  const refused = useRef(false) // 服务器明确拒绝了这份进度：别每 30 秒无限重试，等下一次改动再试
  const [loaded, setLoaded] = useState(false)
  const [vocab, setVocab] = useState<VocabCards>({})
  const [vocabLoaded, setVocabLoaded] = useState(false)
  const [vocabFocus, setVocabFocus] = useState(false) // 听词的专注模式：只显示背词
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [offline, setOffline] = useState<'' | 'waiting' | 'local'>('') // 有进度还没存上时的提示

  useEffect(() => {
    let cancelled = false
    const savedTab = window.localStorage.getItem(accountKey('jp-tab'))
    if (location.hash === '#go') setTab('today')
    else if (savedTab === 'phrases' || savedTab === 'kana' || savedTab === 'vocab') setTab(savedTab)
    loadProgress()
      .then((p) => {
        if (cancelled) return
        // 上次没存上就关了页面：把留在这台设备上的补回来。
        const left = kept<{ base: Progress; local: Progress }>(accountKey('jp-unsaved'))
        const next = left ? mergeProgress(left.base, left.local, p) : p
        setLoaded(true)
        baseRef.current = p
        progressRef.current = next
        setProgress(next)
      })
      .catch((e: Error) => {
        if (!cancelled) setError('进度未加载，暂不保存新成绩。请刷新重试。' + e.message)
      })
      .then(() => loadVocab())
      .then((cards) => {
        if (cancelled || !cards) return
        words.current = kept<WordOp[]>(accountKey('jp-unsaved-words')) ?? []
        setVocab(applyWords(cards, words.current))
        setVocabLoaded(true)
      })
      .catch((e: Error) => {
        if (!cancelled) setError('听词进度未加载，暂不保存。请刷新重试。' + e.message)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  // 存没存上的，需要时先和服务器上的合并。同一时间只跑一个，跑的时候又有新改动就接着存。
  const sync = useCallback(async () => {
    if (syncing.current || refused.current) return
    syncing.current = true
    try {
      for (;;) {
        const local = progressRef.current
        const dirty = local !== baseRef.current
        const refreshed = recheck.current
        const saved = words.current.length
        if (!dirty && !refreshed && !saved) break
        recheck.current = false

        // 听词一条一条补存；服务器不收的那条跳过，免得挡住后面的。
        while (words.current.length) {
          const op = words.current[0]
          try {
            await storeWord(op)
          } catch (e) {
            if (!(e instanceof Refused)) throw e
            setError('有一个词的进度没存上：' + e.message)
          }
          words.current = words.current.slice(1)
          keep(accountKey('jp-unsaved-words'), words.current.length ? words.current : undefined)
        }

        const [server, cards] = refreshed ? await Promise.all([loadProgress(), loadVocab()]) : [null, null]
        let next = server ?? local
        if (dirty) {
          if (server) next = mergeProgress(baseRef.current, local, server)
          await storeProgress(next)
        }
        // 存的时候又改了：把新改动接到刚存好的那份上，下一轮再存。
        const newer = progressRef.current
        baseRef.current = next
        progressRef.current = newer === local ? next : mergeProgress(local, newer, next)
        setProgress(progressRef.current)
        keep(accountKey('jp-unsaved'), newer === local ? undefined : { base: next, local: progressRef.current })
        if (cards) setVocab(applyWords(cards, words.current))
      }
      setOffline('')
    } catch (e) {
      if (e instanceof Refused) {
        refused.current = true
        setError('进度没存上（服务器拒绝了这份数据，先留在这台设备上）：' + e.message)
        return
      }
      recheck.current = true
      if (progressRef.current !== baseRef.current || words.current.length) {
        setOffline(navigator.onLine ? 'waiting' : 'local')
      }
    } finally {
      syncing.current = false
    }
  }, [])

  // 换设备：在笔记本上背了词，切到 iPad 上这个页面时，先补存本机的，再拉最新进度。
  useEffect(() => {
    if (!loaded || !vocabLoaded) return
    const refresh = () => {
      if (document.visibilityState !== 'visible') return
      recheck.current = true
      void sync()
    }
    const retry = window.setInterval(() => {
      if (progressRef.current !== baseRef.current || words.current.length) void sync()
    }, 30_000)
    void sync() // 上次留下的
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('focus', refresh)
    window.addEventListener('online', refresh)
    return () => {
      window.clearInterval(retry)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('focus', refresh)
      window.removeEventListener('online', refresh)
    }
  }, [loaded, vocabLoaded, sync])

  // 改进度：页面上马上变，先留一份在这台设备上，再存到服务器。
  const update = useCallback(
    (change: (p: Progress) => Progress) => {
      if (!loaded) return
      refused.current = false
      const next = change(progressRef.current)
      progressRef.current = next
      setProgress(next)
      keep(accountKey('jp-unsaved'), { base: baseRef.current, local: next })
      void sync()
    },
    [loaded, sync],
  )

  const markPhrase = (id: string, level: number) =>
    update((p) => ({
      ...p,
      rewards: reward(p.rewards ?? emptyRewards, level === 2 ? 'correct' : 'attempt'),
      learned: level === 2 && !p.learned.includes(id) ? [...p.learned, id] : p.learned,
      listen: { ...p.listen, [id]: { level, at: Date.now() } },
    }))
  const toggleLearned = (id: string) =>
    update((p) => ({
      ...p,
      learned: p.learned.includes(id) ? p.learned.filter((x) => x !== id) : [...p.learned, id],
    }))

  const learned = useMemo(() => new Set(progress.learned), [progress.learned])
  const visible = useMemo(() => PHRASES.filter((p) => matches(p, filter)), [filter])

  const switchTab = (next: Tab) => {
    speech.stop()
    setTab(next)
    window.localStorage.setItem(accountKey('jp-tab'), next)
    setView({ kind: 'home' })
    window.scrollTo({ top: 0 })
  }

  const scoreKana = (key: string, correct: boolean) => update((p) => scoreAnswer(p, key, correct, Date.now()))

  const markWord = (id: string, card: Card | undefined, rating: Rating | 0 | 4, correction = false) => {
    if (!vocabLoaded) return
    setVocab((v) => {
      const next = { ...v }
      if (card) next[id] = card
      else delete next[id]
      return next
    })
    words.current = [...words.current, { id, card, rating, at: Date.now(), correction }]
    keep(accountKey('jp-unsaved-words'), words.current)
    void sync()
  }

  const rateWord = (id: string, card: Card, rating: Rating, correction = false) => {
    if (!vocabLoaded) return
    markWord(id, card, rating, correction)
    update((p) => {
      const r = p.rewards ?? emptyRewards
      // A correction changes the prior +3 to +1 without counting a second answer.
      return { ...p, rewards: correction ? { ...r, xp: Math.max(0, r.xp - 2) } : reward(r, rating === 3 ? 'correct' : 'attempt') }
    })
  }

  const stars = useMemo(() => new Set(progress.vocabStar ?? []), [progress.vocabStar])
  const toggleStar = (id: string) =>
    update((p) => {
      const list = p.vocabStar ?? []
      return { ...p, vocabStar: list.includes(id) ? list.filter((x) => x !== id) : [...list, id] }
    })

  const go = (next: View) => {
    speech.stop()
    setView(next)
    window.scrollTo({ top: 0 })
  }

  return (
    <div className={`${styles.page} ${tab !== 'phrases' ? styles.pageWide : ''}`}>
      {!(tab === 'vocab' && vocabFocus) && (
        <StudioBar
          vocab={tab === 'vocab'}
          quiet={tab === 'today'}
          audio={speech}
          rewards={progress.rewards ?? emptyRewards}
          known={Object.values(progress.kana).filter((x) => x.score >= 3).length}
          learned={learned.size}
        />
      )}
      {error && (
        <div className={styles.error} role="alert">
          {error}
          <button type="button" onClick={() => setError(null)} className={styles.errorClose} aria-label="关闭">
            ×
          </button>
        </div>
      )}

      {offline && (
        <div className={styles.offline}>
          <SaveNote state={offline}>进度连上网会自动补存</SaveNote>
        </div>
      )}

      {(view.kind === 'home' || tab !== 'phrases') && !(tab === 'vocab' && vocabFocus) && (
        <div className={styles.tabs} role="tablist">
          <button
            role="tab"
            type="button"
            aria-selected={tab === 'today'}
            className={tab === 'today' ? styles.tabOn : styles.tab}
            onClick={() => switchTab('today')}
          >
            今日学习
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'phrases'}
            className={tab === 'phrases' ? styles.tabOn : styles.tab}
            onClick={() => switchTab('phrases')}
          >
            动漫常用句
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'kana'}
            className={tab === 'kana' ? styles.tabOn : styles.tab}
            onClick={() => switchTab('kana')}
          >
            五十音
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'vocab'}
            className={tab === 'vocab' ? styles.tabOn : styles.tab}
            onClick={() => switchTab('vocab')}
          >
            听词
          </button>
        </div>
      )}

      {loading && (
        <Loading>正在读取进度…</Loading>
      )}
      {!loading &&
        tab === 'today' &&
        (loaded ? (
          <Journey
            marks={progress.listen}
            onMark={markPhrase}
            onShadow={(p) => {
              speech.stop()
              setShadow(p)
            }}
            audio={speech}
            progress={progress}
            save={(study) => update((p) => ({ ...p, ...study }))}
            onPractice={() => switchTab('kana')}
            onVocab={() => switchTab('vocab')}
            vocab={vocabLoaded ? vocab : undefined}
          />
        ) : (
          <Trouble onRetry={() => window.location.reload()}>学习进度没有读出来，进度都还在。</Trouble>
        ))}
      {!loading && tab === 'kana' && <KanaSection scores={progress.kana} onScore={scoreKana} audio={speech} />}
      {!loading && tab === 'vocab' && (
        <VocabSection
          cards={vocab}
          newPerDay={progress.vocabNew ?? 20}
          setNewPerDay={(n) => update((p) => ({ ...p, vocabNew: n }))}
          onRate={rateWord}
          onMark={markWord}
          onFocusChange={setVocabFocus}
          stars={stars}
          onStar={toggleStar}
          goal={progress.vocabGoal}
          setGoal={(g) => update((p) => ({ ...p, vocabGoal: g }))}
          audio={speech}
          loaded={vocabLoaded}
        />
      )}

      {!loading && tab === 'phrases' && view.kind === 'home' && (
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
          audio={speech}
          onShadow={(p) => {
            speech.stop()
            setShadow(p)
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
          audio={speech}
          onMark={markPhrase}
          onExit={() => go(view.scene ? { kind: 'scene', scene: view.scene } : { kind: 'home' })}
        />
      )}
      {shadow && (
        <Shadow
          phrase={shadow}
          audio={speech}
          close={() => setShadow(null)}
          onComplete={() => update((p) => ({ ...p, rewards: reward(p.rewards ?? emptyRewards, 'shadow') }))}
        />
      )}
      <Credits />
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
        <p className={styles.sub}>{loaded ? `已学会 ${done} / ${visible.length} 句` : '进度未连接'} · 点 ▶ 听发音</p>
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
  audio,
  onShadow,
  onToggle,
  onBack,
  onPractice,
}: {
  scene: SceneId
  phrases: Phrase[]
  filter: Filter
  setFilter: (f: Filter) => void
  learned: Set<string>
  audio: Speech
  onShadow: (p: Phrase) => void
  onToggle: (id: string) => void
  onBack: () => void
  onPractice: () => void
}) {
  const s = sceneOf(scene)
  const all = audio.position?.group === 'scene'
  const [tone, setTone] = useState(false)
  const [repeat, setRepeat] = useState(1)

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

      <Chips
        filter={filter}
        setFilter={(f) => {
          audio.stop()
          setFilter(f)
        }}
      />

      <div className={styles.tools}>
        {all ? (
          <button type="button" className={styles.toolOn} onClick={audio.stop}>
            <StopIcon /> 停止
          </button>
        ) : (
          <button
            type="button"
            className={styles.tool}
            disabled={phrases.length === 0}
            onClick={() => {
              void audio.run(Array.from({ length: repeat }, () => phrases.map((p) => ({ text: p.jp }))).flat(), 'scene')
            }}
          >
            <PlayIcon size={14} /> 全部连播
          </button>
        )}
        <button
          type="button"
          className={styles.tool}
          onClick={() => {
            audio.stop()
            setRepeat((n) => (n === 3 ? 1 : n + 1))
          }}
        >
          循环 ×{repeat}
        </button>
        <button
          type="button"
          className={tone ? styles.toolOn : styles.tool}
          aria-expanded={tone}
          onClick={() => {
            audio.stop()
            setTone((v) => !v)
          }}
        >
          语气对比
        </button>
        <button type="button" className={styles.tool} onClick={onPractice} disabled={phrases.length === 0}>
          练这一组
        </button>
      </div>

      {tone && (
        <section className={styles.panel}>
          <div className={styles.between}>
            <strong>怎么说「等一下」？</strong>
            <button
              className={styles.tool}
              onClick={() =>
                audio.position?.group === 'tone'
                  ? audio.stop()
                  : audio.run(
                      REGISTER.map(([, text]) => ({ text })),
                      'tone',
                    )
              }
            >
              {audio.position?.group === 'tone' ? '停止' : '依次听'}
            </button>
          </div>
          {REGISTER.map(([id, text, note]) => (
            <button key={id} className={styles.tone} aria-pressed={audio.position?.text === text} onClick={() => audio.speak(text)}>
              <span lang="ja">▶ {text}</span>
              <small>{note}</small>
            </button>
          ))}
        </section>
      )}
      <ul className={styles.list}>
        {phrases.map((p) => (
          <li
            key={p.id}
            className={`${styles.row} ${audio.position?.text === p.jp || (p.polite && audio.position?.text === p.polite) ? styles.rowPlaying : ''}`}
          >
            <button type="button" className={styles.play} onClick={() => audio.speak(p.jp)} aria-label={`播放 ${p.jp}`}>
              <PlayIcon />
            </button>
            <div className={styles.rowText}>
              <button className={styles.shadowBtn} onClick={() => onShadow(p)} aria-label={`跟读 ${p.jp}`}>
                跟读
              </button>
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
                  <button type="button" className={styles.politeBtn} onClick={() => audio.speak(p.polite!)} lang="ja">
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
  audio,
  onMark,
  onExit,
}: {
  pool: Phrase[]
  title: string
  progress: Progress
  audio: Speech
  onMark: (id: string, level: number) => void
  onExit: () => void
}) {
  // 只在开始时排一次队，练习中途进度变化不打乱顺序。
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const queue = useMemo(() => buildQueue(pool, progress), [])
  const [index, setIndex] = useState(0)
  const [shown, setShown] = useState(false)
  const [results, setResults] = useState<number[]>([])
  const current = queue[index]
  const { ready, replay } = useListening(audio, current?.jp, index)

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
    if (!ready) return
    onMark(current.id, level)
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
        <button type="button" className={styles.bigPlay} onClick={() => replay()} aria-label="再听一遍">
          <PlayIcon size={40} />
        </button>
        <ListenButtons replay={replay} />
        {!ready && (
          <p role="status" className={styles.cue}>
            {audio.position ? '正在播放…' : '请点播放，听完再看答案'}
          </p>
        )}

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
          <button type="button" className={styles.showBtn} disabled={!ready} onClick={() => setShown(true)}>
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
