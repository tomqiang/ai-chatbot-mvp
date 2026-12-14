'use client'

import Link from 'next/link'
import { useEffect, useState, type CSSProperties } from 'react'
import { SPORTS, sportColor, type Sport } from '../lib/constants'
import { addDays, formatDay, localDay, parseDay } from '../lib/dates'
import type { ClimbStats, GolfStats, GymStats, Stats } from '../lib/stats'
import { api } from './client'
import { LineChart, Scatter } from './LineChart'
import s from './workout.module.css'

// Taller charts on a computer screen.
function useChartHeight(): number {
  const [h, setH] = useState(200)
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 860px)')
    const set = () => setH(mq.matches ? 280 : 200)
    set()
    mq.addEventListener('change', set)
    return () => mq.removeEventListener('change', set)
  }, [])
  return h
}

const RANGES = [
  { days: 28, label: '4周' },
  { days: 91, label: '3个月' },
  { days: 365, label: '1年' },
]

const num = (v: number | null | undefined, digits = 0) =>
  v === null || v === undefined ? '–' : v.toLocaleString('zh-CN', { maximumFractionDigits: digits })

function Tile({ label, value, unit, sub }: { label: string; value: string; unit?: string; sub?: string }) {
  return (
    <div className={s.tile}>
      <small>{label}</small>
      <b>
        {value}
        {unit && value !== '–' && <span> {unit}</span>}
      </b>
      {sub && <small className={s.tileSub}>{sub}</small>}
    </div>
  )
}

export function ProgressPage() {
  const [sport, setSport] = useState<Sport>('gym')
  const [range, setRange] = useState(91)
  const [items, setItems] = useState<Partial<Record<Sport, string | null>>>({})
  const [stats, setStats] = useState<Stats | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const today = localDay()
  const item = items[sport] ?? null

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    api
      .stats({ sport, from: addDays(today, -(range - 1)), to: today, today, item })
      .then((res) => {
        if (!cancelled) setStats(res)
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [sport, range, item, today])

  const current = stats && stats.sport === sport ? stats : null

  return (
    <div className={s.progressPage}>
      <div className={s.pageHead}>
        <h1 className={s.h1}>进度</h1>
      </div>
      <div className={s.seg} role="tablist">
        {SPORTS.map((sp) => (
          <button
            key={sp.id}
            type="button"
            role="tab"
            aria-selected={sport === sp.id}
            className={sport === sp.id ? s.segOn : ''}
            style={{ '--c': sp.color } as CSSProperties}
            onClick={() => setSport(sp.id)}
          >
            {sp.name}
          </button>
        ))}
      </div>

      <div className={s.progressBar}>
        {current && current.sport !== 'climb' && current.items.length > 0 ? (
          <select
            className={`${s.select} ${s.itemSelect}`}
            aria-label={sport === 'gym' ? '动作' : '球杆'}
            value={current.item ?? ''}
            onChange={(e) => setItems({ ...items, [sport]: e.target.value })}
          >
            {current.items.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        ) : (
          <span className={s.itemTitle}>{sport === 'climb' ? '抱石' : ''}</span>
        )}
        <div className={s.ranges}>
          {RANGES.map((r) => (
            <button key={r.days} type="button" className={range === r.days ? s.rangeOn : ''} onClick={() => setRange(r.days)}>
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {error && <p className={s.err}>没读出来：{error}</p>}
      {!current && loading && <div className={s.skeleton} />}
      {current && (
        <div className={`${s.progressBody} ${loading ? s.dim : ''}`}>
          {current.sport === 'gym' && <GymView stats={current} />}
          {current.sport === 'golf' && <GolfView stats={current} />}
          {current.sport === 'climb' && <ClimbView stats={current} />}
        </div>
      )}
    </div>
  )
}

function Empty({ text }: { text: string }) {
  return (
    <div className={s.empty}>
      <p>{text}</p>
      <Link href="/apps/workout" className={s.linkBtn}>
        去记录一条
      </Link>
    </div>
  )
}

function GymView({ stats }: { stats: GymStats }) {
  const height = useChartHeight()
  const [metric, setMetric] = useState<'max' | 'e1rm' | 'volume'>('max')
  const color = sportColor('gym')
  if (!stats.item) return <Empty text="这段时间还没有健身记录。" />
  const series = metric === 'max' ? stats.maxWeight : metric === 'e1rm' ? stats.e1rm : stats.weeklyVolume
  return (
    <>
      <div className={s.chartCard}>
        <div className={s.metricTabs}>
          {(
            [
              ['max', `最大重量 (${stats.unit})`],
              ['e1rm', `估算 1RM (${stats.unit})`],
              ['volume', `每周总量 (${stats.unit})`],
            ] as const
          ).map(([k, label]) => (
            <button key={k} type="button" className={metric === k ? s.metricOn : ''} onClick={() => setMetric(k)}>
              {label}
            </button>
          ))}
        </div>
        <LineChart points={series} color={color} height={height} format={(v) => num(v, metric === 'volume' ? 0 : 1)} xLabel={metric === 'volume' ? (x) => `${formatDay(x, false)}周` : undefined} />
      </div>
      <div className={s.side}>
        <div className={s.tiles}>
          <Tile label="最大重量" value={num(stats.tiles.maxWeight, 1)} unit={stats.unit} />
          <Tile label="估算 1RM" value={num(stats.tiles.e1rm, 1)} unit={stats.unit} />
          <Tile label="本周总量" value={num(stats.tiles.weekVolume)} unit={stats.unit} />
        </div>
        <h3 className={s.listTitle}>最近</h3>
        <div className={s.recent}>
          {[...stats.sessions]
            .reverse()
            .slice(0, 8)
            .map((session) => (
              <div key={session.date} className={s.recentRow}>
                <span className={s.muted}>{formatDay(session.date, false)}</span>
                <span>{session.sets.map((x) => `${x.weight ?? '自重'}×${x.reps ?? '?'}`).join(', ')}</span>
              </div>
            ))}
        </div>
        <p className={s.hint}>估算 1RM 用 Epley 公式，只算 12 次以内的组。</p>
      </div>
    </>
  )
}

function GolfView({ stats }: { stats: GolfStats }) {
  const height = useChartHeight()
  const color = sportColor('golf')
  if (!stats.item && stats.rounds.length === 0) return <Empty text="这段时间还没有高尔夫记录。" />
  const u = stats.unit
  return (
    <>
      <div className={s.chartCard}>
        {stats.item ? (
          <>
            <div className={s.hero}>
              <small>{stats.item}平均 carry</small>
              <b>
                {num(stats.sessions.at(-1)?.avgCarry, 0)}
                <span> {u}</span>
                {stats.tiles.lastChange !== null && stats.tiles.lastChange !== 0 && (
                  <em className={stats.tiles.lastChange > 0 ? s.up : s.down}>
                    {stats.tiles.lastChange > 0 ? '↑' : '↓'}
                    {Math.abs(stats.tiles.lastChange)} 比上次
                  </em>
                )}
              </b>
            </div>
            <LineChart points={stats.avgCarry} color={color} height={height} format={(v) => num(v, 0)} />
          </>
        ) : (
          <div className={s.hero}>
            <small>下场成绩</small>
          </div>
        )}
        {stats.rounds.length > 0 && (
          <>
            <h3 className={s.listTitle}>下场杆数</h3>
            <LineChart points={stats.rounds.map((r) => ({ x: r.date, y: r.score }))} color="#7ee0c8" height={160} format={(v) => num(v)} />
          </>
        )}
      </div>
      <div className={s.side}>
        {stats.item && (
          <div className={s.tiles}>
            <Tile label="平均 carry" value={num(stats.tiles.avgCarry, 0)} unit={u} />
            <Tile label="最远" value={num(stats.tiles.maxCarry, 0)} unit={u} />
            <Tile label="左右散布" value={stats.tiles.spread === null ? '–' : `±${num(stats.tiles.spread, 0)}`} unit={u} />
          </div>
        )}
        <div className={s.golfSide}>
          {stats.scatter.length >= 3 && (
            <figure className={s.scatter}>
              <Scatter points={stats.scatter} color={color} unit={u} />
              <figcaption className={s.muted}>{stats.item} 落点</figcaption>
            </figure>
          )}
          {stats.clubs.length > 0 && (
            <div className={s.clubTable}>
              {stats.clubs.map((c) => (
                <div key={c.club} className={`${s.recentRow} ${c.club === stats.item ? s.rowOn : ''}`}>
                  <span>{c.club}</span>
                  <span>
                    {c.avgCarry} {u} <small className={s.muted}>· {c.shots} 球</small>
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  )
}

function ClimbView({ stats }: { stats: ClimbStats }) {
  const height = useChartHeight()
  const color = sportColor('climb')
  if (stats.sessions.length === 0) return <Empty text="这段时间还没有抱石记录。" />
  return (
    <>
      <div className={s.chartCard}>
        <div className={s.hero}>
          <small>每周完成的最高难度</small>
        </div>
        <LineChart
          points={stats.weeklyTop}
          color={color}
          height={height}
          step
          format={(v) => (v < 0 ? 'VB' : `V${Math.round(v)}`)}
          xLabel={(x) => {
            const d = parseDay(x)
            return `${d.getMonth() + 1}/${d.getDate()}周`
          }}
        />
      </div>
      <div className={s.side}>
        <div className={s.tiles}>
          <Tile label="最高完成" value={stats.tiles.topSent ?? '–'} />
          <Tile label="本周完成" value={num(stats.tiles.weekSends)} unit="条" />
          <Tile label="平均尝试" value={num(stats.tiles.avgAttempts, 1)} unit="次" />
        </div>
        <h3 className={s.listTitle}>最近</h3>
        <div className={s.recent}>
          {[...stats.sessions]
            .reverse()
            .slice(0, 8)
            .map((x) => (
              <div key={x.date} className={s.recentRow}>
                <span className={s.muted}>{formatDay(x.date, false)}</span>
                <span>
                  {x.problems} 条 · 完成 {x.sends}
                  {x.topSent ? ` · 最高 ${x.topSent}` : ''}
                </span>
              </div>
            ))}
        </div>
      </div>
    </>
  )
}
