'use client'

import Link from 'next/link'
import Image from 'next/image'
import { useCallback, useEffect, useRef, useState } from 'react'
import { formatDay } from '@/features/workout/lib/dates'
import { isDaily, attributes, sports, xpPerSport, nightHour, type Diary } from './journey'
import s from './journal.module.css'

function Landscape() {
  return (
    <svg className={s.landscape} viewBox="0 0 1100 320" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <path id="fir" d="M0 0 -10 24 -5 22 -17 43 -10 41 -23 65 -5 62 -4 80 4 80 5 62 23 65 10 41 17 43 5 22 10 24Z" />
        <pattern id="stars" width="221" height="103" patternUnits="userSpaceOnUse">
          <g fill="#ffe3ab">
            <circle cx="23" cy="28" r="1.2" />
            <circle cx="198" cy="68" r=".9" />
            <circle cx="75" cy="87" r=".75" />
            <path d="M133 32l1 5 4 1-4 1-1 5-1-5-4-1 4-1Z" />
          </g>
        </pattern>
      </defs>
      <path fill="url(#stars)" d="M0 0H1100V260H0Z" />
      <path fill="#495275" d="M0 208 115 125 250 216 416 116 478 167 572 94 744 221 950 167 1070 67 1100 85V320H0Z" />
      <path fill="#968598" d="M506 145 572 94 648 150 605 133 583 140 562 122Z M1005 121 1070 67 1100 85V98L1060 91Z" />
      <path
        fill="#273951"
        d="M0 249 180 155 340 215 420 166 490 210 654 151 800 254 920 196 1000 211 1100 148V320H0Z"
      />
      <g fill="#142738">
        {Array.from({ length: 45 }, (_, i) => (
          <use key={i} href="#fir" transform={`translate(${i * 26} ${208 + Math.cos(i * 0.72) * 26}) scale(1.5)`} />
        ))}
        <path d="M0 260H1100V320H0Z" />
      </g>
      <path fill="#101c29" d="M0 240Q450 325 655 277T1100 267V320H0Z" />
    </svg>
  )
}

function Party({ book }: { book?: Diary }) {
  const xp = book?.xp ?? 0
  return (
    <section className={s.cover}>
      <Landscape />
      <Image
        src="/adventure-duo.webp"
        className={s.duo}
        width={1536}
        height={1024}
        priority
        unoptimized
        alt="布布背着蓝挎包提灯，一二系着黑领结、背着黄挎包看地图，两人牵手出发"
      />
      <div className={s.intro}>
        <div className={s.label}>✦　星灯小队　/　LV. {book ? 1 + Math.floor(xp / 100) : '–'}</div>
        <h1>
          布布和一二的
          <br />
          <em>日记</em>
        </h1>
        <div className={s.level}>
          <progress aria-label="升级进度" value={xp % 100} max="100" />
          <span>{xp % 100} / 100 XP</span>
        </div>
        <div className={s.stats}>
          {(Object.keys(attributes) as (keyof typeof attributes)[]).map((k) => (
            <span key={k}>
              {attributes[k]} <b>{book?.stats[k] ?? '–'}</b>
            </span>
          ))}
        </div>
      </div>
    </section>
  )
}

function Bosses({ book }: { book: Diary }) {
  return (
    <section className={s.panel}>
      <h2>
        <span>♜</span> Boss 图鉴
      </h2>
      {!book.bosses.length && <p>在健身记录里设下一个目标，就会遇见守关的 Boss。比如，完攀 V5 要挑战岩壁守卫。</p>}
      {book.bosses.map((boss, i) => (
        <div className={s.boss} key={i}>
          <div>
            <strong>{boss.name}</strong>
            <small>{boss.done ? '已达成' : '挑战中'}</small>
          </div>
          <p>{boss.title}</p>
          <progress aria-label={boss.title} value={boss.done ? 1 : Math.min(0.99, boss.pct)} max="1" />
          <small>{boss.detail}</small>
        </div>
      ))}
      <Link href="/apps/workout" className={s.link}>
        去健身记录 ↗
      </Link>
    </section>
  )
}

function Moments({
  book,
  busy,
  save,
}: {
  book: Diary
  busy: boolean
  save: (date: string, moment: string, previous: string) => Promise<boolean | undefined>
}) {
  const [date, setDate] = useState('')
  const [draft, setDraft] = useState<{ date: string; value: string; previous: string }>()
  const [status, setStatus] = useState('')
  const when = draft?.date || date || book.today
  const record = book.days.find((day) => day.date === when)
  const saved = record?.moment || ''
  const text = draft?.value ?? saved
  const dirty = text.trim() !== saved
  const change = (value: string) => {
    if (dirty && !confirm('放弃这次还没有保存的修改吗？')) return
    setDate(value)
    setDraft(undefined)
    setStatus('')
  }
  return (
    <form
      className={s.moments}
      onSubmit={async (e) => {
        e.preventDefault()
        if (!dirty || busy) return
        if ((record?.title || !text.trim()) && !confirm('保存后，这一天原有的章节会清除，可以重新生成。确定继续吗？'))
          return
        if (await save(when, text.trim(), draft?.previous ?? saved)) {
          setDraft(undefined)
          setStatus(
            text.trim()
              ? when < book.start
                ? '已保存，请点下方「补写这一章」。'
                : '已保存，可以现在写这一章，或等夜间续写。'
              : '随记已删除。'
          )
        }
      }}
    >
      <div>
        <label htmlFor="memory">✦ 今天一起做了什么？</label>
        {when !== book.today && (
          <button type="button" disabled={busy} onClick={() => change('')}>
            回到今天
          </button>
        )}
        <input
          type="date"
          aria-label="随记日期"
          min="1970-01-01"
          max={book.today}
          disabled={busy}
          value={when}
          onChange={(e) => change(e.target.value)}
        />
      </div>
      <textarea
        id="memory"
        rows={2}
        maxLength={1200}
        value={text}
        placeholder="今天和一二去看了电影，散场时下雨了，我们撑着同一把伞回家。"
        disabled={busy}
        onChange={(e) => {
          setStatus('')
          setDraft({ date: when, value: e.target.value, previous: draft?.previous ?? saved })
        }}
      />
      <div>
        <small role="status">
          {status ||
            (dirty && record?.title ? '修改后需要重写当天章节。' : 'AI 会把随记写成日常篇，有目标突破时写成冒险篇。')}
        </small>
        <button className={s.cta} disabled={busy || !dirty}>
          {!text.trim() && saved ? '删除随记' : dirty || !saved ? '保存随记' : '已保存'}
        </button>
      </div>
    </form>
  )
}

export default function Journal() {
  const owner = useRef('')
  const lastRequest = useRef(0)
  const [book, setBook] = useState<Diary>()
  const [loading, setLoading] = useState('read')
  const [error, setError] = useState('')
  const load = useCallback(
    async (
      action: 'read' | 'write' | 'night' | 'moment',
      date?: string,
      signal?: AbortSignal,
      edit?: { moment: string; previous: string }
    ): Promise<boolean | undefined> => {
      const requestId = ++lastRequest.current
      const current = () => !signal?.aborted && requestId === lastRequest.current
      const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
      setError('')
      setLoading(action)
      try {
        const res = await fetch('/api/adventure', {
          method: 'POST',
          signal,
          headers: { 'Content-Type': 'application/json', 'x-workout-owner': owner.current },
          body: JSON.stringify({ zone, action, date, ...edit }),
        })
        const data = await res.json()
        if (!current()) return
        if (!res.ok) {
          if (res.status === 401 || data.accountChanged) {
            owner.current = ''
            setBook(undefined)
          }
          setError(data.error)
          return
        }
        owner.current = data.owner
        setBook(data)
        // Catch up one missed night when the reader visits, even if the scheduler was offline.
        if (action === 'read' && !date && data.due) await load('night', data.due, signal)
        return true
      } catch {
        if (current()) setError('连接中断了，请刷新重试。')
      } finally {
        if (current()) setLoading('')
      }
    },
    []
  )
  useEffect(() => {
    const controller = new AbortController()
    void load('read', undefined, controller.signal)
    const onReturn = () => {
      if (document.visibilityState === 'visible') void load('read', undefined, controller.signal)
    }
    document.addEventListener('visibilitychange', onReturn)
    return () => {
      document.removeEventListener('visibilitychange', onReturn)
      controller.abort()
    }
  }, [load])

  const zone =
    book &&
    new Intl.DateTimeFormat('zh-CN', { timeZone: book.zone, timeZoneName: 'longGeneric' })
      .formatToParts()
      .find((p) => p.type === 'timeZoneName')?.value
  const day = book?.selected
  const index = book?.days.findIndex((d) => d.date === day?.date) ?? -1
  const current = book?.days[index]
  const busy = Boolean(loading)
  function turn(date: string) {
    void load('read', date)
    document.getElementById('reader')?.scrollIntoView({ block: 'start' })
  }
  return (
    <main className={s.wrap}>
      <Party book={book} />
      <div className={s.strip}>
        <span>
          {book
            ? (book.today === book.days.at(-1)?.date
                ? book.days.at(-1)?.kinds.length
                  ? '今日已训练'
                  : '今日有随记'
                : '今日休营') + ` · ${zone} 每晚 ${nightHour}:00 后续写`
            : '星灯小队的营地'}
        </span>
        <button disabled={busy} onClick={() => load('read')}>
          ↻ 刷新
        </button>
      </div>
      {book && (
        <Moments
          key={book.owner}
          book={book}
          busy={busy}
          save={(date, moment, previous) => load('moment', date, undefined, { moment, previous })}
        />
      )}
      {error && (
        <p role="alert" className={s.error}>
          {error}
        </p>
      )}
      {!book && !error && <p role="status">正在翻开日记…</p>}
      {book && (
        <div className={s.columns}>
          <article className={s.reader} id="reader" aria-busy={busy}>
            <div className={s.label}>
              {day
                ? `${day.date.slice(0, 4)} 年 ${formatDay(day.date)}　·　${isDaily(day) ? '日常篇' : '冒险篇'}${day.xp ? '　+' + day.xp + ' XP' : ''}`
                : '序章　·　星灯初亮'}
            </div>
            <h2>{current?.title ?? (day ? (day.wins.length ? '决战之日' : '等待落笔') : '地图上的第一颗星')}</h2>
            {!!day?.wins.length &&
              day.wins.map((w, i) => (
                <div className={s.win} key={i}>
                  ✦ 击败 {w}
                </div>
              ))}
            <div aria-live="polite" className={s.prose}>
              {book.story ? (
                book.story.split(/\n+/).map((p, i) => <p key={i}>{p}</p>)
              ) : !day ? (
                <>
                  <p>布布把灯举高了一点。一二摊开地图，小爪子沿着虚线一路划过去，停在一片空白上。</p>
                  <p>“路呢？”</p>
                  <p>“得我们自己走出来呀。”一二牵起他的手。两只小脚刚迈出一步，纸上就亮起了一颗星。</p>
                </>
              ) : (
                <p>
                  {day.date === book.today
                    ? '今晚，布布和一二会把今天的经历写进日记。也可以现在就写。'
                    : '这一天的经历已经收好，可以补写成一章。'}
                </p>
              )}
            </div>
            {day ? (
              <>
                <section className={s.facts}>
                  <div>
                    {day.kinds.map((k) => (
                      <span key={k}>
                        {sports[k]} · {attributes[k]} +1
                      </span>
                    ))}
                  </div>
                  {day.moment && <p style={{ whiteSpace: 'pre-wrap' }}>✦ 生活随记　{day.moment}</p>}
                  {day.facts.map((f, i) => (
                    <p key={i}>{f}</p>
                  ))}
                </section>
                {!book.story && (
                  <button className={s.cta} disabled={busy} onClick={() => load('write', day.date)}>
                    {busy ? '正在翻开日记…' : day.date === book.today ? '现在写这一章' : '补写这一章'}
                  </button>
                )}
              </>
            ) : (
              <>
                <p>写一条生活随记，或者记一次训练，就可以开始第一章。</p>
                <Link className={s.cta} href="/apps/workout">
                  去记录第一次训练 ↗
                </Link>
              </>
            )}
            {(loading === 'write' || loading === 'night') && <p role="status">一二正在写日记，请稍候…</p>}
            {book.days.length > 1 && (
              <nav>
                <button disabled={busy || index <= 0} onClick={() => turn(book.days[index - 1].date)}>
                  ← 上一天
                </button>
                <span>
                  {index + 1} / {book.days.length}
                </span>
                <button
                  disabled={busy || index >= book.days.length - 1}
                  onClick={() => turn(book.days[index + 1].date)}
                >
                  下一天 →
                </button>
              </nav>
            )}
          </article>
          <aside>
            <Bosses book={book} />
            <section className={s.panel}>
              <h2>
                <span>☷</span> 旅途目录
              </h2>
              <div className={s.list}>
                {[...book.days].reverse().map((d) => (
                  <button key={d.date} disabled={busy} aria-current={d.date === day?.date} onClick={() => turn(d.date)}>
                    <time>{d.date.slice(5)}</time>
                    {d.title ?? (isDaily(d) ? '日常随记' : d.wins.length ? '决战之日' : '等待落笔')}
                  </button>
                ))}
              </div>
              {!day && <p>写下今天的趣事，第一章就会出现在这里。</p>}
            </section>
            <p className={s.hint}>
              每种运动每天加 1 点对应属性和 {xpPerSport} XP，累计 100 XP
              升一级。历史训练也计入成长。生活随记只影响剧情，不计入经验或战果。
            </p>
          </aside>
        </div>
      )}
    </main>
  )
}
