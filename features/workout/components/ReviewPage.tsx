'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { SPORTS, sportColor, type Sport } from '../lib/constants'
import { formatDay, localDay } from '../lib/dates'
import type { GoalProgress } from '../lib/goals'
import type { RecordHit, RecordMap } from '../lib/records'
import { monthEnd, monthReview, monthStart, shiftMonth } from '../lib/review'
import type { Entry } from '../lib/schema'
import { api, cached } from './client'
import { EntryView, SportChip } from './EntryView'
import { MonthGrid } from './MonthGrid'
import { Sheet } from './Tools'
import c from './calendar.module.css'
import { Milestones } from './Milestones'
import { MuscleMap } from './MuscleMap'
import { BurnLine } from './Body'
import { useSettings } from './SettingsContext'
import { LevelBar } from './SkiEditor'
import s from './workout.module.css'

// 月度回顾: one month on one page, all worked out in code (no AI).

function monthName(month: string): string {
  const [y, m] = month.split('-').map(Number)
  return `${y}年${m}月`
}

// Short enough for a tile: "45 分钟", "3.5 小时".
function minutesText(min: number): string {
  return min < 60 ? `${Math.round(min)} 分钟` : `${Math.round((min / 60) * 10) / 10} 小时`
}

function diff(now: number | null, before: number | null, unit: string): { text: string; cls: string } | null {
  if (now === null || before === null) return null
  const d = Math.round((now - before) * 10) / 10
  if (Math.abs(d) < 0.05) return { text: '和上月一样', cls: s.muted }
  return d > 0 ? { text: `比上月 +${d} ${unit}`, cls: s.up } : { text: `比上月 ${d} ${unit}`, cls: s.down }
}

// The month as this tab last read it, if it did.
function readMonth(m: string) {
  const hit = cached.list(monthStart(shiftMonth(m, -1)), monthEnd(m))
  return hit ? { month: m, entries: hit.entries, records: hit.records } : null
}

export function ReviewPage() {
  const { settings } = useSettings()
  const thisMonth = localDay().slice(0, 7)
  const [month, setMonth] = useState(thisMonth)
  const [data, setData] = useState<{ month: string; entries: Entry[]; records: RecordMap } | null>(() => readMonth(thisMonth))
  const [goals, setGoals] = useState<GoalProgress[]>(() => cached.goals(localDay())?.goals ?? [])
  const [loading, setLoading] = useState(() => !readMonth(thisMonth))
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    const hit = readMonth(month)
    if (hit) setData(hit)
    setLoading(!hit)
    setError(null)
    api
      .list(monthStart(shiftMonth(month, -1)), monthEnd(month))
      .then((res) => {
        if (!cancelled) setData({ month, entries: res.entries, records: res.records })
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [month])

  useEffect(() => {
    api
      .goals(localDay())
      .then((res) => setGoals(res.goals))
      .catch(() => setGoals([]))
  }, [])

  const review = useMemo(() => data?.month === month ? monthReview(data.entries, settings, month) : null, [data, month, settings])

  const records = useMemo(() => {
    if (!data) return []
    const out: { date: string; hit: RecordHit }[] = []
    for (const e of data.entries) {
      if (!e.date.startsWith(data.month + '-')) continue
      for (const hit of data.records[e.id] ?? []) out.push({ date: e.date, hit })
    }
    return out
  }, [data])

  // This month's records only, for the body diagram; shaded by the weekly
  // average, counting only the days gone by in the current month.
  const monthEntries = useMemo(() => (data ? data.entries.filter((e) => e.date.startsWith(data.month + '-')) : []), [data])
  const today = localDay()
  const daysSoFar = month === thisMonth ? Number(today.slice(8)) : Number(monthEnd(month).slice(8))
  const weeks = Math.max(1, daysSoFar / 7)

  const reached = goals.filter((g) => g.goal.achievedAt?.startsWith(month + '-') && g.goal.kind !== 'days')
  const wUnit = settings.weightUnit
  const dUnit = settings.distanceUnit

  return (
    <div className={s.reviewPage}>
      <div className={s.pageHead}>
        <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:8,flexWrap:'wrap'}}>
          <h1 className={s.h1}>月度回顾</h1>
          <Milestones/>
        </div>
      </div>
      <div className={s.monthNav}>
        <button type="button" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="上个月">
          ‹
        </button>
        <span>{monthName(month)}</span>
        <button type="button" onClick={() => setMonth(shiftMonth(month, 1))} disabled={month >= thisMonth} aria-label="下个月">
          ›
        </button>
      </div>

      {error && <p className={s.err}>没读出来：{error}</p>}
      {!review && loading && <div className={s.skeleton} />}

      {review && (
        <div className={s.reviewBody}>
          {review.entries === 0 ? (
            <div className={s.empty}>
              <p>{monthName(month)}还没有记录。</p>
              <Link href="/apps/workout" className={s.linkBtn}>
                去记录一条
              </Link>
            </div>
          ) : (
            <>
              <div className={s.tiles}>
                <div className={s.tile}>
                  <small>练了</small>
                  <b>
                    {review.days}
                    <span> 天</span>
                  </b>
                  <small className={s.tileSub}>上月 {review.prevDays} 天</small>
                </div>
                <div className={s.tile}>
                  <small>时长</small>
                  <b>{review.minutes > 0 ? minutesText(review.minutes) : '–'}</b>
                  <small className={s.tileSub}>{review.entries} 条记录</small>
                </div>
                <div className={s.tile}>
                  <small>打了</small>
                  <b>
                    {review.balls > 0 ? review.balls : '–'}
                    {review.balls > 0 && <span> 球</span>}
                  </b>
                  <small className={s.tileSub}>高尔夫练习</small>
                </div>
              </div>
              <div className={s.sportDays}>
                {SPORTS.filter(sp=>review.sportDays[sp.id]>0).map(sp=>
                  <span key={sp.id}><i style={{ background:sp.color }}/>{sp.name} {review.sportDays[sp.id]} 天</span>
                )}
              </div>

              <BurnLine entries={monthEntries} day={month === thisMonth ? today : monthEnd(month)} label="这个月" />

              <ReviewCalendar key={month} month={month} today={today} dayMap={review.dayMap} entries={monthEntries} />

              <section className={s.reviewSection}>
                <MuscleMap entries={monthEntries} settings={settings} weeks={weeks} title="这个月练到的肌肉" period="这个月" />
              </section>

              {(records.length > 0 || reached.length > 0) && (
                <section className={s.reviewSection}>
                  <h3 className={s.listTitle}>这个月的纪录和目标</h3>
                  <div className={s.records}>
                    {reached.map((g) => (
                      <div key={g.goal.id} className={s.record}>
                        <span className={s.recordBadge}>目标达成</span>
                        <span>
                          {g.title} <span className={s.muted}>{formatDay(g.goal.achievedAt!, false)}</span>
                        </span>
                      </div>
                    ))}
                    {records.map(({ date, hit }, i) => (
                      <div key={i} className={s.record}>
                        <span className={s.recordBadge}>新纪录</span>
                        <span>
                          {hit.label} <b>{hit.value}</b> <span className={s.muted}>{formatDay(date, false)}，之前 {hit.previous}</span>
                        </span>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {review.gym.length > 0 && (
                <section className={s.reviewSection}>
                  <h3 className={s.listTitle}>健身</h3>
                  <div className={s.recent}>
                    {review.gym.map((g) => {
                      const d = diff(g.top?.weight ?? null, g.prevTop, wUnit)
                      return (
                        <div key={g.exercise} className={s.reviewRow}>
                          <span>
                            <b>{g.exercise}</b> <span className={s.muted}>{g.sessions} 次</span>
                          </span>
                          <span>
                            {g.top ? `最重 ${g.top.weight} ${wUnit}${g.top.reps !== null ? ` × ${g.top.reps}` : ''}` : '自重'}
                            {d && <small className={d.cls}> {d.text}</small>}
                          </span>
                        </div>
                      )
                    })}
                  </div>
                </section>
              )}

              {(review.golf.length > 0 || review.rounds.length > 0) && (
                <section className={s.reviewSection}>
                  <h3 className={s.listTitle}>高尔夫</h3>
                  <div className={s.recent}>
                    {review.golf.map((c) => {
                      const d = diff(c.avg, c.prevAvg, dUnit)
                      return (
                        <div key={c.club} className={s.reviewRow}>
                          <span>
                            <b>{c.club}</b> <span className={s.muted}>{c.shots} 球</span>
                          </span>
                          <span>
                            平均 carry {c.avg ?? '–'} {dUnit}
                            {d && <small className={d.cls}> {d.text}</small>}
                          </span>
                        </div>
                      )
                    })}
                    {review.rounds.map((r, i) => (
                      <div key={i} className={s.reviewRow}>
                        <span>
                          <b>下场</b> <span className={s.muted}>{formatDay(r.date, false)}</span>
                        </span>
                        <span>
                          {r.score ?? '?'} 杆{r.holes ? ` · ${r.holes} 洞` : ''}
                          {r.course ? ` · ${r.course}` : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {review.ski && (
                <section className={s.reviewSection}>
                  <h3 className={s.listTitle}>滑雪</h3>
                  <div className={s.recent}>
                    <div className={s.reviewRow}>
                      <span>
                        <b>{review.ski.days}</b> 天{review.ski.runs !== null && <> · <b>{review.ski.runs}</b> 趟</>}
                      </span>
                      <span>{[review.ski.minutes && minutesText(review.ski.minutes), review.ski.vertical !== null && `落差 ${review.ski.vertical.toLocaleString('en-US')} 英尺`].filter(Boolean).join(' · ')}</span>
                    </div>
                  </div>
                  <LevelBar ski={review.ski} />
                </section>
              )}

              {review.climb && (
                <section className={s.reviewSection}>
                  <h3 className={s.listTitle}>抱石</h3>
                  <div className={s.recent}>
                    <div className={s.reviewRow}>
                      <span>
                        完成 <b>{review.climb.sends}</b> / {review.climb.problems} 条
                      </span>
                      <span>
                        最高 {review.climb.best?.label ?? '–'}
                        {review.climb.prevBest && <small className={s.muted}> 上月 {review.climb.prevBest.label}</small>}
                      </span>
                    </div>
                    {review.climb.levels.map((l) => (
                      <div key={l.label} className={s.reviewRow}>
                        <span className={s.muted}>{l.label}</span>
                        <span>
                          {l.sent}/{l.total} 完成
                        </span>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}

function ReviewCalendar({ month, today, dayMap, entries }: {
  month: string
  today: string
  dayMap: Record<string, Sport[]>
  entries: Entry[]
}) {
  const { settings } = useSettings()
  const [selected, setSelected] = useState<string | null>(null)
  const daily = entries.filter(entry => entry.date === selected)

  return (
    <section className={c.card} aria-label="月度练习日历">
      <p className={c.hint}>点日期查看当天记录</p>
      <MonthGrid month={monthStart(month)} today={today} sportsOn={day => dayMap[day] ?? []}
        opensDialog onSelect={setSelected} />
      {selected && (
        <Sheet title={formatDay(selected)} close={() => setSelected(null)}>
          {daily.length === 0 && <p className={s.muted}>当天没有训练记录。</p>}
          {daily.map(entry => (
            <article key={entry.id} className={s.card}>
              <SportChip sport={entry.sport} />
              <EntryView entry={entry} settings={settings} />
              {entry.note && <p className={s.noteText}>{entry.note}</p>}
            </article>
          ))}
        </Sheet>
      )}
    </section>
  )
}
