'use client'

import { useCallback, useContext, useEffect, useRef, useState } from 'react'
import { SportsShell } from '@/shared/ui/SportsShell'
import { accountFetch, loginPath, quietFetch } from '@/shared/lib/accountClient'
import { ask } from '@/shared/ui/ask'
import type { Detail, Page } from '../details'
import { comparable, dropped, extended, failed, failedWords, loaded, nothing, problemOf, started, waited, type Reading } from '../reading'
import { clock, previousOf, reportOf, type Bar, type Report, type Row } from '../report'
import { ClubSpeeds } from './ClubSpeeds'
import s from './watch.module.css'

type Sport = Detail['sport']
const NAMES: Record<Sport, string> = { ski: '滑雪', climb: '抱石', golf: '高尔夫', strength: '健身' }
const label = (d: string) => `${Number(d.slice(5, 7))} 月 ${Number(d.slice(8))} 日`

const PATIENCE = 15_000 // 等多久算没回应
const FRESH = 30_000 // 刚读过就回来，不用再读
const time = (at?: number) => (at ? new Date(at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false }) : '')

/** 手表记的几场，点开看详情。确实没有就什么都不显示，读不出来会说。date 只看那一天，不给就看最近的。 */
export function WatchReports({ sport, date, version }: { sport?: Sport; date?: string; version?: unknown }) {
  const sportsShell = useContext(SportsShell)
  const [reading, setReading] = useState<Reading>(nothing)
  const [error, setError] = useState('')
  const golf = sport === 'golf'
  const [shown, setShown] = useState(golf ? 1 : 5)
  const state = useRef(reading)
  const turn = useRef(0)
  const asking = useRef<AbortController | null>(null)
  const change = useCallback((next: (r: Reading) => Reading) => {
    state.current = next(state.current)
    setReading(state.current)
  }, [])
  const read = useCallback(
    async (before?: string) => {
      const mine = ++turn.current
      asking.current?.abort()
      const control = (asking.current = new AbortController())
      let late = false
      change(started)
      const slow = setTimeout(() => mine === turn.current && change(waited), 1000)
      const stop = setTimeout(() => { late = true; control.abort() }, PATIENCE)
      try {
        const query = new URLSearchParams({ ...(sport && { sport }), ...(date && { day: date }), ...(before && { before }) })
        const res = await quietFetch('/api/watch/details?' + query, { signal: control.signal })
        if (res.status === 401) {
          if (mine === turn.current) change((r) => failed(r, 'login'))
          return
        }
        if (!res.ok) throw new Error(String(res.status))
        const page = (await res.json()) as Page
        if (mine === turn.current) change((r) => (before ? extended(r, page) : loaded(r, page, Date.now())))
      } catch (e) {
        // 自己换了下一次请求，不算失败。
        if (mine === turn.current && (late || !control.signal.aborted)) change((r) => failed(r, late ? 'timeout' : problemOf(e, navigator.onLine)))
      } finally {
        clearTimeout(slow)
        clearTimeout(stop)
      }
    },
    [sport, date, change],
  )
  useEffect(() => {
    change(() => nothing)
    setShown(golf ? 1 : 5)
    // 离开页面时，还没回来的那次作废。
    return () => {
      turn.current++
      asking.current?.abort()
    }
  }, [sport, date, golf, change])
  useEffect(() => {
    void read()
    const back = () => {
      const { busy, at, problem } = state.current
      // 登录失效要本人点，不自己反复试。
      if (busy || problem === 'login' || (!problem && at && Date.now() - at < FRESH)) return
      void read()
    }
    window.addEventListener('focus', back)
    window.addEventListener('online', back)
    return () => {
      window.removeEventListener('focus', back)
      window.removeEventListener('online', back)
    }
  }, [read, version])
  const { page, problem, busy } = reading
  const list = page?.sessions ?? []
  if (!list.length && !problem && !(busy && reading.slow)) return null
  async function drop(id: string) {
    if (!(await ask('删掉这场的手表明细和心率？日记和健身记录不变，删了找不回来。', { yes: '删掉', danger: true }))) return
    setError('')
    try {
      const res = await accountFetch('/api/watch/details?id=' + id, { method: 'DELETE' })
      if (!res.ok) throw new Error()
      change((r) => dropped(r, id))
    } catch {
      setError('没删掉，请再试一次。')
    }
  }
  const more = page ? page.total - Math.min(shown, list.length) : 0
  return (
    <section className={s.box} data-journal={golf || undefined} aria-label="手表记录" aria-busy={busy}>
      <h2>手表记录</h2>
      {problem ? (
        <div className={s.trouble} role="status">
          <p>{failedWords(reading, time(reading.at))}</p>
          {problem === 'login'
            ? <a href={loginPath()}>重新登录</a>
            : <button type="button" disabled={busy} onClick={() => void read()}>{busy ? '正在读…' : '再试一次'}</button>}
        </div>
      ) : (
        !list.length && <p className={s.read} role="status">正在读手表记录…</p>
      )}
      {error && <p role="alert">{error}</p>}
      {golf && !date && page?.clubs && <ClubSpeeds clubs={page.clubs} />}
      {list.slice(0, shown).map((x) => {
        const report = reportOf(x, previousOf(x, comparable(page!)))
        return (
          <details key={x.id} className={s.session} open={!!date && list.length === 1}>
            <summary>
              <span>
                {golf ? <>{x.round ? '下场' : '练习场'} · {label(x.localDate)}</> :
                  date ? NAMES[x.sport] : label(x.localDate) + (sport ? '' : ' · ' + NAMES[x.sport])}
                {golf && report.hands && report.hands.rows.length > 0 && (
                  <small>{report.hands.latest ? '最近有效手速约 ' + report.hands.latest : '暂无手速读数'}</small>
                )}
              </span>
              <b>
                {report.value} {report.unit}
                {golf && !!report.practice && <small>试挥 {report.practice} 次</small>}
              </b>
            </summary>
            <ReportBody report={report} sport={x.sport} />
            {!sportsShell && <button type="button" className={s.drop} onClick={() => void drop(x.id)}>
              删掉手表明细
            </button>}
          </details>
        )
      })}
      {more > 0 && (
        <button type="button" className={s.more} disabled={busy} onClick={() => {
          if (shown + 10 > list.length && page?.next) void read(page.next)
          setShown(shown + 10)
        }}>
          {golf ? '查看更早的记录（还有 ' + more + ' 场）' : '更早的'}
        </button>
      )}
    </section>
  )
}

export function ReportBody({ report: r, sport }: { report: Report; sport: Sport }) {
  const total = r.zones.reduce((n, z) => n + z.seconds, 0)
  return (
    <div className={s.report} data-sport={sport}>
      <p className={s.big}>
        <b>{r.value}</b> {r.unit}
      </p>
      {r.line && <p className={s.line}>{r.line}</p>}
      {r.hands && (
        <div className={s.card}>
          <h3>下杆手速 · 估算</h3>
          {r.hands.latest ? (
            <p>最近有效值约 <b>{r.hands.latest}</b> · {r.hands.count} 杆有读数</p>
          ) : <p>暂无可靠的手速读数</p>}
          {r.hands.count > 1 && <SpeedStrip rows={r.hands.rows} />}
          {r.hands.rows.length > 0 && (
            <details>
              <summary>逐杆手速 · {r.hands.rows.length} 次挥杆</summary>
              <RowList rows={r.hands.rows} />
            </details>
          )}
          <p className={s.read}>手速来自手腕传感器，适合个人对比。球速需要外部测速设备。</p>
        </div>
      )}
      {r.chart && (
        <div className={s.card}>
          <h3>{r.chart.title}</h3>
          <Plot {...r.chart} />
        </div>
      )}
      {r.best.length > 0 && (
        <div className={s.card}>
          <h3>{r.bestTitle}</h3>
          <dl className={s.facts}>
            {r.best.map((f) => (
              <div key={f.label}>
                <dd>{f.value}</dd>
                <dt>{f.label}</dt>
                {f.note && <dd className={s.note}>{f.note}</dd>}
              </div>
            ))}
          </dl>
        </div>
      )}
      <Rows title="后来越打越乱" rows={r.messy} />
      {total > 0 && (
        <div className={s.card}>
          <h3>心率区间</h3>
          <div className={s.zones} aria-hidden>
            {r.zones.map((z, i) => (
              <i key={z.name} style={{ flexGrow: z.seconds / total, opacity: 0.3 + (0.7 * (i + 1)) / r.zones.length }} />
            ))}
          </div>
          <RowList rows={[...r.zones].reverse().map((z) => ({ label: z.name, value: clock(z.seconds) }))} />
        </div>
      )}
      <Rows title="累不累" rows={r.tired} />
      <Rows title={r.itemsTitle} rows={r.items} />
    </div>
  )
}

function SpeedStrip({ rows }: { rows: NonNullable<Report['hands']>['rows'] }) {
  const recent = rows.slice(0, 24).reverse()
  if (!recent.some((row) => row.speed != null)) return null
  const peak = Math.max(1, ...recent.map((row) => row.speed ?? 0))
  return (
    <div className={s.speeds}>
      <div className={s.strip} aria-hidden="true">
        {recent.map((row) => (
          <i key={row.label} data-practice={row.practice || undefined} data-missing={row.speed == null || undefined}
            title={row.label + ' · ' + row.value}
            style={{ height: row.speed == null ? 3 : Math.max(6, row.speed / peak * 100) + '%' }} />
        ))}
      </div>
      <div className={s.legend}>
        <span>{rows.length > 24 ? '最近 24 杆' : '从早到晚'}</span>
        {recent.some((x) => !x.practice && x.speed != null) && <span>击球</span>}
        {recent.some((x) => x.practice && x.speed != null) && <span data-practice>试挥</span>}
        {recent.some((x) => x.speed == null) && <span data-missing>缺测</span>}
      </div>
    </div>
  )
}

function Rows({ title, rows }: { title: string; rows: Row[] }) {
  if (!rows.length) return null
  return (
    <div className={s.card}>
      <h3>{title}</h3>
      <RowList rows={rows} />
    </div>
  )
}
function RowList({ rows }: { rows: Row[] }) {
  return (
    <dl className={s.rows}>
      {rows.map((x) => (
        <div key={x.label}>
          <dt>{x.label}</dt>
          <dd>{x.value}</dd>
        </div>
      ))}
    </dl>
  )
}

// 柱子从零开始；上杆幅度只看相对变化，用点，不从零开始。每个数都能点或悬停看。
function Plot({ kind, unit, items, count, mark }: { kind: 'bars' | 'dots'; unit: string; items: Bar[]; count: string; mark?: string }) {
  const [on, setOn] = useState<number | null>(null)
  const w = 320, h = 110, pad = 18
  const values = items.map((x) => x.value)
  const max = Math.max(...values), min = kind === 'bars' ? 0 : Math.min(...values) - 5
  const span = Math.max(1e-6, max + (kind === 'bars' ? 0 : 5) - min)
  const step = w / items.length
  const x = (i: number) => (i + 0.5) * step
  const y = (v: number) => h - ((v - min) / span) * (h - pad)
  const peak = values.indexOf(max)
  const at = on ?? peak
  return (
    <>
      <svg viewBox={`0 0 ${w} ${h + 2}`} className={s.plot} role="img" aria-label={`${items.length} 个数，最大 ${items[peak].text}，单位${unit}`} onMouseLeave={() => setOn(null)}>
        <line x1={0} x2={w} y1={h + 1} y2={h + 1} className={s.axis} />
        {items.map((d, i) => (
          <g key={d.n} onMouseEnter={() => setOn(i)} onClick={() => setOn(i)} className={d.mark ? s.marked : undefined}>
            <rect x={i * step} y={0} width={step} height={h} fill="transparent" />
            {kind === 'bars' ? (
              <rect x={x(i) - Math.min(11, step / 2 - 1)} width={Math.min(22, Math.max(1, step - 2))} y={y(d.value)} height={Math.max(1, h - y(d.value))} rx={Math.min(4, step / 4)} className={s.mark} data-on={at === i || undefined} />
            ) : (
              <circle cx={x(i)} cy={y(d.value)} r={at === i ? 5.5 : 4} className={s.mark} data-on={at === i || undefined} />
            )}
          </g>
        ))}
      </svg>
      <p className={s.read}>
        第 {items[at].n} {count}：{items[at].text}
        {on === null && '，最大'}
      </p>
      {mark && items.some((d) => d.mark) && (
        <p className={`${s.read} ${s.key} ${s.marked}`}>
          <svg viewBox="0 0 10 10" aria-hidden>
            <circle cx={5} cy={5} r={5} className={s.mark} data-on />
          </svg>
          {mark}
        </p>
      )}
    </>
  )
}
