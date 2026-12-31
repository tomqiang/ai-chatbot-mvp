'use client'

import { ask } from '@/shared/ui/ask'
import { useEffect, useState } from 'react'
import { CLUBS, GRADES } from '../lib/constants'
import { formatDay, localDay } from '../lib/dates'
import type { GoalProgress } from '../lib/goals'
import type { GoalInput } from '../lib/schema'
import { api, cached } from './client'
import { useSettings } from './SettingsContext'
import s from './workout.module.css'

type Kind = GoalInput['kind']

const KINDS: { id: Kind; label: string }[] = [
  { id: 'gym', label: '健身重量' },
  { id: 'carry', label: '球杆距离' },
  { id: 'climb', label: '抱石难度' },
  { id: 'days', label: '每周天数' },
]

// Goals at the top of the progress page: where each one stands, and a small
// form to add one.
export function GoalsCard() {
  const { settings } = useSettings()
  const today = localDay()
  const [goals, setGoals] = useState<GoalProgress[] | null>(() => cached.goals(today)?.goals ?? null)
  const [fresh, setFresh] = useState<string[]>(() => cached.goals(today)?.hits ?? [])
  const [error, setError] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState(false)
  const [kind, setKind] = useState<Kind>('gym')
  const [exercise, setExercise] = useState('')
  const [weight, setWeight] = useState('')
  const [reps, setReps] = useState('5')
  const [club, setClub] = useState<(typeof CLUBS)[number]>('7号铁')
  const [distance, setDistance] = useState('')
  const [grade, setGrade] = useState<(typeof GRADES)[number]>('V5')
  const [days, setDays] = useState('3')

  useEffect(() => {
    api
      .goals(today)
      .then((res) => {
        setGoals(res.goals)
        setFresh(res.hits)
      })
      .catch((e) => setError(e instanceof Error ? e.message : String(e)))
  }, [today])

  const build = (): GoalInput | string => {
    if (kind === 'gym') {
      const w = Number(weight)
      const r = Number(reps)
      if (!exercise.trim()) return '选一个动作。'
      if (!(w > 0)) return '填目标重量。'
      if (!(Number.isInteger(r) && r >= 1)) return '填做几个。'
      return { kind: 'gym', exercise: exercise.trim(), weight: w, reps: r, unit: settings.weightUnit }
    }
    if (kind === 'carry') {
      const d = Number(distance)
      if (!(d > 0)) return '填目标距离。'
      return { kind: 'carry', club, distance: d, unit: settings.distanceUnit }
    }
    if (kind === 'climb') return { kind: 'climb', grade }
    return { kind: 'days', days: Number(days) }
  }

  const add = async () => {
    const goal = build()
    if (typeof goal === 'string') {
      setError(goal)
      return
    }
    setBusy(true)
    setError(null)
    try {
      const res = await api.addGoal(goal, today)
      setGoals(res.goals)
      setAdding(false)
      setWeight('')
      setDistance('')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const remove = async (id: string) => {
    if (!(await ask('删掉这个目标？', { yes: '删掉', danger: true }))) return
    try {
      const res = await api.removeGoal(id, today)
      setGoals(res.goals)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  return (
    <div className={`${s.card} ${s.goalsCard}`}>
      <div className={s.cardHead}>
        <p className={s.cardTitle} style={{ margin: 0 }}>
          目标
        </p>
        {!adding && (
          <button type="button" className={s.edit} onClick={() => setAdding(true)}>
            加一个
          </button>
        )}
      </div>

      {goals === null && !error && <p className={s.hint}>正在读目标…</p>}
      {goals?.length === 0 && !adding && <p className={s.hint}>还没有目标。可以定一个，比如卧推 185 lb 做 5 个、7号铁平均 carry 150、抱石完成 V5、每周练 3 天。</p>}

      <div className={s.goalList}>
        {goals?.map((p) => (
          <div key={p.goal.id} className={`${s.goal} ${p.done ? s.goalDone : ''}`}>
            <div className={s.goalTop}>
              <span className={s.goalTitle}>
                {p.title}
                {fresh.includes(p.goal.id) && <span className={s.recordBadge}>刚达成</span>}
              </span>
              <button type="button" className={s.pillX} aria-label="删掉这个目标" onClick={() => remove(p.goal.id)}>
                ×
              </button>
            </div>
            <div className={s.goalTrack}>
              <div className={s.goalFill} style={{ width: `${Math.round(p.pct * 100)}%` }} />
            </div>
            <small className={s.muted}>
              {p.done && p.goal.achievedAt
                ? p.goal.kind === 'days'
                  ? `本周已达到 · ${p.detail}`
                  : `${formatDay(p.goal.achievedAt, false)}达成 · ${p.detail}`
                : p.detail}
            </small>
          </div>
        ))}
      </div>

      {adding && (
        <div className={s.goalForm}>
          <div className={s.toggle}>
            {KINDS.map((k) => (
              <button key={k.id} type="button" className={kind === k.id ? s.toggleOn : ''} onClick={() => setKind(k.id)}>
                {k.label}
              </button>
            ))}
          </div>
          <div className={s.row}>
            {kind === 'gym' && (
              <>
                <select className={s.select} value={exercise} onChange={(e) => setExercise(e.target.value)} aria-label="动作">
                  <option value="">选动作</option>
                  {settings.exercises.map((ex) => (
                    <option key={ex.name} value={ex.name}>
                      {ex.name}
                    </option>
                  ))}
                </select>
                <label className={s.field}>
                  <input className={`${s.num} ${s.numWide}`} inputMode="decimal" placeholder="重量" value={weight} onChange={(e) => setWeight(e.target.value)} />
                  {settings.weightUnit} ×
                </label>
                <label className={s.field}>
                  <input className={s.num} inputMode="numeric" value={reps} onChange={(e) => setReps(e.target.value)} />个
                </label>
              </>
            )}
            {kind === 'carry' && (
              <>
                <select className={s.select} value={club} onChange={(e) => setClub(e.target.value as (typeof CLUBS)[number])} aria-label="球杆">
                  {CLUBS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <label className={s.field}>
                  平均 carry
                  <input className={`${s.num} ${s.numWide}`} inputMode="decimal" placeholder="距离" value={distance} onChange={(e) => setDistance(e.target.value)} />
                  {settings.distanceUnit}
                </label>
              </>
            )}
            {kind === 'climb' && (
              <label className={s.field}>
                完成
                <select className={s.select} value={grade} onChange={(e) => setGrade(e.target.value as (typeof GRADES)[number])}>
                  {GRADES.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {kind === 'days' && (
              <label className={s.field}>
                每周练
                <select className={s.select} value={days} onChange={(e) => setDays(e.target.value)}>
                  {[1, 2, 3, 4, 5, 6, 7].map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
                天
              </label>
            )}
          </div>
          <p className={s.hint}>
            {kind === 'carry' && '按最近 30 天这支杆的平均 carry 算，至少 5 球才算达成。'}
            {kind === 'climb' && '完成一条这个难度或更难的就算；按颜色记的，按它那段 V 级的中间值算。'}
            {kind === 'days' && '健身、高尔夫、抱石、滑雪哪天练了都算，每周一重新计。'}
            {kind === 'gym' && '这个重量或更重做到这么多个就算。'}
          </p>
          <div className={s.actions}>
            <button type="button" className={s.primary} onClick={add} disabled={busy}>
              {busy ? '保存中…' : '保存目标'}
            </button>
            <button type="button" className={s.ghost} onClick={() => setAdding(false)}>
              取消
            </button>
          </div>
        </div>
      )}

      {error && <p className={s.err}>{error}</p>}
    </div>
  )
}

// Shown after a save that reached a goal.
export function GoalHits({ titles, onClose }: { titles: string[]; onClose?: () => void }) {
  if (titles.length === 0) return null
  return (
    <div className={s.goalHits}>
      {titles.map((t) => (
        <div key={t} className={s.record}>
          <span className={s.recordBadge}>目标达成</span>
          <span>{t}</span>
        </div>
      ))}
      {onClose && (
        <button type="button" className={s.linkBtn} onClick={onClose}>
          知道了
        </button>
      )}
    </div>
  )
}
