'use client'

import Link from 'next/link'
import { useEffect, useState, type CSSProperties } from 'react'
import { ANGLES, ANGLE_NAMES, SPORTS, sportColor, type Angle, type Sport } from '../lib/constants'
import { addDays, formatDay, localDay, parseDay } from '../lib/dates'
import type { ClimbStats, GolfStats, GymStats, SkiStats, Stats } from '../lib/stats'
import type { NextPlan } from '../lib/next'
import { api, cached } from './client'
import { WeightCard } from './Body'
import { Dispersion, LineChart } from './LineChart'
import { NextBox } from './LivePage'
import { SportDetails } from './SportDetails'
import { GoalsCard } from './GoalsCard'
import { formatMinutes } from './format'
import { LevelBar, skiTitle } from './SkiEditor'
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
  const today = localDay()
  const item = items[sport] ?? null
  const query = { sport, from: addDays(today, -(range - 1)), to: today, today, item }
  const [stats, setStats] = useState<Stats | null>(() => cached.stats(query) ?? null)
  const [loading, setLoading] = useState(() => !cached.stats(query))
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    const q = { sport, from: addDays(today, -(range - 1)), to: today, today, item }
    // a view read before shows at once; the refresh happens quietly
    const hit = cached.stats(q)
    if (hit) setStats(hit)
    setLoading(!hit)
    setError(null)
    api
      .stats(q)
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
        <div style={{display:'flex',justifyContent:'space-between',alignItems:'center'}}>
          <h1 className={s.h1}>进度</h1>
          <SportDetails key={sport} sport={sport} initial={current && 'item' in current ? current.item??'' : ''}/>
        </div>
      </div>
      <GoalsCard />
      <WeightCard />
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
        {current && 'items' in current && current.items.length > 0 ? (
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
          <span className={s.itemTitle}>{sport === 'climb' ? '抱石' : sport === 'ski' ? '滑雪' : ''}</span>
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
          {current.sport === 'ski' && <SkiView stats={current} />}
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
        <NextForItem item={stats.item} />
        <p className={s.hint}>估算 1RM 用 Epley 公式，只算 12 次以内的组。</p>
      </div>
    </>
  )
}

// What to try next time on this exercise, from the last sessions.
function NextForItem({ item }: { item: string }) {
  const [plan, setPlan] = useState<NextPlan | 'loading' | 'error'>(() => cached.next(item, localDay()) ?? 'loading')
  useEffect(() => {
    let cancelled = false
    setPlan(cached.next(item, localDay()) ?? 'loading')
    api
      .next(item, localDay())
      .then((res) => {
        if (!cancelled) setPlan(res)
      })
      .catch(() => {
        if (!cancelled) setPlan('error')
      })
    return () => {
      cancelled = true
    }
  }, [item])
  return (
    <>
      <h3 className={s.listTitle}>下次练</h3>
      <NextBox plan={plan} />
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
            <Tile label={stats.sideFrom === 'curve' ? '左右散布（按弯曲）' : '左右散布'} value={stats.tiles.spread === null ? '–' : `±${num(stats.tiles.spread, 0)}`} unit={u} />
          </div>
        )}
      </div>
      {stats.dispersion.length > 0 && (
        <div className={`${s.chartCard} ${s.wide}`}>
          <h3 className={s.listTitle} style={{ margin: '0 2px 10px' }}>
            落点分布
          </h3>
          <Dispersion key={stats.dispersion.map((c) => c.club).join()} clubs={stats.dispersion} unit={u} initial={stats.item} />
        </div>
      )}
      {stats.clubs.length > 0 && <GapChart stats={stats} />}
    </>
  )
}

// The bag's distance chart: for each club, where the middle half of the shots
// landed, the average, and how far it is from the next shorter club.
function GapChart({ stats }: { stats: GolfStats }) {
  const u = stats.unit
  const max = Math.max(...stats.clubs.map((c) => c.high)) * 1.05
  const tight = u === 'm' ? 6 : 7
  const wide = u === 'm' ? 18 : 20
  const pct = (v: number) => `${Math.max(0, Math.min(100, (v / max) * 100))}%`
  return (
    <div className={`${s.chartCard} ${s.wide}`}>
      <div className={s.hero}>
        <small>球杆距离表 · 平均 carry，色条是中间一半的球</small>
      </div>
      <div className={s.gapList}>
        {stats.clubs.map((c) => (
          <div key={c.club} className={`${s.gapRow} ${c.club === stats.item ? s.rowOn : ''}`}>
            <span className={s.gapClub}>{c.club}</span>
            <div className={s.gapTrack}>
              <span className={s.gapBand} style={{ left: pct(c.low), width: `calc(${pct(c.high)} - ${pct(c.low)})` }} />
              <span className={s.gapDot} style={{ left: pct(c.avgCarry) }} />
            </div>
            <span className={s.gapNum}>
              {c.avgCarry} <small className={s.muted}>{u}</small>
            </span>
            <span className={`${s.gapDiff} ${c.gap !== null && (c.gap < tight || c.gap > wide) ? s.gapWarn : ''}`}>
              {c.gap === null ? '' : `差 ${c.gap}`}
            </span>
          </div>
        ))}
      </div>
      <p className={s.hint}>
        “差”是和下一支短杆的平均距离差，小于 {tight} 或大于 {wide} {u} 标黄。少于 5 球的杆数字还不太稳。
      </p>
    </div>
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
            .slice(0, 6)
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
      {stats.grades.length > 0 && <GradeTable stats={stats} />}
    </>
  )
}

function SkiView({ stats }: { stats: SkiStats }) {
  const height = useChartHeight()
  if (stats.days.length === 0) return <Empty text="这段时间还没有滑雪记录。" />
  const { total } = stats
  const counted = stats.days.filter((d) => d.runs !== null)
  const time = formatMinutes(total.minutes)
  return (
    <>
      <div className={s.chartCard}>
        <div className={s.hero}>
          <small>每个滑雪日几趟</small>
        </div>
        <LineChart points={counted.map((d) => ({ x: d.date, y: d.runs! }))} color={sportColor('ski')} height={height} format={(v) => num(v)} />
        <LevelBar ski={total} />
      </div>
      <div className={s.side}>
        <div className={s.tiles}>
          <Tile label="滑了" value={num(total.days)} unit="天" sub={stats.week.days ? `本周 ${stats.week.days} 天` : undefined} />
          <Tile label="一共" value={num(total.runs)} unit="趟" sub={counted.length ? `平均 ${num((total.runs ?? 0) / counted.length, 1)} 趟` : undefined} />
          <Tile label="落差" value={num(total.vertical)} unit="英尺" />
        </div>
        <h3 className={s.listTitle}>最近{time ? ` · 一共 ${time}` : ''}</h3>
        <div className={s.recent}>
          {[...stats.days]
            .reverse()
            .slice(0, 8)
            .map((d) => (
              <div key={d.date} className={s.recentRow}>
                <span className={s.muted}>{formatDay(d.date, false)}</span>
                <span>{[skiTitle({ area: null, vertical: null, levels: d.levels, runs: d.runs }, d.minutes), d.area].filter(Boolean).join(' · ')}</span>
              </div>
            ))}
        </div>
        <p className={s.hint}>一天算一次。滑雪 app、手表和这里记的是同一份，趟数不会重复加。</p>
      </div>
    </>
  )
}

// Tries and sends per grade, split by wall angle, hardest first.
function GradeTable({ stats }: { stats: ClimbStats }) {
  const used: (Angle | 'none')[] = [...ANGLES, 'none' as const].filter((a) => stats.grades.some((g) => g.angles[a]))
  const name = (a: Angle | 'none') => (a === 'none' ? '没记' : ANGLE_NAMES[a])
  return (
    <div className={`${s.chartCard} ${s.wide}`}>
      <div className={s.hero}>
        <small>难度分布 · 完成/尝试</small>
      </div>
      <div className={s.gradeScroll}>
        <table className={s.gradeTable}>
          <thead>
            <tr>
              <th>难度</th>
              <th>完成率</th>
              {used.length > 1 && used.map((a) => <th key={a}>{name(a)}</th>)}
              <th>平均尝试</th>
            </tr>
          </thead>
          <tbody>
            {stats.grades.map((g) => (
              <tr key={g.grade}>
                <td className={s.gradeName}>{g.grade}</td>
                <td>
                  <div className={s.rateCell}>
                    <span className={s.rateBar}>
                      <i style={{ width: `${(g.sent / g.tried) * 100}%` }} />
                    </span>
                    {g.sent}/{g.tried}
                  </div>
                </td>
                {used.length > 1 &&
                  used.map((a) => {
                    const cell = g.angles[a]
                    return (
                      <td key={a} className={cell ? (cell.sent === 0 ? s.cellZero : '') : s.muted}>
                        {cell ? `${cell.sent}/${cell.tried}` : '–'}
                      </td>
                    )
                  })}
                <td>{g.attempts > 0 ? (g.attempts / g.tried).toFixed(1) : '–'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={s.hint}>一条线算一次尝试记录；同一难度在不同墙角度上的完成情况，能看出卡在哪类线上。</p>
    </div>
  )
}
