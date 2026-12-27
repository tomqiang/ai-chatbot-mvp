'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useMemo, useRef, useState } from 'react'
import { FOCUS } from '@/public/golf/focus.mjs'
import { Loading, Trouble } from '@/shared/ui/States'
import { duration, relativeDay, shortDay } from '../lib/dates'
import type { FocusId } from '../lib/golfAnalysis'
import type { GolfDesk } from '../lib/golfDesk'
import { LOOK } from '../lib/look'
import { FOCUS_IDS, LENGTHS, makePractice, resultLine } from '../lib/practice'
import { useCoach } from './CoachContext'
import { TimeSheet } from './Sheets'
import { Dot, Shell } from './Shell'
import { useDesk } from './useDesk'
import s from './coach.module.css'

const LOOKS = LOOK.golf_practice

/** 安排一次高尔夫练习：选练什么、多久，马上看到每一步，然后开始或者排到别的日子。 */
export function PracticeView({ round, focus, minutes }: { round: string | null; focus: string | null; minutes: number | null }) {
  const { desk, error, reload } = useDesk(round)
  if (!desk) return <Shell look={LOOKS}>{error ? <Trouble onRetry={() => void reload()}>没读出来：{error}</Trouble> : <Loading>正在看你最近的球…</Loading>}</Shell>
  return <Plan desk={desk} asked={{ focus, minutes }} />
}

function Plan({ desk, asked }: { desk: GolfDesk; asked: { focus: string | null; minutes: number | null } }) {
  const router = useRouter()
  const { send, busy } = useCoach()
  const known = (x: string | null): x is FocusId => !!x && x in FOCUS
  // 自己填过想改进的排第一，再看记分卡，都没有就练推杆
  const first: FocusId = known(asked.focus) ? asked.focus : (desk.from ? desk.chances[0]?.id : (desk.improve[0] ?? desk.chances[0]?.id)) ?? (desk.facts.side ? 'driver' : 'putting')
  const [focus, setFocus] = useState<FocusId>(first)
  const start = asked.minutes ?? desk.minutes ?? 45
  const [minutes, setMinutes] = useState(Math.min(240, Math.max(10, start)))
  const [custom, setCustom] = useState(!LENGTHS.includes(start as 45))
  const [indoor, setIndoor] = useState(false)
  const [without, setWithout] = useState<string[]>([])
  const [later, setLater] = useState(false)
  const id = useRef(crypto.randomUUID())
  const practice = useMemo(() => {
    const p = makePractice(focus, minutes, { ...desk.facts, indoor }, desk.from?.id ?? null)
    return { ...p, blocks: p.blocks.filter((b) => !without.includes(b.id)) }
  }, [focus, minutes, indoor, desk, without])
  const suggested = [...new Set([...desk.chances.map((c) => c.id), ...desk.improve, ...(desk.facts.side ? (['driver'] as FocusId[]) : [])])]
  const order = [...suggested, ...FOCUS_IDS.filter((f) => !suggested.includes(f))]
  const total = practice.blocks.reduce((n, b) => n + b.minutes, 0)

  async function add(status: 'in_progress' | 'planned', day = desk.today, at: string | null = null) {
    const ok = await send(
      { action: 'plan', coach: false, plan: { id: id.current, date: day, start: at, minutes: total, kind: 'golf_practice', title: `练${FOCUS[focus]}`, focus: FOCUS[focus], note: '', course: null, holes: null, area: null, skills: [], locked: false, status, practice } },
      status === 'planned' ? `排到${relativeDay(day, desk.today)}了。` : ''
    )
    if (ok) router.push(status === 'planned' ? '/apps/workout/coach' : `/apps/workout/coach/practice/${id.current}`)
  }

  return (
    <Shell look={LOOKS}>
      <h1 className={s.h1}>安排高尔夫练习</h1>
      {desk.from && (
        <p className={s.sum}>
          按 {shortDay(desk.from.date)} <Link href={`/apps/golf#r/${desk.from.id}`}>{desk.from.name}</Link> 那场来排。
        </p>
      )}
      <div className={s.cols}>
        <div>
          <section className={s.q}>
            <h3>练什么</h3>
            <div className={s.chips}>
              {order.map((f, i) => (
                <button key={f} type="button" aria-pressed={focus === f} onClick={() => (setFocus(f), setWithout([]))}>
                  {FOCUS[f]}
                  {i < desk.chances.length && desk.chances[i]?.id === f ? '（建议）' : ''}
                </button>
              ))}
            </div>
            {practice.why && <p className={s.hint}>{practice.why}</p>}
          </section>
          <section className={s.q}>
            <h3>多久</h3>
            <div className={s.chips}>
              {LENGTHS.map((n) => (
                <button key={n} type="button" aria-pressed={!custom && minutes === n} onClick={() => (setMinutes(n), setCustom(false), setWithout([]))}>
                  {duration(n)}
                </button>
              ))}
              <button type="button" aria-pressed={custom} onClick={() => setCustom(true)}>
                自己定
              </button>
            </div>
            {custom && (
              <span className={s.num}>
                <input type="number" inputMode="numeric" min={10} max={240} step={5} aria-label="练多少分钟" defaultValue={minutes} onChange={(e) => Number(e.target.value) >= 10 && setMinutes(Math.min(240, Math.round(Number(e.target.value))))} />
                分钟
              </span>
            )}
          </section>
          <label className={s.check}>
            <input type="checkbox" checked={indoor} onChange={(e) => (setIndoor(e.target.checked), setWithout([]))} />
            今天只有室内或练习场，没有真果岭
          </label>
        </div>
        <section className={s.q} aria-label="练习内容">
          <h3>
            {duration(total)}，{practice.blocks.length} 步
          </h3>
          <ol className={s.steps}>
            {practice.blocks.map((b) => (
              <li key={b.id}>
                <div>
                  <b>{b.title}</b>
                  <small>
                    {b.minutes} 分钟{b.balls ? `，约 ${b.balls} 球` : ''}
                  </small>
                </div>
                <p>{b.target}。</p>
                {b.measure && <p className={s.dim}>怎么量：{b.measure}。</p>}
                {b.finish && b.measure && <p className={s.dim}>做到算完成：{b.finish}。</p>}
                {b.measure && <p className={s.dim}>{b.baseline ? `之前：${b.baseline.replace(/。$/, '')}。` : '之前没有数，这次记下来当起点。'}</p>}
                {practice.blocks.length > 1 && (
                  <button type="button" className={s.link} onClick={() => setWithout([...without, b.id])}>
                    不练这步
                  </button>
                )}
              </li>
            ))}
          </ol>
          {without.length > 0 && (
            <button type="button" className={s.link} onClick={() => setWithout([])}>
              把去掉的 {without.length} 步加回来
            </button>
          )}
          <div className={s.actions}>
            <button type="button" className={s.primary} disabled={busy} onClick={() => void add('in_progress')}>
              现在开始
            </button>
            <button type="button" className={s.ghost} disabled={busy} onClick={() => setLater(true)}>
              排到别的时间
            </button>
          </div>
        </section>
      </div>
      <History desk={desk} />
      {later && <TimeSheet title={`练${FOCUS[focus]}`} today={desk.today} date={desk.today} start={null} minutes={total} until={null} busy={busy} close={() => setLater(false)} save={(t) => void add('planned', t.date, t.start)} />}
    </Shell>
  )
}

function History({ desk }: { desk: GolfDesk }) {
  const list = desk.plans.filter((p) => p.practice)
  if (!list.length) return null
  return (
    <section className={s.block}>
      <header>
        <h2>练过的和排好的</h2>
      </header>
      <ul className={s.rows}>
        {list.slice(0, 12).map((p) => (
          <li key={p.id}>
            <Link href={`/apps/workout/coach/practice/${p.id}`} className={s.row}>
              <Dot kind="golf_practice" hollow={p.status !== 'completed'} />
              <span className={s.rowTwo}>
                <b>{p.title}</b>
                <small>{[relativeDay(p.date, desk.today), p.status === 'completed' ? resultLine(p.practice!) || '练完了' : p.status === 'skipped' ? '跳过了' : p.status === 'in_progress' ? '练到一半' : '还没练'].join('，')}</small>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
