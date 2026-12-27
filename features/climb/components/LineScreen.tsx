'use client'

import { ask } from '@/shared/ui/ask'
import { useEffect, useMemo, useState } from 'react'
import { ANGLE_NAMES, type ClimbGym } from '@/features/workout/lib/constants'
import { findGym, problemLabel } from '@/features/workout/lib/climb'
import { formatDay, localDay } from '@/features/workout/lib/dates'
import { backToBack, fading, goes, isSend, plan, restSeconds, stepName, summary } from '../lib/plan'
import { WHYS, whyName, type Why } from '../lib/plan'
import type { LineView, Try } from '../lib/schema'
import { Stage } from './Stage'
import s from './climb.module.css'

const REST = 'climb-rest'

function useRest() {
  const [end, setEnd] = useState<number | null>(null)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    try {
      const saved = Number(localStorage.getItem(REST))
      if (saved > Date.now() - 600_000) setEnd(saved)
    } catch {}
  }, [])
  useEffect(() => {
    if (end === null) return
    setNow(Date.now())
    const timer = window.setInterval(() => setNow(Date.now()), 500)
    return () => window.clearInterval(timer)
  }, [end])
  const start = (seconds: number | null) => {
    const value = seconds === null ? null : Date.now() + seconds * 1000
    setEnd(value)
    try {
      if (value) localStorage.setItem(REST, String(value))
      else localStorage.removeItem(REST)
    } catch {}
  }
  return { left: end === null ? null : Math.max(0, Math.ceil((end - now) / 1000)), start }
}

const clock = (n: number) => `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`

export function LineScreen({
  line,
  lines,
  gyms,
  onTry,
  onUndo,
  onEdit,
  onGone,
  onRemove,
  onBack,
}: {
  line: LineView
  lines: LineView[]
  gyms: ClimbGym[]
  onTry: (item: Try) => void
  onUndo: (id: string) => void
  onEdit: () => void
  onGone: (gone: boolean) => Promise<void>
  onRemove: () => Promise<void>
  onBack: () => void
}) {
  const today = localDay()
  const sum = useMemo(() => summary(line), [line])
  const next = useMemo(() => plan(line), [line])
  const top = line.holds.length
  // 手机先记，iPad 先看复盘；还没记过就都先记
  const [tab, setTab] = useState<'log' | 'review'>('log')
  useEffect(() => {
    if (window.innerWidth >= 768 && line.tries.length > 0) setTab('review')
    // 只在打开这条线时决定一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [line.id])
  const [range, setRange] = useState<[number, number] | null>(null) // null = 跟着建议走
  const [custom, setCustom] = useState(false)
  const [picked, setPicked] = useState<number | null>(null)
  const [saved, setSaved] = useState('')
  const [restOpen, setRestOpen] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const rest = useRest()

  const advised: [number, number] = next.now ? [next.now.from, next.now.to] : [1, top]
  const wanted = range ?? advised
  // 改过岩点后，范围可能超出去
  const [from, to] = wanted[1] <= top && wanted[0] < wanted[1] ? wanted : [1, top]
  const full = from === 1 && to === top
  const number = line.tries.length + 1
  const lastToday = [...line.tries].reverse().find((t) => t.day === today)
  const tired = fading(line, today)
  const twoDays = !tired && backToBack(lines, today)
  const gym = findGym({ gyms } as Parameters<typeof findGym>[0], line.gym)
  const level = problemLabel({ grade: line.grade, color: line.color, attempts: null, sent: null, angle: null }, gym)

  const pick = (n: number) => {
    setSaved('')
    setPicked(Math.min(to, Math.max(from, n)))
  }

  function record(fell: number | null, why: Why | null) {
    const ids = line.holds.map((h) => h.id)
    onTry({
      id: crypto.randomUUID(),
      day: today,
      at: new Date().toISOString(),
      from: from === 1 ? null : ids[from - 1],
      to: to === top ? null : ids[to - 1],
      fell: fell ? ids[fell - 1] : null,
      why,
    })
    const send = full && fell === null
    setSaved(send ? '完成了！这条线拿下了。' : fell ? `记下了：${stepName(fell, top)}，${whyName(why!)}` : `记下了：${from} → ${to === top ? '顶' : to} 过了`)
    setPicked(null)
    setRange(null)
    setCustom(false)
    if (send) rest.start(null)
    else rest.start(restSeconds(from))
  }

  async function run(work: () => Promise<void>) {
    setBusy(true)
    setError('')
    try {
      await work()
    } catch (e) {
      setError(e instanceof Error ? e.message : '没改成，再试一次。')
    } finally {
      setBusy(false)
    }
  }

  const days = useMemo(() => {
    const list = goes(line)
    return [...new Set(list.map((g) => g.day))]
      .sort()
      .reverse()
      .map((day) => {
        const own = list.filter((g) => g.day === day)
        const starts = own.filter((g) => g.from === 1).map((g) => g.fell ?? g.to)
        return { day, count: own.length, best: starts.length ? Math.max(...starts) : 0, sent: own.some((g) => isSend(g, top)) }
      })
  }, [line, top])

  const span = (a: number, b: number) => (a === 1 && b === top ? '从头爬' : `${a} → ${b === top ? '顶' : b}`)
  const same = (a: [number, number], b: [number, number]) => a[0] === b[0] && a[1] === b[1]
  // 只放从头爬和现在建议的那一段，手机上一行放得下；别的用「自己选」
  const options: [number, number][] = same(advised, [1, top]) ? [[1, top]] : [[1, top], advised]

  return (
    <div className={s.screen}>
      <Stage
        photo={line.photo}
        w={line.w}
        h={line.h}
        holds={line.holds}
        top={64}
        falls={sum.falls}
        crux={sum.sent ? null : sum.crux?.step}
        selected={picked ? line.holds[picked - 1].id : null}
        range={tab === 'log' && !full ? [from, to] : undefined}
        onPoint={(hold) => {
          if (!hold) return
          setTab('log')
          pick(line.holds.findIndex((h) => h.id === hold.id) + 1)
        }}
      >
        <div className={s.over}>
          <button className={s.pill} onClick={onBack}>
            <span>← {line.name}</span>
            <small>{[level === '?' ? '' : level, line.angle && ANGLE_NAMES[line.angle], gym?.name ?? line.gym].filter(Boolean).join(' · ')}</small>
          </button>
          {rest.left !== null && (
            <button className={`${s.pill} ${s.rest} ${rest.left === 0 ? s.ready : ''}`} aria-expanded={restOpen} onClick={() => setRestOpen(!restOpen)}>
              {rest.left ? `休息 ${clock(rest.left)}` : '歇好了，上'}
            </button>
          )}
        </div>
        {restOpen && (
          <div className={s.restMenu}>
            {[1, 3, 5].map((m) => (
              <button
                key={m}
                onClick={() => {
                  rest.start(m * 60)
                  setRestOpen(false)
                }}
              >
                {m} 分钟
              </button>
            ))}
            <button
              onClick={() => {
                rest.start(null)
                setRestOpen(false)
              }}
            >
              不计了
            </button>
          </div>
        )}
      </Stage>

      <div className={s.sheet}>
        {tab === 'log' ? (
          <div className={s.log}>
            <div className={s.row}>
              <h1 className={s.ask} aria-live="polite">
                {picked ? `第 ${number} 次，掉在${stepName(picked, top)}` : saved || `第 ${number} 次，点掉在哪`}
              </h1>
              <span className={s.nudge}>
                <button aria-label="选前一步" disabled={picked !== null && picked <= from} onClick={() => pick(picked ? picked - 1 : (sum.crux?.step ?? from))}>
                  −
                </button>
                <button aria-label="选后一步" disabled={picked !== null && picked >= to} onClick={() => pick(picked ? picked + 1 : (sum.crux?.step ?? from))}>
                  ＋
                </button>
              </span>
            </div>
            <div className={s.modes} role="group" aria-label="这次怎么爬">
              {options.map((o) => (
                <button
                  key={o.join()}
                  aria-pressed={!custom && same(o, [from, to])}
                  onClick={() => {
                    setRange(o)
                    setCustom(false)
                    setPicked(null)
                  }}
                >
                  {span(...o)}
                </button>
              ))}
              {custom ? (
                <span className={s.pickRange}>
                  <select aria-label="从哪一步" value={from} onChange={(e) => (setRange([Number(e.target.value), Math.max(to, Number(e.target.value) + 1)]), setPicked(null))}>
                    {line.holds.slice(0, -1).map((h, i) => (
                      <option key={h.id} value={i + 1}>
                        {i + 1}
                      </option>
                    ))}
                  </select>
                  →
                  <select aria-label="到哪一步" value={to} onChange={(e) => (setRange([from, Number(e.target.value)]), setPicked(null))}>
                    {line.holds.map((h, i) =>
                      i + 1 > from ? (
                        <option key={h.id} value={i + 1}>
                          {i + 1 === top ? '顶' : i + 1}
                        </option>
                      ) : null
                    )}
                  </select>
                </span>
              ) : (
                <button
                  onClick={() => {
                    setRange([from, to])
                    setCustom(true)
                  }}
                >
                  自己选
                </button>
              )}
              <button className={s.toReview} onClick={() => setTab('review')}>
                看复盘 ›
              </button>
            </div>
            <div className={`${s.whys} ${picked ? '' : s.idle}`} role="group" aria-label="为什么掉">
              {WHYS.map((w) => (
                <button key={w.id} disabled={!picked} onClick={() => record(picked, w.id)}>
                  {w.name}
                </button>
              ))}
            </div>
            <div className={s.finish}>
              <button className={s.go} onClick={() => record(null, null)}>
                {full ? '完成了' : `${from} → ${to === top ? '顶' : to} 过了`}
              </button>
              <button
                className={s.undo}
                disabled={!lastToday}
                onClick={() => {
                  onUndo(lastToday!.id)
                  setSaved('上一次撤销了')
                  setPicked(null)
                }}
              >
                撤销
              </button>
            </div>
            <p className={tired || twoDays ? s.warn : s.dim}>
              {tired
                ? '今天越掉越低，力量在下降。可以收了，歇好再来。'
                : twoDays
                  ? '昨天也磕过。难线最好隔天再磕，手指和肩膀有点疼就停。'
                  : next.cue && !sum.sent
                    ? `出手前想着：${next.cue}`
                    : `今天记了 ${line.tries.filter((t) => t.day === today).length} 次，会自动存进健身记录。`}
            </p>
          </div>
        ) : (
          <div className={s.review}>
            <div className={s.row}>
              <h1 className={s.ask}>
                {sum.sent
                  ? `${formatDay(sum.sent, false)}完成，一共 ${sum.total} 次`
                  : sum.crux && next.steps.length > 0 && sum.crux.recent >= 3
                    ? `${next.title}：${sum.total} 次里有 ${sum.crux.count} 次掉在这里`
                    : next.title}
              </h1>
              {!sum.sent && sum.best > 0 && <span className={s.mint}>最高到{stepName(sum.best, top)}</span>}
            </div>
            <div className={s.cols}>
              <div>
                <h2 className={s.small}>为什么掉</h2>
                {sum.whys.length === 0 && <p className={s.dim}>掉过之后这里会数出来。</p>}
                {sum.whys.map((w, i) => (
                  <div key={w.why} className={s.bar}>
                    <span>{whyName(w.why)}</span>
                    <i>
                      <b style={{ width: `${(w.count / sum.whys[0].count) * 100}%` }} className={i ? '' : s.barTop} />
                    </i>
                    <strong>{w.count}</strong>
                  </div>
                ))}
              </div>
              {!sum.sent && (
                <div className={s.plan}>
                  <h2 className={s.small}>下次这样试</h2>
                  <ol>
                    {next.steps.map((x) => (
                      <li key={x.text} className={x.done ? s.done : x === next.now ? s.now : ''}>
                        {x.text}
                        {x.done && ' ✓'}
                      </li>
                    ))}
                  </ol>
                  {next.cue && <p>{next.cue}。</p>}
                  <button
                    className={s.go}
                    onClick={() => {
                      setRange(null)
                      setCustom(false)
                      setPicked(null)
                      setTab('log')
                    }}
                  >
                    就这么练
                  </button>
                </div>
              )}
            </div>
            {line.note && <p className={s.note}>{line.note}</p>}
            {days.length > 0 && (
              <details className={s.more}>
                <summary>每天的记录 · {days.length} 天</summary>
                {days.map((d) => (
                  <p key={d.day} className={s.day}>
                    <span>{formatDay(d.day)}</span>
                    <span>
                      {d.count} 次 · {d.sent ? '完成' : d.best ? `最高到${stepName(d.best, top)}` : '只练了中间'}
                    </span>
                  </p>
                ))}
              </details>
            )}
            <div className={s.chips}>
              {sum.sent && (
                <button
                  onClick={() => {
                    setRange(null)
                    setPicked(null)
                    setTab('log')
                  }}
                >
                  再记一次
                </button>
              )}
              <button disabled={busy} onClick={onEdit}>
                修改
              </button>
              <button disabled={busy} onClick={() => void run(() => onGone(!line.gone))}>
                {line.gone ? '还没拆' : '馆里拆线了'}
              </button>
              <button
                disabled={busy}
                onClick={async () => {
                  if (await ask(`删掉「${line.name}」和它的照片？健身记录里的抱石记录会留着。`, { yes: '删掉', danger: true })) void run(onRemove)
                }}
              >
                删掉
              </button>
            </div>
            {error && <p role="alert" className={s.error}>{error}</p>}
          </div>
        )}
      </div>
    </div>
  )
}
