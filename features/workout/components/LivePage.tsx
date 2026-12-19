'use client'

import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'
import { addDays, localDay } from '../lib/dates'
import type { NextKind, NextPlan } from '../lib/next'
import type { RecordHit } from '../lib/records'
import type { EntryBody, Settings, WeightUnit } from '../lib/schema'
import { QuickStart, RoutineLibrary, draftKey, repeatKey, type Plan } from './Routines'
import { saveWorkout } from './Offline'
import { convertWeight, round } from '../lib/units'
import { api } from './client'
import { GoalHits } from './GoalsCard'
import { useSettings } from './SettingsContext'
import s from './workout.module.css'

// 训练中模式: log each set as you finish it, with a rest timer after every set.
// The session lives in this browser (localStorage) until it is saved, so a
// reload or a locked phone loses nothing.

interface LiveSet {
  weight: number | null
  reps: number | null
  at: number // when it was finished, ms
}

interface LiveExercise {
  chooseWeight?: boolean
  name: string
  targets?: Plan['moves'][number]['targets']
  sets: LiveSet[]
}

export interface LiveSession {
  startedAt: number
  date: string // the day it started, YYYY-MM-DD
  unit: WeightUnit
  exercises: LiveExercise[]
  current: number
  restSec: number
  restUntil: number | null
}

const REST_CHOICES = [60, 90, 120, 180]

export function readLiveSession(owner: string): LiveSession | null {
  try {
    const raw = window.localStorage.getItem(draftKey(owner))
    if (!raw) return null
    const v = JSON.parse(raw) as LiveSession
    return v && Array.isArray(v.exercises) ? v : null
  } catch {
    return null
  }
}

function writeLiveSession(owner: string, v: LiveSession | null) {
  try {
    if (v) window.localStorage.setItem(draftKey(owner), JSON.stringify(v))
    else window.localStorage.removeItem(draftKey(owner))
  } catch {
    // private mode or full storage: the session still works until reload
  }
}

function sameName(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase()
}

// The saved name for what was typed, by name or alias; null when it is new.
function canonical(settings: Settings, name: string): string | null {
  const ex = settings.exercises.find((e) => sameName(e.name, name) || e.aliases.some((a) => sameName(a, name)))
  return ex ? ex.name : null
}

function clock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

function timeOf(ms: number): string {
  return new Date(ms).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })
}

function numOrNull(text: string): number | null {
  const v = Number(text.trim())
  return text.trim() === '' || !Number.isFinite(v) || v < 0 ? null : v
}

function setText(x: { weight: number | null; reps: number | null }, unit: string): string {
  return `${x.weight === null || x.weight === 0 ? '自重' : `${x.weight} ${unit}`} × ${x.reps ?? '?'}`
}

// Three short beeps; the context is made on a tap so phones allow sound.
function beep(ctx: AudioContext | null) {
  if (!ctx) return
  try {
    void ctx.resume()
    for (let i = 0; i < 3; i++) {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      const t = ctx.currentTime + i * 0.28
      osc.frequency.value = 880
      gain.gain.setValueAtTime(0.0001, t)
      gain.gain.exponentialRampToValueAtTime(0.3, t + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18)
      osc.connect(gain).connect(ctx.destination)
      osc.start(t)
      osc.stop(t + 0.2)
    }
  } catch {
    // no sound, the screen still shows it
  }
}

interface Saved {
  count: number
  records: RecordHit[]
  goals: string[]
}

type StartPlan = Omit<Plan, 'moves'> & { moves: (Plan['moves'][number] & { chooseWeight?: boolean })[] }

function buildLive(settings: Settings, plan?: StartPlan): LiveSession {
  const unit = settings.weightUnit
  return {
    startedAt: Date.now(),
    date: localDay(),
    unit,
    current: 0,
    restSec: plan?.rest ?? 90,
    restUntil: null,
    exercises: (plan?.moves ?? []).map((m) => ({
      name: m.name,
      chooseWeight: m.chooseWeight,
      sets: [],
      targets: m.targets.map((t) => ({
        reps: t.reps,
        weight: t.weight == null ? null : round(convertWeight(t.weight, plan!.unit, unit)),
      })),
    })),
  }
}

export function LivePage() {
  const [template, setTemplate] = useState(false)
  const [queued, setQueued] = useState(false)
  const dirty = useRef(false)
  const { settings, owner, reload, loaded: settingsLoaded } = useSettings()
  const [live, setLive] = useState<LiveSession | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const [picker, setPicker] = useState(false)
  const [adding, setAdding] = useState('')
  const [weight, setWeight] = useState('')
  const [reps, setReps] = useState('')
  const [plans, setPlans] = useState<Record<string, NextPlan | 'loading' | 'error'>>({})
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState<Saved | null>(null)
  // gym exercises from the last six weeks, newest first, to add with one tap
  const [recent, setRecent] = useState<string[]>([])
  const audio = useRef<AudioContext | null>(null)
  const alerted = useRef<number | null>(null)

  useEffect(() => {
    if (!settingsLoaded) return
    if (!owner) {
      setLoaded(true)
      return
    }
    let draft = readLiveSession(owner)
    try {
      if (owner && !draft && localStorage.getItem('workout-live-v1') && confirm('发现旧版的本机训练，确认属于当前账号并继续？')) {
        const old = JSON.parse(localStorage.getItem('workout-live-v1')!)
        if (Array.isArray(old.exercises)) {
          localStorage.setItem(draftKey(owner), JSON.stringify(old))
          localStorage.removeItem('workout-live-v1')
          draft = old
        }
      }
      const raw = sessionStorage.getItem(repeatKey(owner))
      if (!draft && raw) {
        draft = buildLive(settings, JSON.parse(raw))
        localStorage.setItem(draftKey(owner), JSON.stringify(draft))
      }
      sessionStorage.removeItem(repeatKey(owner))
    } catch {
      setError('本机存储不可用，请在离开前保存。')
    }
    setLive(draft)
    setLoaded(true)
  }, [settingsLoaded, owner]) // eslint-disable-line react-hooks/exhaustive-deps

  const update = useCallback(
    (fn: (v: LiveSession) => LiveSession | null) => {
      setLive((old) => {
        if (!old) return old
        const next = fn(old)
        writeLiveSession(owner, next)
        return next
      })
    },
    [owner]
  )

  // tick while a rest is running or the session is open (for the elapsed time)
  useEffect(() => {
    if (!live) return
    const id = window.setInterval(() => setNow(Date.now()), live.restUntil ? 250 : 15000)
    const wake = () => setNow(Date.now())
    document.addEventListener('visibilitychange', wake)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', wake)
    }
  }, [live])

  // rest over: vibrate and beep once
  useEffect(() => {
    if (!live?.restUntil || now < live.restUntil || alerted.current === live.restUntil) return
    alerted.current = live.restUntil
    try {
      navigator.vibrate?.([250, 120, 250])
    } catch {
      // not every phone can vibrate from a page
    }
    beep(audio.current)
  }, [now, live?.restUntil])

  // keep the screen on while training, where the browser allows it
  useEffect(() => {
    if (!live) return
    let lock: { release: () => Promise<void> } | null = null
    const nav = navigator as Navigator & { wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> } }
    const ask = () => {
      if (document.visibilityState !== 'visible' || !nav.wakeLock) return
      nav.wakeLock
        .request('screen')
        .then((l) => {
          lock = l
        })
        .catch(() => {})
    }
    ask()
    document.addEventListener('visibilitychange', ask)
    return () => {
      document.removeEventListener('visibilitychange', ask)
      lock?.release().catch(() => {})
    }
  }, [live !== null]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!live) return
    let cancelled = false
    const today = localDay()
    api
      .list(addDays(today, -41), today)
      .then((res) => {
        if (cancelled) return
        const names: string[] = []
        const sorted = [...res.entries].sort((a, b) =>
          a.date === b.date ? b.createdAt.localeCompare(a.createdAt) : b.date.localeCompare(a.date)
        )
        for (const e of sorted) {
          if (e.sport !== 'gym') continue
          const name = canonical(settings, e.gym.exercise) ?? e.gym.exercise
          if (!names.some((n) => sameName(n, name))) names.push(name)
        }
        setRecent(names.slice(0, 10))
      })
      .catch(() => {
        // the chips just don't show; typing still works
      })
    return () => {
      cancelled = true
    }
  }, [live !== null]) // eslint-disable-line react-hooks/exhaustive-deps

  const current = live ? (live.exercises[live.current] ?? null) : null
  const planKey = live && current ? JSON.stringify([live.date, live.unit, current.name.toLowerCase()]) : null
  const plan = planKey ? plans[planKey] : undefined

  // load "last time" and the suggestion for the exercise on screen
  useEffect(() => {
    if (!current || !live || !planKey) return
    const key = planKey
    if (plans[key]) return
    setPlans((p) => ({ ...p, [key]: 'loading' }))
    api
      .next(current.name, live.date, live.unit)
      .then((res) => setPlans((p) => ({ ...p, [key]: res })))
      .catch(() => setPlans((p) => ({ ...p, [key]: 'error' })))
  }, [planKey]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    dirty.current = false
  }, [current?.name, current?.sets.length])
  // fill the inputs: the last set done now, else the suggestion, else last time's top set
  useEffect(() => {
    if (!current) return
    if (dirty.current) return
    const previous = current.sets[current.sets.length - 1]
    const lastSet = current.chooseWeight && previous ? previous : current.targets?.[current.sets.length] ?? previous
    if (lastSet) {
      setWeight(lastSet.weight === null ? '' : String(lastSet.weight))
      setReps(lastSet.reps === null ? '' : String(lastSet.reps))
      return
    }
    if (plan && typeof plan === 'object') {
      const sug = plan.suggestion
      const top = plan.last?.sets.reduce<{ weight: number | null; reps: number | null } | null>(
        (best, x) => (best === null || (x.weight ?? 0) > (best.weight ?? 0) ? x : best),
        null
      )
      const w = sug ? sug.weight : (top?.weight ?? null)
      const r = sug ? sug.reps : (top?.reps ?? null)
      setWeight(w === null ? '' : String(w))
      setReps(r === null ? '' : String(r))
    } else {
      setWeight('')
      setReps('')
    }
  }, [current?.name, current?.sets.length, typeof plan === 'object' ? plan : null]) // eslint-disable-line react-hooks/exhaustive-deps

  const start = (plan?: Plan) => {
    if (plan && (plan.moves.length > 20 || plan.moves.some(m => m.targets.length > 50))) {
      setError('这次训练太长，单次最多 20 个动作，每个动作 50 组。请分次训练。')
      return
    }
    const v = buildLive(settings, plan)
    setPicker(false)
    setQueued(false)
    writeLiveSession(owner, v)
    setLive(v)
    setSaved(null)
    setError(null)
  }

  const addExercise = (picked?: string) => {
    const typed = (picked ?? adding).trim()
    if (!typed) return
    if (typed.length > 60 || (live && live.exercises.length >= 20)) {
      setError('每次最多 20 个动作，名称最多 60 字。')
      return
    }
    const name = canonical(settings, typed) ?? typed
    update((v) => {
      const at = v.exercises.findIndex((e) => sameName(e.name, name))
      if (at >= 0) return { ...v, current: at }
      return { ...v, exercises: [...v.exercises, { name, sets: [] }], current: v.exercises.length }
    })
    setAdding('')
    setPicker(false)
  }

  const finishSet = () => {
    if (!live || !current) return
    if (current.sets.length >= 50) {
      setError('一个动作最多 50 组。')
      return
    }
    const w = numOrNull(weight)
    if (current.chooseWeight && !weight.trim()) {
      setError('请输入练习重量，自重动作填 0。')
      return
    }
    if (weight.trim() && w === null) {
      setError(current.chooseWeight ? '请输入有效重量，自重动作填 0。' : '请输入有效重量，或留空表示自重。')
      return
    }
    const r = numOrNull(reps)
    if (r === null || r === 0 || !Number.isInteger(r)) {
      setError('次数请填正整数。')
      return
    }
    setError(null)
    if (!audio.current) {
      try {
        const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        audio.current = Ctx ? new Ctx() : null
      } catch {
        audio.current = null
      }
    }
    void audio.current?.resume()
    const t = Date.now()
    update((v) => ({
      ...v,
      exercises: v.exercises.map((e, i) => (i === v.current ? { ...e, sets: [...e.sets, { weight: w, reps: r, at: t }] } : e)),
      restUntil: t + v.restSec * 1000,
    }))
    setNow(t)
  }

  const removeSet = (ex: number, idx: number) => {
    update((v) => ({
      ...v,
      exercises: v.exercises.map((e, i) => (i === ex ? { ...e, sets: e.sets.filter((_, j) => j !== idx) } : e)),
    }))
  }

  const removeExercise = (ex: number) => {
    const count = live?.exercises[ex]?.sets.length ?? 0
    if (count && !window.confirm(`移除这个动作和已完成的 ${count} 组？`)) return
    update((v) => {
      const exercises = v.exercises.filter((_, i) => i !== ex)
      return {
        ...v,
        exercises,
        current: Math.max(0, Math.min(v.current, exercises.length - 1)),
        restUntil: exercises.some((e) => e.sets.length > 0) ? v.restUntil : null,
      }
    })
  }

  const shiftRest = (sec: number) =>
    update((v) => (v.restUntil ? { ...v, restUntil: Math.max(Date.now(), v.restUntil + sec * 1000) } : v))

  const save = async () => {
    if (!live || saving) return
    const done = live.exercises.filter((e) => e.sets.length > 0)
    if (done.length === 0) {
      setError('还没有完成的组，先记一组再保存。')
      return
    }
    setSaving(true)
    setError(null)
    try {
      const lastAt = Math.max(...done.flatMap((e) => e.sets.map((x) => x.at)))
      const minutes = Math.max(1, Math.round((lastAt - live.startedAt) / 60000))
      const entries: EntryBody[] = done.map((e, i) => ({
        sport: 'gym' as const,
        gym: { exercise: e.name, sets: e.sets.map(({ weight: w, reps: r }) => ({ weight: w, reps: r })), weightUnit: live.unit },
        note: null,
        minutes: i === 0 ? minutes : null,
      }))
      const newExercises = done.filter((e) => canonical(settings, e.name) === null).map((e) => e.name)
      const raw = (
        '训练中模式：' + done.map((e) => `${e.name} ${e.sets.map((x) => setText(x, live.unit)).join('，')}`).join('；')
      ).slice(0, 4000)
      const res = await saveWorkout({ date: live.date, raw, source: 'manual', entries, newExercises, aliases: [], photos: [] }, owner)
      setQueued(!res)
      writeLiveSession(owner, null)
      setLive(null)
      setPlans({})
      if (res) setSaved({ count: res.entries.length, records: Object.values(res.records ?? {}).flat(), goals: res.goalHits ?? [] })
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setSaving(false)
    }
  }

  const discard = () => {
    if (!window.confirm('放弃这次训练？已经记的组不会保存。')) return
    writeLiveSession(owner, null)
    setLive(null)
    setPlans({})
    setError(null)
  }

  if (!loaded || !settingsLoaded) return <div className={s.skeleton} />

  if (!owner)
    return (
      <div className={s.empty}>
        <p>未能读取账号，请联网后重试。</p>
        <button className={s.ghost} onClick={() => void reload()}>
          重试
        </button>
      </div>
    )
  if (!live) {
    return (
      <div className={s.livePage}>
        <div className={s.pageHead}>
          <h1 className={s.h1}>训练中</h1>
          <p className={s.sub}>边练边记，每组后自动计组间休息</p>
        </div>
        {saved && (
          <div className={`${s.card} ${s.liveDone}`}>
            <p className={s.cardTitle}>已保存 {saved.count} 个动作</p>
            {saved.records.length > 0 && (
              <div className={s.records}>
                {saved.records.map((r, i) => (
                  <div key={i} className={s.record}>
                    <span className={s.recordBadge}>新纪录</span>
                    <span>
                      {r.label} <b>{r.value}</b> <span className={s.muted}>（之前 {r.previous}）</span>
                    </span>
                  </div>
                ))}
              </div>
            )}
            <GoalHits titles={saved.goals} />
            <Link href="/apps/workout/history" className={s.linkBtn}>
              去历史看
            </Link>
          </div>
        )}
        {queued && <p className={s.hint}>已暂存本机，联网后自动同步。</p>}
        {error && <p className={s.err}>{error}</p>}
        <QuickStart start={start} />
        <p className={s.hint}>每组后自动计时。锁屏时回到本页查看提醒。</p>
      </div>
    )
  }

  const resting = live.restUntil !== null && now < live.restUntil
  const restOver = live.restUntil !== null && now >= live.restUntil
  const elapsed = Math.max(0, Math.round((now - live.startedAt) / 60000))
  const totalSets = live.exercises.reduce((n, e) => n + e.sets.length, 0)
  const quick = recent.filter((name) => !live.exercises.some((e) => sameName(e.name, name))).slice(0, 8)
  const weightStep = live.unit === 'kg' ? 2.5 : 5

  return (
    <div className={s.livePage}>
      <div className={s.pageHead}>
        <h1 className={s.h1}>训练中</h1>
        <p className={s.sub}>
          {timeOf(live.startedAt)} 开始 · {elapsed} 分钟 · {totalSets} 组
        </p>
      </div>

      <fieldset disabled={saving} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
        {(resting || restOver) && (
          <div className={`${s.restCard} ${restOver ? s.restOver : ''}`}>
            <div>
              <small>{restOver ? '休息好了，开始下一组' : '组间休息'}</small>
              <b>{restOver ? '0:00' : clock(live.restUntil! - now)}</b>
            </div>
            <div className={s.restBtns}>
              {resting && (
                <>
                  <button type="button" onClick={() => shiftRest(-15)}>
                    −15 秒
                  </button>
                  <button type="button" onClick={() => shiftRest(15)}>
                    +15 秒
                  </button>
                </>
              )}
              <button type="button" onClick={() => update((v) => ({ ...v, restUntil: null }))}>
                {resting ? '跳过' : '关掉'}
              </button>
            </div>
          </div>
        )}

        <div className={s.exTabs}>
          {live.exercises.map((e, i) => (
            <button
              key={e.name}
              type="button"
              className={i === live.current ? s.exTabOn : ''}
              onClick={() => update((v) => ({ ...v, current: i }))}
            >
              {e.name}
              {e.sets.length > 0 && <span> {e.sets.length}</span>}
            </button>
          ))}
          {current && (
            <button type="button" onClick={() => setPicker(!picker)} aria-expanded={picker}>
              {picker ? '收起' : '＋ 动作'}
            </button>
          )}
        </div>

        {(!current || picker) && (
          <>
            <div className={s.row} style={{ margin: '10px 0 14px' }}>
              <input
                className={s.text}
                list="live-exercises"
                placeholder={live.exercises.length ? '加一个动作' : '先选一个动作，比如 卧推'}
                value={adding}
                onChange={(e) => setAdding(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') addExercise()
                }}
              />
              <datalist id="live-exercises">
                {settings.exercises.map((e) => (
                  <option key={e.name} value={e.name} />
                ))}
              </datalist>
              <button type="button" className={s.ghost} onClick={() => addExercise()} disabled={!adding.trim()}>
                添加
              </button>
            </div>

            {quick.length > 0 && (
              <div className={s.quickAdd}>
                <span className={s.muted}>最近练过</span>
                {quick.map((name) => (
                  <button key={name} type="button" onClick={() => addExercise(name)}>
                    + {name}
                  </button>
                ))}
              </div>
            )}
          </>
        )}
        {current && (
          <div className={s.card} style={{ marginTop: 12 }}>
            <div className={s.cardHead}>
              <p className={s.cardTitle} style={{ margin: 0 }}>
                {current.name}
              </p>
              <button type="button" className={s.edit} onClick={() => removeExercise(live.current)}>
                移除
              </button>
            </div>

            {current.targets ? (
              <p className={s.hint}>
                目标 {current.targets.length} 组 · 已完成 {current.sets.length} 组
              </p>
            ) : (
              <NextBox plan={plan} />
            )}

            {current.sets.length > 0 && (
              <details key={current.name} className={s.pastSets}>
                <summary>
                  上一组 · {setText(current.sets.at(-1)!, live.unit)}　查看 {current.sets.length} 组
                </summary>
                <div className={s.sets}>
                  {current.sets.map((x, i) => (
                    <div key={x.at} className={s.setRow}>
                      <span className={s.setNo}>第 {i + 1} 组</span>
                      <span>{setText(x, live.unit)}</span>
                      <button
                        type="button"
                        className={s.pillX}
                        aria-label={`删掉第 ${i + 1} 组`}
                        onClick={() => removeSet(live.current, i)}
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              </details>
            )}

            <div className={s.steppers}>
              <Stepper
                label="重量"
                unit={live.unit}
                value={weight}
                step={weightStep}
                decimal
                placeholder={current.chooseWeight ? '填重量' : '自重'}
                onChange={(v) => {
                  dirty.current = true
                  setWeight(v)
                }}
              />
              <Stepper
                label="次数"
                unit="个"
                value={reps}
                step={1}
                placeholder="0"
                onChange={(v) => {
                  dirty.current = true
                  setReps(v)
                }}
              />
            </div>
            <button type="button" className={`${s.primary} ${s.bigDone}`} onClick={finishSet}>
              完成第 {current.sets.length + 1} 组
            </button>
            <p className={s.hint}>{current.chooseWeight ? '请自选重量，自重动作填 0。' : '重量空着就是自重。'}</p>
          </div>
        )}
      </fieldset>
      <details className={s.pastSets}>
        <summary>休息 {live.restSec} 秒 · 训练选项</summary>
        {live.exercises.length > 0 && (
          <button className={s.linkBtn} disabled={saving} onClick={() => setTemplate(true)}>
            存为模板
          </button>
        )}
        {template && (
          <RoutineLibrary
            close={() => setTemplate(false)}
            seed={{
              unit: live.unit,
              rest: live.restSec,
              moves: live.exercises.map((e) => ({
                name: e.name,
                targets: e.sets.length
                  ? e.sets.map(({ weight, reps }) => ({ weight, reps }))
                  : (e.targets ?? [{ weight: null, reps: 8 }]),
              })),
            }}
          />
        )}
        <div className={s.restPick}>
          <span className={s.muted}>每组休息</span>
          {REST_CHOICES.map((sec) => (
            <button
              key={sec}
              type="button"
              className={live.restSec === sec ? s.restPickOn : ''}
              onClick={() => update((v) => ({ ...v, restSec: sec }))}
            >
              {sec < 120 ? `${sec} 秒` : `${sec / 60} 分`}
            </button>
          ))}
        </div>

        <button type="button" className={s.quietDanger} onClick={discard} disabled={saving}>
          放弃这次训练
        </button>
      </details>
      {error && <p className={s.err}>{error}</p>}

      <div className={s.actions} style={{ marginTop: 16 }}>
        <button type="button" className={totalSets ? s.ghost : s.primary} onClick={save} disabled={saving || totalSets === 0}>
          {saving ? '保存中…' : '结束并保存'}
        </button>
      </div>
    </div>
  )
}

// A number with big − and + buttons around it, easy to hit between sets.
function Stepper({
  label,
  unit,
  value,
  step,
  decimal = false,
  placeholder,
  onChange,
}: {
  label: string
  unit: string
  value: string
  step: number
  decimal?: boolean
  placeholder: string
  onChange: (v: string) => void
}) {
  const bump = (dir: 1 | -1) => {
    const v = numOrNull(value) ?? 0
    const next = Math.max(0, Math.round((v + dir * step) * 100) / 100)
    onChange(next === 0 && decimal ? '' : String(next))
  }
  return (
    <div className={s.stepper}>
      <small>
        {label} <span className={s.muted}>{unit}</span>
      </small>
      <div className={s.stepperRow}>
        <button type="button" onClick={() => bump(-1)} aria-label={`${label}减 ${step}`}>
          −
        </button>
        <input
          inputMode={decimal ? 'decimal' : 'numeric'}
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-label={label}
        />
        <button type="button" onClick={() => bump(1)} aria-label={`${label}加 ${step}`}>
          +
        </button>
      </div>
    </div>
  )
}

// "Last time" and what to try now, for the exercise on screen.
export function NextBox({ plan }: { plan: NextPlan | 'loading' | 'error' | undefined }) {
  if (plan === undefined || plan === 'loading') return <p className={s.hint}>正在看上次练了什么…</p>
  if (plan === 'error') return <p className={s.hint}>上次的记录没读出来。</p>
  if (!plan.last) return <p className={s.hint}>以前没记过这个动作，先找一个能做 8 到 12 个的重量。</p>
  return (
    <div className={s.nextBox}>
      <p>
        <span className={s.muted}>上次 {plan.last.date.slice(5).replace('-', '/')}：</span>
        {plan.last.sets.map((x) => setText(x, plan.unit)).join('，')}
      </p>
      {plan.suggestion && (
        <p>
          <span className={`${s.nextTag} ${s['next_' + plan.suggestion.kind] ?? ''}`}>{KIND_LABEL[plan.suggestion.kind]}</span>
          {plan.suggestion.text}
        </p>
      )}
    </div>
  )
}

const KIND_LABEL: Record<NextKind, string> = {
  add: '加重',
  hold: '保持',
  deload: '先降',
  reps: '加次数',
  restart: '找回',
}
