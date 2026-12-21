'use client'

import { accountFetch } from '@/shared/lib/accountClient'
import { useEffect, useMemo, useState } from 'react'
import { VOCAB_TOPICS, WORDS, exampleSay, wordSay, wordText, type Word } from '../lib/vocab'
import { DAY, isSolid, retrievability, startOfDay, type Card } from '../lib/srs'
import { exampleClip, wordClip } from '../lib/vocabAudio'
import type { Speech } from './useSpeech'
import type { VocabCards } from './VocabSection'
import styles from './japanese.module.css'

// 听词的词表（带生词本）和学习数据页。

type Status = 'new' | 'learning' | 'solid' | 'known'

export function wordStatus(card: Card | undefined): Status {
  if (!card) return 'new'
  if (card.known) return 'known'
  return isSolid(card) ? 'solid' : 'learning'
}

const STATUS_NAME: Record<Status, string> = { new: '未学', learning: '在学', solid: '记牢', known: '熟知' }

function PlayIcon({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
      <path d="M5 3.2v9.6c0 .5.5.8.9.5l7.4-4.8c.4-.2.4-.8 0-1L5.9 2.7c-.4-.3-.9 0-.9.5Z" fill="currentColor" />
    </svg>
  )
}

function dueText(card: Card, now: number) {
  if (card.due <= now) return '今天复习'
  const days = Math.round((startOfDay(card.due) - startOfDay(now)) / DAY)
  return days === 1 ? '明天复习' : `${days} 天后复习`
}

// ---------- 词表和生词本 ----------

type Filter = 'all' | Status | 'star'
const FILTERS: [Filter, string][] = [
  ['all', '全部'],
  ['new', '未学'],
  ['learning', '在学'],
  ['solid', '记牢'],
  ['known', '熟知'],
  ['star', '生词本'],
]
const PAGE = 80

const norm = (s: string) => s.toLowerCase().replace(/[\s-]/g, '')

export function WordList({
  cards,
  stars,
  onStar,
  onKnown,
  audio,
}: {
  cards: VocabCards
  stars: Set<string>
  onStar: (id: string) => void
  onKnown: (word: Word, known: boolean) => void
  audio: Speech
}) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [topic, setTopic] = useState('all')
  const [open, setOpen] = useState<string | null>(null)
  const [shown, setShown] = useState(PAGE)
  const now = Date.now()

  const counts = useMemo(() => {
    const c: Record<Filter, number> = { all: WORDS.length, new: 0, learning: 0, solid: 0, known: 0, star: 0 }
    for (const w of WORDS) {
      c[wordStatus(cards[w.id])]++
      if (stars.has(w.id)) c.star++
    }
    return c
  }, [cards, stars])

  // 每个话题学过几个（话题按钮上显示）
  const topics = useMemo(
    () =>
      VOCAB_TOPICS.map((t) => {
        const words = WORDS.filter((w) => w.t === t.id)
        return { t, total: words.length, learned: words.filter((w) => cards[w.id]).length }
      }),
    [cards],
  )

  const list = useMemo(() => {
    const q = norm(query.trim())
    return WORDS.filter((w) => {
      if (topic !== 'all' && w.t !== topic) return false
      if (filter === 'star' ? !stars.has(w.id) : filter !== 'all' && wordStatus(cards[w.id]) !== filter) return false
      if (!q) return true
      return [w.kana, w.kanji ?? '', w.romaji, w.zh].some((s) => norm(s).includes(q))
    })
  }, [query, filter, topic, cards, stars])

  useEffect(() => setShown(PAGE), [query, filter, topic])

  return (
    <div className={styles.vocabCard}>
      <div className={styles.vlHead}>
        <h1 className={styles.vocabTitle}>词表</h1>
        <small className={styles.sub}>
          {list.length} 个词
        </small>
      </div>
      <input
        className={styles.vlSearch}
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="搜假名、汉字、罗马字或中文，比如 mizu、水"
        aria-label="搜索词"
      />
      <div className={styles.vlTopics} role="group" aria-label="话题">
        <button type="button" className={topic === 'all' ? styles.vlTopicOn : styles.vlTopicBtn} onClick={() => setTopic('all')}>
          全部
          <small>{WORDS.length}</small>
        </button>
        {topics.map(({ t, total, learned }) => (
          <button
            key={t.id}
            type="button"
            className={topic === t.id ? styles.vlTopicOn : styles.vlTopicBtn}
            onClick={() => setTopic(topic === t.id ? 'all' : t.id)}
            title={t.desc}
          >
            {t.name}
            <small>
              {learned}/{total}
            </small>
          </button>
        ))}
      </div>
      <div className={styles.vlFilters}>
        {FILTERS.map(([id, name]) => (
          <button key={id} type="button" className={`${styles.chip} ${filter === id ? styles.chipOn : ''}`} onClick={() => setFilter(id)}>
            {name} {counts[id]}
          </button>
        ))}
      </div>
      {filter === 'star' && counts.star === 0 && <p className={styles.vocabNote}>生词本还是空的。在词表或者背词时点星号，就能把不熟的词收进来。</p>}
      <ul className={styles.vlList}>
        {list.slice(0, shown).map((w) => {
          const card = cards[w.id]
          const status = wordStatus(card)
          const starred = stars.has(w.id)
          return (
            <li key={w.id} className={styles.vlRow}>
              <div className={styles.vlMain}>
                <button
                  type="button"
                  className={styles.vlPlay}
                  onClick={() => void audio.speak(wordSay(w), undefined, wordClip(w.id))}
                  aria-label={`听 ${w.kana}`}
                >
                  <PlayIcon />
                </button>
                <button type="button" className={styles.vlText} onClick={() => setOpen(open === w.id ? null : w.id)} aria-expanded={open === w.id}>
                  <span lang="ja" className={styles.vlWord}>
                    {wordText(w)}
                    {w.kanji && <small> {w.kana}</small>}
                  </span>
                  <span className={styles.vlZh}>{w.zh}</span>
                </button>
                <span className={`${styles.vlStatus} ${styles['vl_' + status]}`}>
                  {STATUS_NAME[status]}
                  {status === 'learning' && card && <small>{dueText(card, now)}</small>}
                </span>
                <button
                  type="button"
                  className={starred ? styles.vlStarOn : styles.vlStar}
                  onClick={() => onStar(w.id)}
                  aria-label={starred ? '移出生词本' : '加入生词本'}
                  aria-pressed={starred}
                >
                  {starred ? '★' : '☆'}
                </button>
              </div>
              {open === w.id && (
                <div className={styles.vlMore}>
                  <button type="button" className={styles.vocabExample} onClick={() => void audio.speak(exampleSay(w), undefined, exampleClip(w.id))}>
                    <span className={styles.vocabExPlay}>
                      <PlayIcon size={12} />
                    </span>
                    <span>
                      <span lang="ja" className={styles.vocabExJp}>
                        {w.ex}
                      </span>
                      <span className={styles.vocabExZh}>{w.exZh}</span>
                    </span>
                  </button>
                  <div className={styles.vlActions}>
                    <span className={styles.vocabPanelNote}>{w.romaji}</span>
                    <button type="button" className={styles.tool} onClick={() => onKnown(w, status !== 'known')}>
                      {status === 'known' ? '取消熟知，重新学' : '标为熟知（不再复习）'}
                    </button>
                  </div>
                </div>
              )}
            </li>
          )
        })}
      </ul>
      {list.length > shown && (
        <button type="button" className={styles.tool} onClick={() => setShown((n) => n + PAGE * 2)}>
          显示更多（还有 {list.length - shown} 个）
        </button>
      )}
      {list.length === 0 && <p className={styles.vocabNote}>没有找到这样的词。</p>}
    </div>
  )
}

// ---------- 学习数据 ----------

interface Day {
  day: string
  fresh: number
  reviews: number
  again: number
  known: number
}

const dayKey = (ms: number) => {
  const d = new Date(ms)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

async function loadStats(): Promise<Day[]> {
  const res = await accountFetch(`/api/japanese/vocab/stats?tz=${new Date().getTimezoneOffset()}`)
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data?.error || `出错了（${res.status}）`)
  return data.days ?? []
}

export function DataPage({ cards, goal, perDay, finish }: { cards: VocabCards; goal?: string; perDay: number; finish: number | null }) {
  const [days, setDays] = useState<Day[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const cardsKey = Object.keys(cards).length

  useEffect(() => {
    let live = true
    loadStats()
      .then((d) => live && setDays(d))
      .catch((e: Error) => live && setError(e.message))
    return () => {
      live = false
    }
  }, [cardsKey])

  const now = Date.now()
  const totals = useMemo(() => {
    let learning = 0
    let solid = 0
    let known = 0
    let sumR = 0
    let nR = 0
    for (const w of WORDS) {
      const c = cards[w.id]
      const s = wordStatus(c)
      if (s === 'learning') learning++
      else if (s === 'solid') solid++
      else if (s === 'known') known++
      if (c && !c.known) {
        sumR += retrievability(c.s, Math.max(0, (now - c.last) / DAY))
        nR++
      }
    }
    return { learning, solid, known, learned: learning + solid + known, recall: nR ? Math.round((sumR / nR) * 100) : null }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cards])

  const byDay = useMemo(() => new Map((days ?? []).map((d) => [d.day, d])), [days])
  const activity = (d: Day | undefined) => (d ? d.fresh + d.reviews : 0)

  // 连续学习天数：从今天往回数；今天还没学就从昨天开始数
  const streak = useMemo(() => {
    let n = 0
    let t = startOfDay(now)
    if (!activity(byDay.get(dayKey(t)))) t -= DAY
    while (activity(byDay.get(dayKey(t))) > 0) {
      n++
      t -= DAY
    }
    return n
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [byDay])

  const studyDays = (days ?? []).filter((d) => activity(d) > 0).length
  const today = byDay.get(dayKey(now))

  // 日历：最近 15 周，每列一周（周一到周日）
  const weeks = 15
  const calendar = useMemo(() => {
    const start = startOfDay(now)
    const dow = (new Date(start).getDay() + 6) % 7 // 周一是 0
    const first = start - (dow + (weeks - 1) * 7) * DAY
    return Array.from({ length: weeks }, (_, w) =>
      Array.from({ length: 7 }, (_, d) => {
        const t = first + (w * 7 + d) * DAY
        return { t, future: t > start, n: activity(byDay.get(dayKey(t))) }
      }),
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [byDay])
  const level = (n: number) => (n === 0 ? 0 : n < 20 ? 1 : n < 50 ? 2 : n < 100 ? 3 : 4)

  // 最近 14 天的柱状图
  const recent = useMemo(
    () =>
      Array.from({ length: 14 }, (_, i) => {
        const t = startOfDay(now) - (13 - i) * DAY
        const d = byDay.get(dayKey(t))
        return { t, fresh: d?.fresh ?? 0, reviews: d?.reviews ?? 0 }
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [byDay],
  )
  const max = Math.max(1, ...recent.map((d) => d.fresh + d.reviews))

  const fmt = (ms: number) => {
    const d = new Date(ms)
    return `${d.getMonth() + 1} 月 ${d.getDate()} 日`
  }

  return (
    <div className={styles.vocabCard}>
      <h1 className={styles.vocabTitle}>学习数据</h1>
      <div className={styles.dpStats}>
        <div>
          <b>{totals.learned}</b>
          <span>学过 / {WORDS.length}</span>
        </div>
        <div>
          <b>{totals.solid}</b>
          <span>记牢了</span>
        </div>
        <div>
          <b>{days ? streak : '…'}</b>
          <span>连续天数</span>
        </div>
        <div>
          <b>{totals.recall === null ? '–' : `${totals.recall}%`}</b>
          <span>现在记得的把握</span>
        </div>
      </div>
      <div className={styles.dpBar} aria-label={`在学 ${totals.learning}，记牢 ${totals.solid}，熟知 ${totals.known}`}>
        <span className={styles.dpSolid} style={{ width: `${(totals.solid / WORDS.length) * 100}%` }} />
        <span className={styles.dpKnown} style={{ width: `${(totals.known / WORDS.length) * 100}%` }} />
        <span className={styles.dpLearning} style={{ width: `${(totals.learning / WORDS.length) * 100}%` }} />
      </div>
      <p className={styles.dpLegend}>
        <span className={styles.dpDotSolid} />记牢 {totals.solid}
        <span className={styles.dpDotKnown} />熟知 {totals.known}
        <span className={styles.dpDotLearning} />在学 {totals.learning}
        <span className={styles.dpDotNew} />未学 {WORDS.length - totals.learned}
      </p>
      <p className={styles.vocabNote}>
        {goal
          ? `目标 ${fmt(new Date(goal + 'T00:00:00').getTime())} 学完，每天 ${perDay} 个新词。`
          : `每天 ${perDay} 个新词，`}
        {finish !== null && !goal ? `照这样 ${fmt(finish)} 学完全部 ${WORDS.length} 个。` : ''}
        {today ? ` 今天新学 ${today.fresh} 个，复习 ${today.reviews} 次。` : ' 今天还没开始。'}
      </p>

      {error && <p className={styles.vocabNote}>每天的记录没读出来：{error}</p>}

      <h2 className={styles.dpH}>学习日历</h2>
      <div className={styles.dpCal} role="img" aria-label={`最近 ${weeks} 周里学了 ${studyDays} 天`}>
        <div className={styles.dpCalDays}>
          {['一', '', '三', '', '五', '', '日'].map((d, i) => (
            <small key={i}>{d}</small>
          ))}
        </div>
        {calendar.map((week, w) => (
          <div key={w} className={styles.dpCalWeek}>
            {week.map(({ t, future, n }) => (
              <span
                key={t}
                className={future ? styles.dpCellFuture : styles[`dpCell${level(n)}`]}
                title={`${fmt(t)}：${n} 个词`}
              />
            ))}
          </div>
        ))}
      </div>
      <p className={styles.dpLegend}>
        一共学了 {studyDays} 天 · 颜色越深当天背的词越多
      </p>

      <h2 className={styles.dpH}>最近两周</h2>
      <div className={styles.dpChart}>
        {recent.map((d) => (
          <div key={d.t} className={styles.dpCol} title={`${fmt(d.t)}：新学 ${d.fresh}，复习 ${d.reviews}`}>
            <small>{d.fresh + d.reviews || ''}</small>
            <span className={styles.dpColReview} style={{ height: `${(d.reviews / max) * 90}px` }} />
            <span className={styles.dpColFresh} style={{ height: `${(d.fresh / max) * 90}px` }} />
            <small>{new Date(d.t).getDate()}</small>
          </div>
        ))}
      </div>
      <p className={styles.dpLegend}>
        <span className={styles.dpDotFresh} />新学
        <span className={styles.dpDotReview} />复习
      </p>
      <p className={styles.vocabPanelNote}>每天的记录从 12 月 18 日听词改成按词存进度以后开始算。</p>
    </div>
  )
}
