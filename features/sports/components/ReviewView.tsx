'use client'

import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'
import { accountFetch } from '@/shared/lib/accountClient'
import { Loading, Trouble } from '@/shared/ui/States'
import { addDays, duration, relativeDay, shortDay, weekStart } from '../lib/dates'
import { LOOK } from '../lib/look'
import { KIND_NAME } from '../lib/names'
import type { WeekReview } from '../lib/weekReview'
import { sportsApi } from './CoachContext'
import { GoalRow } from './Goals'
import { Dot, Shell } from './Shell'
import s from './coach.module.css'

interface Data {
  today: string
  review: WeekReview
  ai: { ready: boolean; text: string | null; stale: boolean }
  missing: string[]
}

/** 一周复盘。先说做了什么，再说看得出来的，最后是下周可以做的。AI 那段点了才写。 */
export function ReviewView() {
  const [data, setData] = useState<Data | null>(null)
  const [week, setWeek] = useState<string | null>(null)
  const [error, setError] = useState('')
  const seq = useRef(0)
  const load = useCallback(async () => {
    const mine = ++seq.current
    setError('')
    try {
      const next = await sportsApi<Data>(`/api/sports/review${week ? `?week=${week}` : ''}`)
      if (mine === seq.current) setData(next)
    } catch (e) {
      if (mine === seq.current) setError((e as Error).message)
    }
  }, [week])
  useEffect(() => void load(), [load])
  if (!data) return <Shell>{error ? <Trouble onRetry={() => void load()}>没读出来：{error}</Trouble> : <Loading />}</Shell>
  const { review: r, today } = data
  const now = r.from === weekStart(today)
  const most = Math.max(1, ...r.month.map((m) => m.minutes))
  const empty = r.days === 0 && r.planned === 0
  return (
    <Shell look={r.sports[0] ? LOOK[r.sports[0].sport] : LOOK.custom}>
      <div className={s.planTop}>
        <h1 className={s.h1}>{now ? '这周' : `${shortDay(r.from)} 到 ${shortDay(r.until)}`}</h1>
        <div>
          <button type="button" className={s.small} onClick={() => setWeek(addDays(r.from, -7))}>
            上一周
          </button>
          {!now && (
            <button type="button" className={s.small} onClick={() => setWeek(addDays(r.from, 7))}>
              下一周
            </button>
          )}
        </div>
      </div>
      {error && <p className={s.hint} role="alert">没更新成：{error}</p>}
      {data.missing.length > 0 && <p className={s.hint}>{data.missing.join('、')}这次没读出来，没算进去。</p>}
      {empty ? (
        <p className={s.hint}>这周还没有记录。</p>
      ) : (
        <div className={s.cols}>
          <div>
            <p className={s.big}>
              {r.days}
              <small>
                天动过{r.minutes ? `，${duration(r.minutes)}` : ''}
              </small>
            </p>
            <p className={s.sum}>
              上一周 {r.before.days} 天{r.before.minutes ? `，${duration(r.before.minutes)}` : ''}
              {r.planned ? `。计划 ${r.planned} 项，做完 ${r.completed} 项` : ''}。
            </p>
            {r.sports.length > 0 && (
              <ul className={s.rows}>
                {r.sports.map((x) => (
                  <li key={x.sport} className={s.row}>
                    <Dot kind={x.sport} size={36} />
                    <span className={s.rowTwo}>
                      <b>{x.name}</b>
                      <small>{x.minutes ? `${duration(x.minutes)}${x.untimed ? `，${x.untimed} 次没记时长` : ''}` : '没记时长'}</small>
                    </span>
                    <span className={s.rowEnd}>
                      <b>{x.times} 次</b>
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {r.highlights.length > 0 && (
              <section className={s.block}>
                <header>
                  <h2>记下来的</h2>
                </header>
                <ul className={s.done}>
                  {r.highlights.map((h) => (
                    <li key={h.href + h.text}>
                      <Link href={h.href}>{h.text}</Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
          <div>
            {(r.notes.length > 0 || r.next.length > 0) && (
              <section className={s.block}>
                <header>
                  <h2>看得出来的</h2>
                </header>
                <ul className={s.notes}>
                  {r.notes.map((n) => (
                    <li key={n}>{n}</li>
                  ))}
                </ul>
                {r.next.length > 0 && (
                  <>
                    <h3 className={s.h3}>{r.over ? '下周可以' : '接下来可以'}</h3>
                    <ul className={s.notes}>
                      {r.next.map((n) => (
                        <li key={n}>{n}</li>
                      ))}
                    </ul>
                  </>
                )}
              </section>
            )}
            {r.skipped.length > 0 && (
              <section className={s.block}>
                <header>
                  <h2>跳过的</h2>
                </header>
                <ul className={s.notes}>
                  {r.skipped.map((x) => (
                    <li key={x.date + x.title}>
                      {relativeDay(x.date, today)}的{x.title}
                      {x.reason ? `，${x.reason}` : ''}
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {r.goals.length > 0 && (
              <section className={s.block}>
                <header>
                  <h2>目标</h2>
                  <Link href="/apps/workout/coach/progress">全部</Link>
                </header>
                {r.goals.slice(0, 4).map((g) => (
                  <GoalRow key={g.id} goal={g} />
                ))}
              </section>
            )}
            <section className={s.block}>
              <header>
                <h2>最近四周</h2>
              </header>
              <ul className={s.month}>
                {r.month.map((m) => (
                  <li key={m.from}>
                    <span>{shortDay(m.from)}</span>
                    <span className={s.monthBar} aria-hidden="true">
                      <i style={{ width: `${(m.minutes / most) * 100}%` }} />
                    </span>
                    <small>{m.sports.length ? m.sports.map((x) => `${KIND_NAME[x.sport]} ${x.times}`).join('，') : '没有记录'}</small>
                  </li>
                ))}
              </ul>
              <p className={s.hint}>横条是记了时长的加起来有多久。</p>
            </section>
          </div>
        </div>
      )}
      {!empty && <Ai key={r.from} week={r.from} ai={data.ai} />}
    </Shell>
  )
}

function Ai({ week, ai }: { week: string; ai: Data['ai'] }) {
  const [text, setText] = useState(ai.text)
  const [stale, setStale] = useState(ai.stale)
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState<{ question: string; text: string } | null>(null)
  const [busy, setBusy] = useState<'week' | 'ask' | null>(null)
  const [error, setError] = useState('')
  if (!ai.ready) return <p className={s.hint}>这个网站没配 AI，上面的复盘都是从记录里算的，照样能用。</p>
  async function go(ask?: string) {
    setBusy(ask ? 'ask' : 'week')
    setError('')
    try {
      const res = await accountFetch('/api/sports/ai', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ week, question: ask }) })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(body.error || `没写出来（${res.status}）`)
      if (ask) setAnswer({ question: ask, text: body.text })
      else {
        setText(body.text)
        setStale(false)
      }
    } catch (e) {
      setError(e instanceof TypeError ? '没连上网。' : (e as Error).message)
    } finally {
      setBusy(null)
    }
  }
  return (
    <section className={s.block}>
      <header>
        <h2>AI 小结</h2>
      </header>
      {text && <p className={s.prose}>{text}</p>}
      {(!text || stale) && (
        <div className={s.actions}>
          <button type="button" className={s.small} disabled={!!busy} onClick={() => void go()}>
            {busy === 'week' ? '正在写…' : text ? '记录变了，重新写' : '让 AI 写一段'}
          </button>
        </div>
      )}
      <form
        className={s.askBox}
        onSubmit={(e) => {
          e.preventDefault()
          if (question.trim().length > 1) void go(question.trim())
        }}
      >
        <input type="text" className={s.jot} aria-label="问一句自己的运动记录" maxLength={200} value={question} placeholder="问一句，比如：我最近杆数主要丢在哪" onChange={(e) => setQuestion(e.target.value)} />
        <button type="submit" className={s.small} disabled={!!busy || question.trim().length < 2}>
          {busy === 'ask' ? '正在想…' : '问'}
        </button>
      </form>
      {answer && (
        <p className={s.prose}>
          <b>{answer.question}</b>
          {'\n'}
          {answer.text}
        </p>
      )}
      {error && (
        <p className={s.hint} role="alert">
          {error}
        </p>
      )}
      <p className={s.hint}>点了才会用一次 AI。发出去的是算好的数和你写的几句提醒，不带备注、球场和住址。</p>
    </section>
  )
}
