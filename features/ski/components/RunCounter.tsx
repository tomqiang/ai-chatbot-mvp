'use client'

import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'
import { accountKey } from '@/shared/lib/accountClient'
import { ask } from '@/shared/ui/ask'
import { AREAS, type AreaId, todayInSeattle } from '../lib/pass'
import { addRun, clock, elapsedMs, endAt, levelText, mergeIntoDay, mins, runTimes, type Session, setLevel, startSession, togglePause, undoRun, countLevels } from '../lib/session'
import { type Level, LEVELS } from '../lib/words'
import { readWaiting, useSkiLog } from './useSkiLog'
import styles from './RunCounter.module.css'

const LEVEL_IDS = Object.keys(LEVELS) as Level[]
const key = () => accountKey('ski-session')

function readSession(): Session | null {
  try {
    const s = JSON.parse(localStorage.getItem(key()) || 'null')
    return s && typeof s.start === 'number' && Array.isArray(s.runs) ? s : null
  } catch {
    return null
  }
}
function keepSession(s: Session | null): boolean {
  try {
    if (s) localStorage.setItem(key(), JSON.stringify(s))
    else localStorage.removeItem(key())
    return true
  } catch {
    return false
  }
}

/** 有正在数的一次滑雪吗（山上页用来显示「继续滑雪」）。 */
export function useOpenSession(): Session | null {
  const [s, setS] = useState<Session | null>(null)
  useEffect(() => setS(readSession()), [])
  return s
}

// 数的时候屏幕别自己锁（iPhone 上 Safari 和加到主屏幕的网页都支持，iOS 18.4 起）
function useWakeLock(on: boolean) {
  useEffect(() => {
    if (!on || !('wakeLock' in navigator)) return
    let lock: { release: () => Promise<void> } | null = null
    let gone = false
    const get = async () => {
      if (document.visibilityState !== 'visible') return
      try {
        lock = await (navigator as Navigator & { wakeLock: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock.request('screen')
        if (gone) void lock.release()
      } catch {
        // 省电模式等情况会拒绝，计数照常
      }
    }
    void get()
    document.addEventListener('visibilitychange', get)
    return () => {
      gone = true
      document.removeEventListener('visibilitychange', get)
      void lock?.release().catch(() => {})
    }
  }, [on])
}

export function RunCounter() {
  const { log, error, saving, change } = useSkiLog()
  const [ready, setReady] = useState(false)
  const [session, setSession] = useState<Session | null>(null)
  const [now, setNow] = useState(0)
  const [area, setArea] = useState<AreaId | null>(null)
  const [level, setLevelPick] = useState<Level>('blue')
  const [ending, setEnding] = useState(false)
  const [total, setTotal] = useState<number | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  const [storeError, setStoreError] = useState('')
  const [flash, setFlash] = useState(0)
  const touched = useRef(false)

  useEffect(() => {
    setSession(readSession())
    setNow(Date.now())
    setReady(true)
    const t = setInterval(() => setNow(Date.now()), 15_000)
    // 另一个标签页改了，这边跟着变
    const sync = (e: StorageEvent) => e.key === key() && setSession(readSession())
    window.addEventListener('storage', sync)
    return () => {
      clearInterval(t)
      window.removeEventListener('storage', sync)
    }
  }, [])

  // 默认上次滑的区域
  useEffect(() => {
    if (!log || touched.current) return
    const last = [...log.days].reverse().find((d) => d.area)
    if (last?.area) setArea(last.area)
  }, [log])

  useWakeLock(!!session && !ending)

  const update = useCallback((next: Session | null) => {
    setSession(next)
    setStoreError(keepSession(next) ? '' : '这台手机存不下计数（可能是无痕模式），刷新后会丢。')
  }, [])

  if (!ready) return <div className={styles.page} />

  const today = todayInSeattle()

  if (saved !== null) {
    return (
      <div className={styles.page}>
        <section className={styles.done}>
          <h1>存好了</h1>
          <p>{saved}</p>
          <Link className={styles.endBtn} href="/apps/ski">回山上页</Link>
        </section>
      </div>
    )
  }

  if (!session) {
    return (
      <div className={styles.page}>
        <Link className={styles.back} href="/apps/ski">← 山上</Link>
        <h1 className={styles.title}>开始滑雪</h1>
        <p className={styles.sub}>坐上缆车按一下 +1。结束后趟数、时长和区域写进今天的滑雪记录。</p>
        <p className={styles.label}>在哪个区</p>
        <div className={styles.chips}>
          {AREAS.map((a) => (
            <button key={a.id} type="button" className={area === a.id ? styles.chipOn : styles.chip} aria-pressed={area === a.id} onClick={() => { touched.current = true; setArea(area === a.id ? null : a.id) }}>
              {a.short}
            </button>
          ))}
        </div>
        <p className={styles.label}>第一趟滑什么道</p>
        <Levels value={level} on={setLevelPick} />
        <button type="button" className={styles.circle} onClick={() => update(startSession(today, Date.now(), area, level))}>
          开始
          <small>开始计时</small>
        </button>
        {storeError && <p className={styles.warn}>{storeError}</p>}
      </div>
    )
  }

  const old = log?.days.find((d) => d.date === session.date)
  const times = runTimes(session)
  const elapsed = elapsedMs(session, now || Date.now())
  const paused = session.pausedAt !== null
  const count = session.runs.length

  if (ending) {
    const draft = mergeIntoDay(old, session, Date.now(), total ?? undefined)
    const sum = draft.more.runs ?? 0
    const save = async () => {
      if (!log) return
      if (!(await change(draft))) return
      const offline = session.date in readWaiting()
      update(null)
      setSaved(`${session.date === today ? '今天' : session.date}：一共 ${sum} 趟${draft.minutes ? `，${clock(draft.minutes * 60_000)}` : ''}${levelText(draft.more.levelRuns) ? `（${levelText(draft.more.levelRuns)}）` : ''}。${offline ? '现在没网，先存在这台手机上，有网后会自己存进账号。' : '健身记录里那条也跟着改了。'}`)
    }
    return (
      <div className={styles.page}>
        <h1 className={styles.title}>结束这次滑雪</h1>
        <p className={styles.sub}>
          这次 {count} 趟，{clock(elapsed)}{levelText(countLevels(session.runs)) ? `（${levelText(countLevels(session.runs))}）` : ''}。
          {old ? ` ${session.date === today ? '今天' : '那天'}之前记过${old.runs ? ` ${old.runs} 趟` : ''}${old.minutes ? ` ${clock(old.minutes * 60_000)}` : ''}，会加在一起，日记里别的不动。` : ''}
        </p>
        <p className={styles.label}>写进记录的总趟数</p>
        <div className={styles.stepper}>
          <button type="button" aria-label="少一趟" disabled={sum <= 0} onClick={() => setTotal(Math.max(0, sum - 1))}>−</button>
          <b>{sum}</b>
          <button type="button" aria-label="多一趟" disabled={sum >= 200} onClick={() => setTotal(Math.min(200, sum + 1))}>+</button>
        </div>
        <p className={styles.small}>用 Slopes 数的话，这里改成 Slopes 上的数字。时长、难度以后都能在日记里再改。</p>
        {!log && <p className={styles.warn}>{error || '还在读你的滑雪记录…'} 计数还留在这台手机上，读到记录后再存。</p>}
        {error && log && <p className={styles.warn}>{error}</p>}
        <div className={styles.row}>
          <button type="button" className={styles.btn} onClick={() => { setEnding(false); setTotal(null) }}>还没滑完</button>
          <button type="button" className={styles.endBtn} disabled={!log || saving} onClick={() => void save()}>{saving ? '存…' : '存进记录'}</button>
        </div>
        <button type="button" className={styles.textBtn} onClick={async () => (await ask('这次的计数不存了？', { yes: '丢掉', danger: true })) && update(null)}>不存，丢掉这次计数</button>
      </div>
    )
  }

  const plus = () => {
    const next = addRun(session, Date.now())
    if (next === session) return
    update(next)
    setNow(Date.now())
    setFlash((f) => f + 1)
    navigator.vibrate?.(40)
  }

  return (
    <div className={styles.page}>
      <div className={styles.bar}>
        <span>开始滑雪 · {AREAS.find((a) => a.id === session.area)?.short ?? 'The Summit'}</span>
        <span>{session.date === today ? '' : `${session.date} 开始的`}</span>
      </div>
      <div className={styles.chips}>
        {AREAS.map((a) => (
          <button key={a.id} type="button" className={session.area === a.id ? styles.chipOn : styles.chip} aria-pressed={session.area === a.id} onClick={() => update({ ...session, area: session.area === a.id ? null : a.id })}>
            {a.short}
          </button>
        ))}
      </div>
      <div className={styles.big} aria-live="polite">
        <span key={flash} className={styles.pop}>{count}</span>
        <small>趟{paused ? ' · 暂停中' : ''}</small>
      </div>
      {count > 0 && <p className={styles.levels}>{levelText(countLevels(session.runs))}</p>}
      <div className={styles.stats}>
        <div><b>{clock(elapsed)}</b>开滑</div>
        <div><b>{times.last !== null ? mins(times.last) : '—'}</b>上一趟</div>
        <div><b>{times.avg !== null ? mins(times.avg) : '—'}</b>平均</div>
      </div>
      <Levels value={session.level} on={(l) => update(setLevel(session, l))} />
      <button type="button" className={styles.circle} onClick={plus}>
        +1
        <small>滑完一趟 · {LEVELS[session.level]}</small>
      </button>
      <p className={styles.undo}>
        {count > 0 ? (
          <>
            按错了？
            <button type="button" className={styles.textBtn} onClick={() => update(undoRun(session))}>撤销第 {count} 趟</button>
          </>
        ) : (
          '坐上缆车时按，按错了可以撤销'
        )}
      </p>
      {endAt(session, now || Date.now()) !== (session.pausedAt ?? (now || Date.now())) && <p className={styles.small}>最后一趟后很久没按，时长算到最后一趟为止。</p>}
      {storeError && <p className={styles.warn}>{storeError}</p>}
      <div className={styles.row}>
        <button type="button" className={styles.btn} onClick={() => update(togglePause(session, Date.now()))}>{paused ? '继续' : '暂停'}</button>
        <button type="button" className={styles.endBtn} onClick={() => setEnding(true)}>结束今天</button>
      </div>
    </div>
  )
}

function Levels({ value, on }: { value: Level; on: (l: Level) => void }) {
  return (
    <div className={styles.levelRow} role="radiogroup" aria-label="雪道难度">
      {LEVEL_IDS.map((l) => (
        <button key={l} type="button" role="radio" aria-checked={value === l} className={`${styles.level} ${styles[l]} ${value === l ? styles.levelOn : ''}`} onClick={() => on(l)}>
          <i />
          {LEVELS[l]}
        </button>
      ))}
    </div>
  )
}
