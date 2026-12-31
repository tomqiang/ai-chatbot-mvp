'use client'

import Link from 'next/link'
import { useState } from 'react'
import type { Sport } from '../lib/constants'
import { localDay } from '../lib/dates'
import type { Entry, Settings } from '../lib/schema'
import { gymStats } from '../lib/stats'
import { golfVisits } from '../lib/compare'
import type { projects } from '../lib/training'
import type { RecordMap } from '../lib/records'
import { Coach } from './Today'
import { LineChart } from './LineChart'
import { Sheet, useView } from './Tools'
import { useSettings } from './SettingsContext'
import s from './tools.module.css'

function History({
  entries,
  records,
  settings,
  initial,
}: {
  entries: Entry[]
  records: RecordMap
  settings: Settings
  initial: string
}) {
  const [name, setName] = useState(initial)
  const stats = gymStats(entries, settings, name, localDay())
  const sessions = stats.sessions
  if (!sessions.length) return <p>记下第一组后，这里会显示完整趋势和个人纪录。</p>
  const points = stats.maxWeight.length
    ? stats.maxWeight
    : sessions.map((day) => ({ x: day.date, y: Math.max(0, ...day.sets.map((set) => set.reps ?? 0)) }))
  const hits = entries.flatMap((e) =>
    e.sport === 'gym' && e.gym.exercise === stats.item ? (records[e.id] ?? []).map((h) => ({ ...h, date: e.date })) : []
  )
  return (
    <>
      <select aria-label="所有动作" value={stats.item ?? ''} onChange={(e) => setName(e.target.value)}>
        {stats.items.map((n) => (
          <option key={n}>{n}</option>
        ))}
      </select>
      <div className={s.block}>
        <span className={s.dim}>
          从 {sessions[0].date} 开始 · {sessions.length} 天 · {hits.length} 次新纪录
        </span>
        <h3>{stats.maxWeight.length ? '最大重量 · ' + stats.tiles.maxWeight + ' ' + stats.unit : '单组最多次数'}</h3>
        <LineChart points={points} color="#ffab73" height={165} />
      </div>
      {hits.length > 0 && (
        <details>
          <summary>个人纪录</summary>
          {[...hits].reverse().map((h, i) => (
            <p key={i}>
              {h.date} · {h.label} · {h.value}
            </p>
          ))}
        </details>
      )}
      <strong>全部训练</strong>
      {[...sessions].reverse().map((day) => (
        <div key={day.date} className={s.block}>
          <div className={s.between}>
            <b>{day.date}</b>
            <span className={s.dim}>
              {day.sets.length} 组 · 总量 {Math.round(day.volume)} {stats.unit}
            </span>
          </div>
          <p className={s.dim}>
            {day.sets.map((x) => (x.weight == null ? '自重' : x.weight + ' ' + stats.unit) + ' × ' + (x.reps ?? '?')).join('，')}
          </p>
        </div>
      ))}
    </>
  )
}

function Compare({ entries, settings, initial }: { entries: Entry[]; settings: Settings; initial: string }) {
  const names = [
    ...new Set(
      entries.flatMap((e) =>
        e.sport === 'golf' && e.golf.mode === 'range' && e.golf.shots.some((x) => x.carry != null) ? [e.golf.club] : []
      )
    ),
  ]
  const [name, setName] = useState<string>(names.find((n) => n === initial) ?? names[0] ?? '')
  const [pair, setPair] = useState([1, 0])
  const unit = settings.distanceUnit
  const visits = golfVisits(entries, name, unit)
  if (!names.length) return <p>先记下同一支杆两次练习的逐球 carry，就能比较距离和稳定性。</p>
  const select = (
    <select
      aria-label="对比球杆"
      value={name}
      onChange={(e) => {
        setName(e.target.value)
        setPair([1, 0])
      }}
    >
      {names.map((n) => (
        <option key={n}>{n}</option>
      ))}
    </select>
  )
  if (visits.length < 2)
    return (
      <>
        {select}
        <p>这支杆还差一次有 carry 数据的练习。</p>
      </>
    )
  const both = pair.map((i) => visits[i])
  const colors = ['#b59fff', '#75e6cd']
  const points = both.flatMap((v) => v.shots)
  const low = Math.floor(Math.min(...points.map((x) => x.carry)) / 10) * 10 - 5
  const high = Math.ceil(Math.max(...points.map((x) => x.carry)) / 10) * 10 + 5
  const side = Math.max(10, Math.ceil(Math.max(...points.map((x) => Math.abs(x.side ?? 0))) / 5) * 5)
  const delta = (a: number, b: number) => {
    const d = Number((b - a).toFixed(1))
    return !d ? '不变' : (d > 0 ? '增加 ' : '减少 ') + Math.abs(d) + ' ' + unit
  }
  return (
    <>
      {select}
      <div className={s.pair}>
        {both.map((v, i) => (
          <div key={i} className={s.stack}>
            <select
              aria-label={'场次 ' + (i + 1)}
              value={pair[i]}
              style={{ color: colors[i] }}
              onChange={(e) => {
                const n = Number(e.target.value)
                setPair(n === pair[1 - i] ? [pair[1], pair[0]] : pair.map((x, j) => (i === j ? n : x)))
              }}
            >
              {visits.map((o, n) => (
                <option key={o.key} value={n}>
                  {o.date.slice(2).replaceAll('-', '/')}{' '}
                  {visits.some((v) => v.key !== o.key && v.date === o.date) ? ' #' + (n + 1) : ''}
                </option>
              ))}
            </select>
            <b style={{ color: colors[i] }}>
              {v.median} {unit} · {v.shots.length} 球
            </b>
            <span className={s.dim}>
              {new Date(v.time).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })} · 标准差{' '}
              {v.spread == null ? '—' : v.spread + ' ' + unit}
            </span>
          </div>
        ))}
      </div>
      <p>
        第二场的 carry 中位数 {delta(both[0].median, both[1].median)}
        {both[0].spread !== null && both[1].spread !== null ? '，标准差 ' + delta(both[0].spread, both[1].spread) : ''}。
      </p>
      <p className={s.dim}>标准差越小，距离越稳定。每场至少需要两球。</p>
      {points.some((x) => x.side != null) ? (
        <div className={s.block}>
          <strong>落点对比 · {unit}</strong>
          <svg role="img" aria-label="两场练习的左右偏移与飞行距离" width="100%" viewBox="0 0 320 260">
            {[0, 0.5, 1].map((r) => (
              <g key={r}>
                <line x1="38" x2="305" y1={16 + 208 * r} y2={16 + 208 * r} stroke="#ffffff25" />
                <text x="3" y={21 + 208 * r} fill="#adb5c6" fontSize="12">
                  {high - (high - low) * r}
                </text>
              </g>
            ))}
            <line x1="172" x2="172" y1="14" y2="224" stroke="#ffffff55" strokeDasharray="5 4" />
            {both.map((v, i) =>
              v.shots.map((p, j) =>
                p.side === null ? null : (
                  <circle
                    key={i + '-' + j}
                    cx={172 + (125 * p.side) / side}
                    cy={16 + (208 * (high - p.carry)) / (high - low)}
                    r={i === 0 ? 5 : 3}
                    fill={p.estimated ? 'none' : colors[i]}
                    stroke={colors[i]}
                    opacity=".8"
                  />
                )
              )
            )}
            <text x="38" y="247" fill="#adb5c6" fontSize="12">
              左 {side}
            </text>
            <text x="300" textAnchor="end" y="247" fill="#adb5c6" fontSize="12">
              右 {side}
            </text>
          </svg>
          <p className={s.dim}>实心为实测，空心由弯曲量估算。缺少横向数据的球只参与距离统计。</p>
        </div>
      ) : (
        <p className={s.dim}>没有左右偏移或弯曲数据，只比较距离。</p>
      )}
    </>
  )
}

function Projects() {
  const { data, status } = useView<ReturnType<typeof projects>>('projects')
  return (
    <>
      {status}
      <p className={s.dim}>在抱石记录里给路线起名。同一馆、同名的路线会放在一起。旧照片也可以通过修改记录加入。</p>
      {data?.map((item) => (
        <details key={JSON.stringify([item.gym, item.name])} className={s.block}>
          <summary>
            <b>{item.name}</b> · {item.gym}
            <p className={s.dim}>
              {new Set(item.visits.map((v) => v.date)).size} 天 · 已记 {item.attempts} 次尝试 ·{' '}
              <span className={s.good}>{item.first ? '首次完成 ' + item.first : '进行中'}</span>
            </p>
          </summary>
          {[...item.visits].reverse().map((v, i) => (
            <div key={i} className={s.stack}>
              <p>
                {v.date} · {v.label === '?' ? '难度未记' : v.label} · {v.attempts == null ? '次数未记' : v.attempts + ' 次'} ·{' '}
                {v.sent ? '完成' : v.sent === false ? '未完成' : '结果未记'}
              </p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {v.photo && (
                <img
                  loading="lazy"
                  className={s.photo}
                  src={'/api/workout/photo/' + encodeURIComponent(v.photo)}
                  alt={item.name + ' 路线照片'}
                />
              )}
            </div>
          ))}
        </details>
      ))}
      {data?.length === 0 && <p>还没有命名的路线。</p>}
    </>
  )
}

function AllTime({ gym, initial }: { gym: boolean; initial: string }) {
  const { settings } = useSettings()
  const { data, status } = useView<{ entries: Entry[]; records: RecordMap }>('all')
  if (!data) return status
  return gym ? (
    <History {...data} settings={settings} initial={initial} />
  ) : (
    <Compare entries={data.entries} settings={settings} initial={initial} />
  )
}

export function SportDetails({ sport, initial }: { sport: Sport; initial: string }) {
  const [open, setOpen] = useState(false)
  const [coach, setCoach] = useState(false)
  const title = { gym: '动作档案', golf: '场次对比', climb: '抱石项目', ski: '雪季总结' }[sport]
  return (
    <div className={s.tools}>
      {sport === 'ski' ? <Link href="/apps/ski/season">{title}</Link> : <button onClick={() => setOpen(true)}>{title}</button>}
      <button onClick={() => setCoach(true)}>AI 教练</button>
      {coach && <Coach close={() => setCoach(false)} />}
      {open && (
        <Sheet title={title} close={() => setOpen(false)}>
          {sport === 'climb' ? <Projects /> : <AllTime gym={sport === 'gym'} initial={initial} />}
        </Sheet>
      )}
    </div>
  )
}
