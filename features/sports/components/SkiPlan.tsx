'use client'

import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { PlanSlot } from '@/features/ski/components/SkiApp'
import styles from '@/features/ski/components/Ski.module.css'
import { LINKS, mapsLink } from '@/features/ski/lib/pass'
import type { LivePlan } from '../lib/activity'
import type { Change } from '../lib/schema'
import { sportsApi } from './CoachContext'

export interface SkiSide {
  today: string
  plans: LivePlan[]
  goal: { days: number | null; text: string }
  minutes: number | null
  area: string | null
  body: string[]
}

export function useSkiSide() {
  const [side, setSide] = useState<SkiSide | null>(null)
  const [error, setError] = useState('')
  const load = useCallback(async () => {
    try {
      setSide(await sportsApi<SkiSide>('/api/sports/ski'))
      setError('')
    } catch (e) {
      setError((e as Error).message)
    }
  }, [])
  useEffect(() => void load(), [load])
  return { side, error, load }
}

type Day = Parameters<PlanSlot>[0]
const HOURS = [120, 180, 240, 300, 360]

/** 本次滑雪计划：什么时候、哪个区、练什么。存进运动教练，滑完记了日记就自动算完成。 */
export function SkiPlan({ day, side, error, load }: { day: Day; side: SkiSide | null; error: string; load: () => Promise<void> }) {
  const mine = side?.plans.find((p) => p.date === day.date)
  const [open, setOpen] = useState(false)
  if (error)
    return (
      <section className={styles.card}>
        <h2 className={styles.h2}>本次滑雪计划</h2>
        <p className={styles.small}>计划没读出来：{error}</p>
        <button type="button" className={styles.ghost} onClick={() => void load()}>
          再试一次
        </button>
      </section>
    )
  if (!side) return null
  if (!mine && !open)
    return (
      <section className={`${styles.card} ${styles.rowHead}`}>
        <h2 className={styles.h2}>这天想去？</h2>
        <button type="button" className={styles.primary} onClick={() => setOpen(true)}>
          做个滑雪计划
        </button>
      </section>
    )
  return <Edit key={mine ? `${mine.id}/${mine.rev}` : 'new'} day={day} side={side} mine={mine} load={load} close={() => setOpen(false)} />
}

function Edit({ day, side, mine, load, close }: { day: Day; side: SkiSide; mine?: LivePlan; load: () => Promise<void>; close: () => void }) {
  const { plan } = day
  const usable = plan.areas.filter((a) => a.passOk)
  const [edit, setEdit] = useState(!mine)
  const [area, setArea] = useState<string | null>(mine?.area ?? usable.find((a) => a.area.id === side.area)?.area.id ?? null)
  const at = usable.find((a) => a.area.id === area)
  const [start, setStart] = useState(mine?.start ?? at?.passFrom ?? plan.from)
  const [minutes, setMinutes] = useState(mine?.minutes ?? side.minutes ?? Math.min(180, plan.hours * 60))
  const [skills, setSkills] = useState<string[]>(mine?.skills ?? [])
  const [note, setNote] = useState(mine?.note ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const id = useRef(mine?.id ?? crypto.randomUUID())
  const names = skills.flatMap((s) => day.skills.find((x) => x.id === s)?.name ?? [])
  const focus = names.length ? `练${names[0]}${names[1] ? `，其次${names.slice(1).join('、')}` : ''}` : (mine?.focus ?? '')

  async function send(change: Change) {
    setBusy(true)
    setError('')
    try {
      await sportsApi('/api/sports', change)
      await load()
      setEdit(false)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const save = () =>
    send(
      mine
        ? { action: 'patch', id: mine.id, rev: mine.rev, patch: { start, minutes, skills, note, focus, area: area as LivePlan['area'] } }
        : { action: 'plan', coach: false, plan: { id: id.current, date: day.date, start, minutes, kind: 'ski', title: '去滑雪', focus, note, course: null, holes: null, area: area as LivePlan['area'], skills, locked: false, status: 'planned', practice: null } }
    )
  const until = at?.until ?? plan.until
  const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3))
  const late = mins(start) + minutes > mins(until)

  return (
    <section className={styles.card}>
      <h2 className={styles.h2}>本次滑雪计划{mine && <span className={styles.synced}>已经排好</span>}</h2>
      {!edit && mine ? (
        <>
          <p className={styles.big}>
            {mine.start ?? plan.from}
            <span>
              {[usable.find((a) => a.area.id === mine.area)?.area.name, mine.minutes ? `滑 ${mine.minutes / 60} 小时` : ''].filter(Boolean).join('，') || '区域到了再定'}
            </span>
          </p>
          {mine.focus && <p className={styles.words}>主要目标：{mine.focus}</p>}
          {mine.note && <p className={styles.words}>{mine.note}</p>}
        </>
      ) : (
        <div className={styles.logForm}>
          <div>
            <p className={styles.formLabel}>去哪个区</p>
            <div className={styles.choiceRow}>
              {usable.map((a) => (
                <button
                  key={a.area.id}
                  type="button"
                  className={area === a.area.id ? styles.choiceOn : styles.choice}
                  aria-pressed={area === a.area.id}
                  onClick={() => {
                    setArea(area === a.area.id ? null : a.area.id)
                    if (start < a.passFrom) setStart(a.passFrom)
                  }}
                >
                  {a.area.short} 到 {a.until}
                </button>
              ))}
            </div>
          </div>
          <label className={styles.line}>
            <span className={styles.formLabel}>几点开始滑</span>
            <input className={styles.input} type="time" value={start} min={plan.from} max={plan.until} onChange={(e) => e.target.value && setStart(e.target.value)} />
          </label>
          <div>
            <p className={styles.formLabel}>滑多久</p>
            <div className={styles.choiceRow}>
              {HOURS.map((m) => (
                <button key={m} type="button" className={minutes === m ? styles.choiceOn : styles.choice} aria-pressed={minutes === m} onClick={() => setMinutes(m)}>
                  {m / 60} 小时
                </button>
              ))}
            </div>
            {late && <p className={styles.small}>{until} 就关了，滑不满这么久。</p>}
          </div>
          <div>
            <p className={styles.formLabel}>想练什么（第一个是主要的）</p>
            <div className={styles.choiceRow}>
              {day.skills.map((x) => (
                <button key={x.id} type="button" className={skills.includes(x.id) ? styles.choiceOn : styles.choice} aria-pressed={skills.includes(x.id)} onClick={() => setSkills(skills.includes(x.id) ? skills.filter((y) => y !== x.id) : [...skills, x.id].slice(-4))}>
                  {x.name}
                </button>
              ))}
            </div>
          </div>
          <label className={styles.line}>
            <span className={styles.formLabel}>备注</span>
            <input className={styles.input} value={note} maxLength={300} placeholder="可以不填" onChange={(e) => setNote(e.target.value)} />
          </label>
        </div>
      )}
      {day.weather.map((w) => (
        <p key={w} className={styles.small}>
          {w}
        </p>
      ))}
      <p className={styles.small}>开车平时约 1 小时，提前看实时时间。{side.body.length && day.date === side.today ? side.body.join('') : ''}</p>
      <p className={styles.links}>
        <a href={LINKS.report} target="_blank" rel="noreferrer">
          雪场公告 ↗
        </a>
        <a href={LINKS.wsdot} target="_blank" rel="noreferrer">
          WSDOT 路况 ↗
        </a>
        <a href={mapsLink(day.origin)} target="_blank" rel="noreferrer">
          开车时间 ↗
        </a>
        <a href="#gear">装备清单</a>
      </p>
      {error && <p className={styles.error}>{error}</p>}
      <div className={styles.logBox}>
        {edit ? (
          <>
            <button type="button" className={styles.primary} disabled={busy} onClick={() => void save()}>
              {busy ? '正在存…' : '存好计划'}
            </button>
            <button type="button" className={styles.ghost} disabled={busy} onClick={() => (mine ? setEdit(false) : close())}>
              取消
            </button>
          </>
        ) : (
          <>
            <button type="button" className={styles.ghost} disabled={busy} onClick={() => setEdit(true)}>
              改一下
            </button>
            <button type="button" className={styles.ghost} disabled={busy} onClick={() => void send({ action: 'patch', id: mine!.id, rev: mine!.rev, patch: { status: 'cancelled' } })}>
              不去了
            </button>
            <Link className={styles.ghostLink} href="/apps/workout/coach">
              看运动教练
            </Link>
          </>
        )}
      </div>
    </section>
  )
}
