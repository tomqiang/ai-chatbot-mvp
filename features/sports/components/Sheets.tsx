'use client'

import { useState } from 'react'
import { Sheet } from '@/features/workout/components/Tools'
import { addDays, duration, relativeDay, toMinutes, toTime } from '../lib/dates'
import type { Option, RuledOut } from '../lib/recommendations'
import { REASON_NAME, type FeedbackReason, type PlanKind } from '../lib/names'
import type { Checkin } from '../lib/schema'
import { Dot } from './Shell'
import s from './coach.module.css'

const REASONS = Object.entries(REASON_NAME) as [FeedbackReason, string][]

/** 换一个：先说为什么不去（可以不说），再从别的里面挑，最后是今天做不了的和原因。 */
export function SwapSheet({ current, options, out, busy, close, pick, dismiss, undo }: { current: Option | null; options: Option[]; out: RuledOut[]; busy: boolean; close: () => void; pick: (o: Option) => void; dismiss: (o: Option, reason: FeedbackReason) => void; undo: (kind: PlanKind) => void }) {
  const others = options.filter((o) => o !== current)
  // 同一种运动两条（18 洞和 9 洞）原因一样时只说一次
  const no = out.filter((x, i) => !out.slice(0, i).some((y) => y.kind === x.kind && y.why === x.why))
  return (
    <Sheet plain title="换一个" close={close}>
      <div className={s.sheet}>
        <ul className={s.pickList}>
          {others.map((o) => (
            <li key={o.id}>
              <button type="button" className={s.row} disabled={busy} onClick={() => pick(o)}>
                <Dot kind={o.kind} size={36} />
                <span className={s.rowTwo}>
                  <b>{o.title}</b>
                  <small>{[o.sub, !o.sub && o.minutes ? `大约 ${duration(o.minutes)}` : '', o.reasons[0]].filter(Boolean).join('。').replace(/。+/g, '。')}</small>
                </span>
              </button>
            </li>
          ))}
        </ul>
        {current && current.kind !== 'rest' && (
          <section>
            <h3>今天不想「{current.title}」，是因为</h3>
            <div className={s.chips}>
              {REASONS.map(([id, name]) => (
                <button key={id} type="button" disabled={busy} onClick={() => dismiss(current, id)}>
                  {name}
                </button>
              ))}
            </div>
            <p className={s.hint}>点了以后今天不再提它。选「最近不想练这个」，两周内会往后排。</p>
          </section>
        )}
        {no.length > 0 && (
          <section>
            <h3>今天做不了的</h3>
            <ul className={s.outList}>
              {no.map((x) => (
                <li key={x.id}>
                  <span>
                    <b>{x.title}</b> {x.why}。
                  </span>
                  {x.said && (
                    <button type="button" className={s.link} disabled={busy} onClick={() => undo(x.kind)}>
                      又想去了
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </Sheet>
  )
}

const LENGTHS = [15, 30, 45, 60, 90, 120, 180, 240, 300]

export interface TimeValue {
  date: string
  start: string | null
  minutes: number | null
}

/** 改时间：哪天、几点、多久。 */
export function TimeSheet({ title, today, date, start, minutes, until, busy, close, save, remove }: { title: string; today: string; date: string; start: string | null; minutes: number | null; until: string | null; busy: boolean; close: () => void; save: (t: TimeValue) => void; remove?: () => void }) {
  const [day, setDay] = useState(date)
  const [at, setAt] = useState(start ?? '')
  const [len, setLen] = useState<number | null>(minutes)
  const changed = day !== date || at !== (start ?? '') || len !== minutes
  const lengths = len && !LENGTHS.includes(len) ? [...LENGTHS, len].sort((a, b) => a - b) : LENGTHS
  const end = at && len ? toMinutes(at) + len : null
  const late = until && day === date && end !== null && end > toMinutes(until)
  return (
    <Sheet plain title={title} close={close} unsaved={changed}>
      <form
        className={s.sheet}
        onSubmit={(e) => {
          e.preventDefault()
          save({ date: day, start: at || null, minutes: len })
        }}
      >
        <section>
          <h3>哪天</h3>
          <div className={s.chips}>
            {[0, 1, 2, 3].map((n) => {
              const d = addDays(today, n)
              return (
                <button key={d} type="button" aria-pressed={day === d} onClick={() => setDay(d)}>
                  {relativeDay(d, today).replace(/^\d+月\d+日/, '')}
                </button>
              )
            })}
            <label className={s.dateInput}>
              别的日子
              <input type="date" min={today} value={day} onChange={(e) => e.target.value && setDay(e.target.value)} />
            </label>
          </div>
        </section>
        <section>
          <h3>几点开始</h3>
          <div className={s.timeRow}>
            <input type="time" aria-label="几点开始" value={at} onChange={(e) => setAt(e.target.value)} />
            {at && (
              <button type="button" className={s.link} onClick={() => setAt('')}>
                不定时间
              </button>
            )}
          </div>
        </section>
        <section>
          <h3>多久</h3>
          <div className={s.chips}>
            {lengths.map((n) => (
              <button key={n} type="button" aria-pressed={len === n} onClick={() => setLen(len === n ? null : n)}>
                {duration(n)}
              </button>
            ))}
          </div>
        </section>
        {end !== null && <p className={s.hint}>{end >= 24 * 60 ? '会过半夜，改早一点或者短一点。' : `${at} 到 ${toTime(end)}。${late ? `那边 ${until} 就结束了。` : ''}`}</p>}
        <div className={s.sheetActions}>
          <button type="submit" className={s.primary} disabled={busy || (end !== null && end >= 24 * 60)}>
            {remove ? '改好了' : '加入计划'}
          </button>
          {remove && (
            <button type="button" className={s.ghost} disabled={busy} onClick={remove}>
              去掉这项
            </button>
          )}
        </div>
      </form>
    </Sheet>
  )
}

const FIVE: { key: 'overall' | 'legs' | 'arms' | 'sleep'; name: string; low: string; high: string }[] = [
  { key: 'overall', name: '整体感觉', low: '很差', high: '很好' },
  { key: 'legs', name: '腿累不累', low: '不累', high: '很累' },
  { key: 'arms', name: '手臂和肩背', low: '不累', high: '很累' },
  { key: 'sleep', name: '昨晚睡得', low: '很差', high: '很好' },
]
const FREE = [15, 30, 45, 60, 90, 120, 180, 240, 360, 480]

export function CheckinSheet({ value, busy, close, save }: { value: Checkin | null; busy: boolean; close: () => void; save: (c: Partial<Checkin>) => void }) {
  const [c, setC] = useState<Pick<Checkin, 'overall' | 'legs' | 'arms' | 'sleep' | 'minutes' | 'pain'>>({
    overall: value?.overall ?? null,
    legs: value?.legs ?? null,
    arms: value?.arms ?? null,
    sleep: value?.sleep ?? null,
    minutes: value?.minutes ?? null,
    pain: value?.pain ?? false,
  })
  return (
    <Sheet plain title="今天感觉怎么样" close={close}>
      <div className={s.sheet}>
        {FIVE.map((f) => (
          <section key={f.key} className={s.five}>
            <h3>{f.name}</h3>
            <div className={s.scale}>
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} type="button" aria-pressed={c[f.key] === n} aria-label={`${f.name} ${n}`} onClick={() => setC({ ...c, [f.key]: c[f.key] === n ? null : n })}>
                  {n}
                </button>
              ))}
            </div>
            <small>
              <span>1 {f.low}</span>
              <span>5 {f.high}</span>
            </small>
          </section>
        ))}
        <section>
          <h3>今天有多少时间</h3>
          <div className={s.chips}>
            {FREE.map((n) => (
              <button key={n} type="button" aria-pressed={c.minutes === n} onClick={() => setC({ ...c, minutes: c.minutes === n ? null : n })}>
                {duration(n)}
              </button>
            ))}
          </div>
        </section>
        <section>
          <label className={s.check}>
            <input type="checkbox" checked={c.pain} onChange={(e) => setC({ ...c, pain: e.target.checked })} />
            有地方疼
          </label>
          {c.pain && <p className={s.hint}>今天就不安排训练了。一直疼或者更疼的话，去看医生。</p>}
        </section>
        <p className={s.hint}>都可以不填。只用来排今天的建议，不算恢复分数。</p>
        <div className={s.sheetActions}>
          <button type="button" className={s.primary} disabled={busy} onClick={() => save(c)}>
            记下
          </button>
        </div>
      </div>
    </Sheet>
  )
}
