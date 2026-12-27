'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react'
import { Loading, Trouble } from '@/shared/ui/States'
import type { LivePlan } from '../lib/activity'
import { addDays, duration, relativeDay, shortDay, weekdayName } from '../lib/dates'
import type { GoalView } from '../lib/goals'
import { LOOK } from '../lib/look'
import type { PlanDay, WeekPlan } from '../lib/planner'
import type { Option } from '../lib/recommendations'
import type { Change } from '../lib/schema'
import { sportsApi, useCoach } from './CoachContext'
import { AddSheet, OptionSheet, PlanSheet } from './PlanSheets'
import { Dot, Shell } from './Shell'
import { whereToStart } from './TodayView'
import s from './coach.module.css'

type Week = WeekPlan & { goals: GoalView[]; missing: string[] }
const STATUS = { suggested: '建议', planned: '', in_progress: '正在进行', completed: '做完了', skipped: '跳过了', cancelled: '去掉了' }

const toPlan = (o: Option, date: string, id: string) => ({ id, date, start: o.start, minutes: o.minutes, kind: o.kind, title: o.title, focus: o.focus, note: '', course: o.course, holes: o.holes, area: o.area, skills: [], practice: null, locked: false, status: 'planned' as const })

/** 接下来七天怎么排。定好的不会自己变；空着的日子给建议，点了才算。 */
export function PlanView() {
  const { send, busy } = useCoach()
  const router = useRouter()
  const [week, setWeek] = useState<Week | null>(null)
  const [error, setError] = useState('')
  const [from, setFrom] = useState<string | null>(null)
  const [plan, setPlan] = useState<LivePlan | null>(null)
  const [adding, setAdding] = useState<string | null>(null)
  const [swap, setSwap] = useState<PlanDay | null>(null)
  const [drag, setDrag] = useState<LivePlan | null>(null)
  const [over, setOver] = useState<string | null>(null)
  const ids = useRef(new Map<string, string>()) // 没存上再点一次时用同一个编号
  const seq = useRef(0)
  const load = useCallback(async (start: string | null) => {
    const mine = ++seq.current
    setError('')
    try {
      const next = await sportsApi<Week>(`/api/sports/week${start ? `?from=${start}` : ''}`)
      if (mine === seq.current) setWeek(next)
    } catch (e) {
      if (mine === seq.current) setError((e as Error).message)
    }
  }, [])
  useEffect(() => void load(from), [load, from])
  if (!week) return <Shell>{error ? <Trouble onRetry={() => void load(from)}>没读出来：{error}</Trouble> : <Loading>正在看这几天的天气和安排…</Loading>}</Shell>

  const { today } = week
  const idFor = (key: string) => {
    if (!ids.current.has(key)) ids.current.set(key, crypto.randomUUID())
    return ids.current.get(key)!
  }
  async function act(change: Change, done: string) {
    const ok = await send(change, done)
    // 没成也读一次：可能是别处刚改过
    await load(from)
    if (ok) ids.current.clear()
    return ok
  }
  const accept = (d: PlanDay, o: Option) => act({ action: 'plan', coach: true, plan: toPlan(o, d.date, idFor(`${d.date}/${o.id}`)) }, `排到${relativeDay(d.date, today)}了。`)
  const suggested = week.days.filter((d) => d.suggestion)
  const move = (p: LivePlan, date: string) => p.date !== date && act({ action: 'patch', id: p.id, rev: p.rev, patch: { date } }, `挪到${relativeDay(date, today)}了。`)

  async function start(p: LivePlan) {
    if (p.status !== 'in_progress' && !(await send({ action: 'patch', id: p.id, rev: p.rev, patch: { status: 'in_progress' } }))) return
    const to = whereToStart(p, today)
    if (to) router.push(to.href)
    else await load(from)
  }

  return (
    <Shell look={LOOK.custom}>
      <div className={s.planTop}>
        <h1 className={s.h1}>{week.from === today ? '接下来 7 天' : `${shortDay(week.from)}起 7 天`}</h1>
        <div>
          <button type="button" className={s.small} disabled={busy} onClick={() => setFrom(addDays(week.from, -7))}>
            往前
          </button>
          {week.from !== today && (
            <button type="button" className={s.small} disabled={busy} onClick={() => setFrom(null)}>
              今天
            </button>
          )}
          <button type="button" className={s.small} disabled={busy} onClick={() => setFrom(addDays(week.from, 7))}>
            往后
          </button>
        </div>
      </div>
      {week.goals.length > 0 && week.from === today && (
        <p className={s.sum}>
          {week.goals.map((g) => `${g.title}：${g.now.value ?? 0}/${g.target}`).join('，')}
        </p>
      )}
      {week.missing.length > 0 && <p className={s.hint}>{week.missing.join('、')}这次没读出来，建议没算进去。</p>}
      {error && <p className={s.hint} role="alert">没更新成：{error}</p>}

      {week.adjustments.map((a) => (
        <section key={a.plan.id} className={s.adjust} aria-label="天气变了">
          <p>
            <b>
              {relativeDay(a.plan.date, today)}的「{a.plan.title}」要不要改
            </b>
            {a.why}。{a.option ? `可以换成「${a.option.title}」。` : '那天没有别的合适，也可以换一天。'}
          </p>
          <div className={s.actions}>
            {a.option && (
              <button type="button" className={s.small} disabled={busy} onClick={() => void act({ action: 'adjust', id: a.plan.id, rev: a.plan.rev, why: a.why, plan: toPlan(a.option!, a.plan.date, idFor(`adjust/${a.plan.id}`)) }, '换好了。')}>
                接受调整
              </button>
            )}
            <button type="button" className={s.small} disabled={busy} onClick={() => void act({ action: 'patch', id: a.plan.id, rev: a.plan.rev, patch: { kept: a.why } }, '好，还按原来的。')}>
              保留原计划
            </button>
            {!a.option && (
              <button type="button" className={s.small} disabled={busy} onClick={() => setPlan(a.plan)}>
                换一天
              </button>
            )}
          </div>
        </section>
      ))}

      {suggested.length > 1 && (
        <section className={s.askRow}>
          <p>
            空着的日子排了 {suggested.length} 条建议。{week.basis}
          </p>
          <button type="button" className={s.small} disabled={busy} onClick={() => void act({ action: 'plans', plans: suggested.map((d) => toPlan(d.suggestion!, d.date, idFor(`${d.date}/${d.suggestion!.id}`))) }, '都排上了，随时能改。')}>
            全部采用
          </button>
        </section>
      )}

      <ol className={s.planDays}>
        {week.days.map((d) => {
          const past = d.date < today
          const drop = drag && !past && drag.date !== d.date
          return (
            <li
              key={d.date}
              className={[s.planDay, d.date === today ? s.planToday : '', over === d.date && drop ? s.planOver : ''].join(' ')}
              onDragOver={(e: DragEvent) => {
                if (!drop) return
                e.preventDefault()
                setOver(d.date)
              }}
              onDragLeave={() => setOver((x) => (x === d.date ? null : x))}
              onDrop={(e) => {
                e.preventDefault()
                if (drop) void move(drag, d.date)
                setDrag(null)
                setOver(null)
              }}
            >
              <header>
                <h2>
                  {d.date === today ? '今天' : weekdayName(d.date)}
                  <small>{shortDay(d.date)}</small>
                </h2>
                {!past && (
                  <button type="button" className={s.plus} aria-label={`${relativeDay(d.date, today)}加一项`} disabled={busy} onClick={() => setAdding(d.date)}>
                    <span aria-hidden="true">+</span>
                  </button>
                )}
              </header>
              {d.plans.map((p) => {
                const canMove = !p.locked && !past && (p.status === 'planned' || p.status === 'in_progress')
                return (
                  <button
                    key={p.id}
                    type="button"
                    className={[s.planItem, p.status === 'completed' ? s.planDone : '', p.status === 'skipped' ? s.planSkipped : ''].join(' ')}
                    draggable={canMove}
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = 'move'
                      e.dataTransfer.setData('text/plain', p.title)
                      setDrag(p)
                    }}
                    onDragEnd={() => (setDrag(null), setOver(null))}
                    onClick={() => setPlan(p)}
                  >
                    <Dot kind={p.kind} hollow={p.status !== 'completed'} size={32} />
                    <span className={s.rowTwo}>
                      <b>
                        {p.title}
                        {p.locked && <i className={s.lock}>锁住</i>}
                      </b>
                      <small>{[p.start, p.minutes ? duration(p.minutes) : '', STATUS[p.status], p.focus && p.status !== 'completed' ? p.focus : '', p.status === 'skipped' ? p.reason : ''].filter(Boolean).join('，')}</small>
                    </span>
                  </button>
                )
              })}
              {d.done.map((a) => (
                <Link key={a.key} href={a.href} className={`${s.planItem} ${s.planDone}`}>
                  <Dot kind={a.sport} size={32} />
                  <span className={s.rowTwo}>
                    <b>{a.title}</b>
                    <small>{[a.minutes ? duration(a.minutes) : '', a.detail].filter(Boolean).join('，')}</small>
                  </span>
                </Link>
              ))}
              {d.suggestion && (
                <div className={s.planHint}>
                  <Dot kind={d.suggestion.kind} hollow size={32} />
                  <span className={s.rowTwo}>
                    <b>{d.suggestion.title}</b>
                    <small>{['建议', d.suggestion.start, d.suggestion.minutes ? duration(d.suggestion.minutes) : ''].filter(Boolean).join('，')}</small>
                  </span>
                  <div>
                    <button type="button" className={s.small} disabled={busy} onClick={() => void accept(d, d.suggestion!)}>
                      采用
                    </button>
                    <button type="button" className={s.link} disabled={busy} onClick={() => setSwap(d)}>
                      换一个
                    </button>
                  </div>
                </div>
              )}
              {d.weather.map((w) => (
                <p key={w} className={s.planNote}>
                  {w}
                </p>
              ))}
              {d.clash.map((c) => (
                <p key={c.a + c.b} className={s.planClash}>
                  「{c.a}」和「{c.b}」时间撞上了。
                </p>
              ))}
              {!d.plans.length && !d.done.length && !d.suggestion && (
                <p className={s.planNote}>
                  {past ? '没有记录' : d.off ? '你说这天不练' : '休息'}
                  {!past && d.others.length > 0 && !d.off && (
                    <button type="button" className={s.link} disabled={busy} onClick={() => setSwap(d)}>
                      还是想动一动
                    </button>
                  )}
                </p>
              )}
            </li>
          )
        })}
      </ol>
      <p className={s.hint}>
        排好的不会自己变。电脑上能直接把一项拖到别的日子。<Link href="/apps/workout/coach/setup">改训练日和看重什么</Link>
      </p>

      {plan && (
        <PlanSheet
          plan={plan}
          today={today}
          others={week.days.flatMap((d) => d.plans).filter((p) => p.id !== plan.id)}
          busy={busy}
          close={() => setPlan(null)}
          start={whereToStart(plan, today) ? () => void start(plan) : null}
          save={async (patch, done) => {
            if (await act({ action: 'patch', id: plan.id, rev: plan.rev, patch }, done)) setPlan(null)
          }}
          unlink={async () => {
            if (await act({ action: 'match', id: plan.id, activity: null }, '好，不算这条。')) setPlan(null)
          }}
        />
      )}
      {adding && (
        <AddSheet
          date={adding}
          today={today}
          options={week.days.find((d) => d.date === adding)?.others ?? []}
          busy={busy}
          close={() => setAdding(null)}
          pick={async (o) => {
            if (await act({ action: 'plan', coach: true, plan: toPlan(o, adding, idFor(`${adding}/${o.id}`)) }, `排到${relativeDay(adding, today)}了。`)) setAdding(null)
          }}
          add={async (v) => {
            if (await act({ action: 'plan', coach: false, plan: { ...v, id: idFor(`new/${adding}`), date: adding, course: null, holes: null, area: null, skills: [], practice: null, locked: false, status: 'planned' } }, `排到${relativeDay(adding, today)}了。`)) setAdding(null)
          }}
        />
      )}
      {swap && (
        <OptionSheet
          title={`${relativeDay(swap.date, today)}换一个`}
          current={swap.suggestion}
          options={swap.others}
          busy={busy}
          close={() => setSwap(null)}
          pick={async (o) => {
            if (await accept(swap, o)) setSwap(null)
          }}
          dismiss={async (o, reason) => {
            if (await act({ action: 'feedback', feedback: { date: swap.date, kind: o.kind, action: 'dismiss', reason, note: '' } }, '好，这天不再提它。')) setSwap(null)
          }}
        />
      )}
    </Shell>
  )
}
