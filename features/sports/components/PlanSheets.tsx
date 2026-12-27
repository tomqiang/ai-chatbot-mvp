'use client'

import Link from 'next/link'
import { useState } from 'react'
import { Sheet } from '@/features/workout/components/Tools'
import { ask } from '@/shared/ui/ask'
import { overlapsWith } from '../lib/clash'
import type { LivePlan } from '../lib/activity'
import { addDays, duration, relativeDay, toMinutes, toTime } from '../lib/dates'
import { KIND_NAME, PLAN_KINDS, REASON_NAME, type FeedbackReason, type PlanKind } from '../lib/names'
import type { Option } from '../lib/recommendations'
import type { PlanPatch } from '../lib/schema'
import { Dot } from './Shell'
import s from './coach.module.css'

const LENGTHS = [15, 30, 45, 60, 90, 120, 180, 240, 300]
const REASONS = Object.entries(REASON_NAME) as [FeedbackReason, string][]

function When({ start, minutes, set }: { start: string; minutes: number | null; set: (v: { start?: string; minutes?: number | null }) => void }) {
  const list = minutes && !LENGTHS.includes(minutes) ? [...LENGTHS, minutes].sort((a, b) => a - b) : LENGTHS
  return (
    <>
      <section>
        <h3>几点开始</h3>
        <div className={s.timeRow}>
          <input type="time" aria-label="几点开始" value={start} onChange={(e) => set({ start: e.target.value })} />
          {start && (
            <button type="button" className={s.link} onClick={() => set({ start: '' })}>
              不定时间
            </button>
          )}
        </div>
      </section>
      <section>
        <h3>多久</h3>
        <div className={s.chips}>
          {list.map((n) => (
            <button key={n} type="button" aria-pressed={minutes === n} onClick={() => set({ minutes: minutes === n ? null : n })}>
              {duration(n)}
            </button>
          ))}
        </div>
      </section>
    </>
  )
}
const endOf = (start: string, minutes: number | null) => (start && minutes ? toMinutes(start) + minutes : null)

/** 一项计划：改时间、写重点、锁住、跳过、去掉。 */
export function PlanSheet({ plan, today, others, busy, close, start, save, unlink }: { plan: LivePlan; today: string; others: LivePlan[]; busy: boolean; close: () => void; start: (() => void) | null; save: (patch: PlanPatch, done: string) => Promise<void>; unlink: () => Promise<void> }) {
  const [v, setV] = useState({ date: plan.date, start: plan.start ?? '', minutes: plan.minutes, title: plan.title, focus: plan.focus, note: plan.note })
  const [skipping, setSkipping] = useState(false)
  const set = (patch: Partial<typeof v>) => setV((x) => ({ ...x, ...patch }))
  const open = plan.status === 'planned' || plan.status === 'in_progress'
  const changed = v.date !== plan.date || v.start !== (plan.start ?? '') || v.minutes !== plan.minutes || v.title !== plan.title || v.focus !== plan.focus || v.note !== plan.note
  const end = endOf(v.start, v.minutes)
  const hits = open ? overlapsWith({ date: v.date, start: v.start || null, minutes: v.minutes }, others) : []

  if (!open)
    return (
      <Sheet plain title={plan.title} close={close}>
        <div className={s.sheet}>
          <p className={s.sum}>
            {relativeDay(plan.date, today)}
            {plan.status === 'completed' ? '做完了' : '跳过了'}
            {plan.reason && plan.status === 'skipped' ? `，因为${plan.reason}` : ''}。
          </p>
          {plan.matched && (
            <section>
              <Link href={plan.matched.href} className={s.row}>
                <Dot kind={plan.matched.sport} size={36} />
                <span className={s.rowTwo}>
                  <b>{plan.matched.title}</b>
                  <small>{plan.matched.detail || '看原来的记录'}</small>
                </span>
              </Link>
              <button type="button" className={s.link} disabled={busy} onClick={() => void unlink()}>
                不是这条
              </button>
            </section>
          )}
          <div className={s.sheetActions}>
            {!plan.matched && (
              <button type="button" className={s.ghost} disabled={busy} onClick={() => void save({ status: 'planned', reason: '' }, '改回来了。')}>
                还没做，改回计划
              </button>
            )}
          </div>
        </div>
      </Sheet>
    )
  if (skipping) return <SkipSheet title={plan.title} busy={busy} close={close} back={() => setSkipping(false)} skip={(reason) => void save({ status: 'skipped', reason }, reason ? '跳过了，记住了原因。' : '跳过了。')} />
  return (
    <Sheet plain title={plan.title} close={close} unsaved={changed}>
      <form
        className={s.sheet}
        onSubmit={(e) => {
          e.preventDefault()
          void save({ date: v.date, start: v.start || null, minutes: v.minutes, title: v.title.trim() || plan.title, focus: v.focus.trim(), note: v.note.trim() }, '改好了。')
        }}
      >
        {start && plan.date === today && (
          <div className={s.sheetActions}>
            <button type="button" className={s.primary} disabled={busy} onClick={start}>
              现在开始
            </button>
          </div>
        )}
        {plan.locked ? (
          <p className={s.sum}>
            {relativeDay(plan.date, today)}
            {plan.start ? ` ${plan.start}` : ''}
            {plan.minutes ? `，${duration(plan.minutes)}` : ''}。锁住了，先解锁才能改时间。
          </p>
        ) : (
          <>
            <section>
              <h3>哪天</h3>
              <div className={s.chips}>
                {[0, 1, 2, 3, 4, 5, 6].map((n) => {
                  const d = addDays(today, n)
                  return (
                    <button key={d} type="button" aria-pressed={v.date === d} onClick={() => set({ date: d })}>
                      {relativeDay(d, today).replace(/^\d+月\d+日/, '')}
                    </button>
                  )
                })}
                <label className={s.dateInput}>
                  别的日子
                  <input type="date" min={today} value={v.date} onChange={(e) => e.target.value && set({ date: e.target.value })} />
                </label>
              </div>
            </section>
            <When start={v.start} minutes={v.minutes} set={(x) => set(x)} />
          </>
        )}
        <section className={s.fields}>
          {plan.kind === 'custom' && (
            <label>
              做什么
              <input type="text" maxLength={80} value={v.title} onChange={(e) => set({ title: e.target.value })} />
            </label>
          )}
          <label>
            这次的重点
            <input type="text" maxLength={200} value={v.focus} placeholder="可以不填" onChange={(e) => set({ focus: e.target.value })} />
          </label>
          <label>
            备注
            <input type="text" maxLength={500} value={v.note} placeholder="可以不填" onChange={(e) => set({ note: e.target.value })} />
          </label>
        </section>
        {end !== null && <p className={s.hint}>{end >= 24 * 60 ? '会过半夜，改早一点或者短一点。' : `${v.start} 到 ${toTime(end)}。`}</p>}
        {hits.length > 0 && <p className={s.planClash}>和「{hits[0].title}」时间撞上了，存也可以。</p>}
        <div className={s.sheetActions}>
          <button type="submit" className={s.primary} disabled={busy || !changed || (end !== null && end >= 24 * 60)}>
            存好
          </button>
          <button type="button" className={s.ghost} disabled={busy} onClick={() => void save({ locked: !plan.locked }, plan.locked ? '解锁了。' : '锁住了，不会被挪动。')}>
            {plan.locked ? '解锁' : '锁住'}
          </button>
        </div>
        <div className={s.sheetActions}>
          <button type="button" className={s.link} disabled={busy} onClick={() => void save({ status: 'completed' }, '标成完成了。')}>
            标成完成
          </button>
          <button type="button" className={s.link} disabled={busy} onClick={() => setSkipping(true)}>
            跳过
          </button>
          <button type="button" className={s.link} disabled={busy} onClick={async () => (await ask(`不要「${plan.title}」这项计划了？`, { yes: '去掉', danger: true })) && (await save({ status: 'cancelled' }, '去掉了。'))}>
            去掉
          </button>
        </div>
      </form>
    </Sheet>
  )
}

/** 跳过，顺便说一句为什么。原因会进每周复盘。 */
export function SkipSheet({ title, busy, close, back = close, skip }: { title: string; busy: boolean; close: () => void; back?: () => void; skip: (reason: string) => void }) {
  return (
    <Sheet plain title={`跳过「${title}」`} close={close}>
      <div className={s.sheet}>
        <h3>是因为（可以不说）</h3>
        <div className={s.chips}>
          {REASONS.map(([id, name]) => (
            <button key={id} type="button" disabled={busy} onClick={() => skip(name)}>
              {name}
            </button>
          ))}
        </div>
        <div className={s.sheetActions}>
          <button type="button" className={s.primary} disabled={busy} onClick={() => skip('')}>
            直接跳过
          </button>
          <button type="button" className={s.ghost} onClick={back}>
            再想想
          </button>
        </div>
      </div>
    </Sheet>
  )
}

/** 加一项：先给几条现成的，下面自己写。 */
export function AddSheet({ date, today, options, busy, close, pick, add }: { date: string; today: string; options: Option[]; busy: boolean; close: () => void; pick: (o: Option) => Promise<void>; add: (v: { kind: PlanKind; title: string; start: string | null; minutes: number | null; focus: string; note: string }) => Promise<void> }) {
  const [own, setOwn] = useState(options.length === 0)
  const [v, setV] = useState({ kind: 'custom' as PlanKind, title: '', start: '', minutes: 60 as number | null })
  const end = endOf(v.start, v.minutes)
  const title = v.title.trim() || (v.kind === 'custom' ? '' : KIND_NAME[v.kind])
  return (
    <Sheet plain title={`${relativeDay(date, today)}加一项`} close={close} unsaved={!!v.title}>
      <div className={s.sheet}>
        {!own && (
          <>
            <Options options={options} busy={busy} pick={pick} />
            <button type="button" className={s.link} onClick={() => setOwn(true)}>
              自己写一项
            </button>
          </>
        )}
        {own && (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (title) void add({ kind: v.kind, title, start: v.start || null, minutes: v.minutes, focus: '', note: '' })
            }}
          >
            <section>
              <h3>哪一种</h3>
              <div className={s.chips}>
                {PLAN_KINDS.map((k) => (
                  <button key={k} type="button" aria-pressed={v.kind === k} onClick={() => setV({ ...v, kind: k })}>
                    {KIND_NAME[k]}
                  </button>
                ))}
              </div>
            </section>
            <section className={s.fields}>
              <label>
                做什么
                <input type="text" maxLength={80} value={v.title} placeholder={v.kind === 'custom' ? '比如：游泳' : KIND_NAME[v.kind]} onChange={(e) => setV({ ...v, title: e.target.value })} />
              </label>
            </section>
            <When start={v.start} minutes={v.minutes} set={(x) => setV({ ...v, ...x })} />
            {end !== null && end >= 24 * 60 && <p className={s.hint}>会过半夜，改早一点或者短一点。</p>}
            <div className={s.sheetActions}>
              <button type="submit" className={s.primary} disabled={busy || !title || (end !== null && end >= 24 * 60)}>
                排上
              </button>
            </div>
          </form>
        )}
      </div>
    </Sheet>
  )
}

function Options({ options, busy, pick }: { options: Option[]; busy: boolean; pick: (o: Option) => Promise<void> }) {
  return (
    <ul className={s.pickList}>
      {options.map((o) => (
        <li key={o.id}>
          <button type="button" className={s.row} disabled={busy} onClick={() => void pick(o)}>
            <Dot kind={o.kind} size={36} />
            <span className={s.rowTwo}>
              <b>{o.title}</b>
              <small>{[o.sub, !o.sub && o.minutes ? `大约 ${duration(o.minutes)}` : '', o.reasons[0]].filter(Boolean).join('。').replace(/。+/g, '。')}</small>
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}

export function OptionSheet({ title, current, options, busy, close, pick, dismiss }: { title: string; current: Option | null; options: Option[]; busy: boolean; close: () => void; pick: (o: Option) => Promise<void>; dismiss: (o: Option, reason: FeedbackReason) => Promise<void> }) {
  return (
    <Sheet plain title={title} close={close}>
      <div className={s.sheet}>
        <Options options={options} busy={busy} pick={pick} />
        {current && (
          <section>
            <h3>这天不想「{current.title}」，是因为</h3>
            <div className={s.chips}>
              {REASONS.map(([id, name]) => (
                <button key={id} type="button" disabled={busy} onClick={() => void dismiss(current, id)}>
                  {name}
                </button>
              ))}
            </div>
          </section>
        )}
        {current?.reasons.length ? <p className={s.hint}>原来的理由：{current.reasons.join('')}</p> : null}
      </div>
    </Sheet>
  )
}
