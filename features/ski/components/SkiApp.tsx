'use client'

import { accountKey, accountFetch } from '@/shared/lib/accountClient'
import { ask } from '@/shared/ui/ask'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Conditions } from '../lib/conditions'
import {
  AREAS,
  peakName,
  HOURS_READ_ON,
  LINKS,
  PASS_NAME,
  PASS_PRICE,
  SEASON_END,
  SEASON_START,
  STATUS_LABEL,
  addDays,
  departureTip,
  forecastForDate,
  mapsLink,
  nowInSeattle,
  planDay,
  todayInSeattle,
  weekday,
  type AreaId,
  type DayPlan,
} from '../lib/pass'
import { rankWeek } from '../lib/rank'
import styles from './Ski.module.css'

interface SkiDay {
  date: string
  note: string
  area?: AreaId | null
  minutes?: number | null
  workoutId?: string
  owed?: boolean
  gone?: boolean
}
interface SkiLog {
  days: SkiDay[]
  settings: { passPrice: number; origin: string }
  drops?: string[]
  workoutError?: string
}

// 滑了多久的选项（分钟）。
const DURATIONS = [60, 120, 180, 240, 300, 360, 420]

function hoursText(minutes: number) {
  const h = minutes / 60
  return `${Number.isInteger(h) ? h : h.toFixed(1)} 小时`
}

// 四驱结论用哪种颜色：绿、黄、橙、红。
const CAR_TONE = { go: 'ok', tires: 'traction', carry: 'traction', chains: 'chains', closed: 'closed' } as const

const WEEK = ['一', '二', '三', '四', '五', '六', '日']
const WEEK_FULL = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

const GEAR = ['雪票 / 手机', '雪板和雪鞋', '头盔', '雪镜（+阴天镜片）', '手套', '保暖层和雪服', '护脸 / 围脖', '零食和水', '雪链（车里）', '充电宝']

function fcTemp(p: { temp: number | null; unit: string }) {
  if (p.temp === null) return '—'
  return p.unit === 'F' ? `${Math.round(((p.temp - 32) * 5) / 9)}°C` : `${p.temp}°${p.unit}`
}

function toMin(t: string) {
  const [h, m] = t.split(':').map(Number)
  return h * 60 + m
}

// 9:00 到 21:00 的时间条：灰色是雪票不能用，绿色是能滑，竖线是现在。
function Timeline({ plan, now }: { plan: DayPlan; now: string }) {
  const start = 9 * 60
  const end = 21 * 60
  const pct = (t: string) => `${((Math.min(end, Math.max(start, toMin(t))) - start) / (end - start)) * 100}%`
  return (
    <div className={styles.timeline}>
      <div className={styles.track}>
        {plan.peak && <i className={styles.blocked} style={{ left: 0, width: pct('15:00') }} />}
        <i className={styles.open} style={{ left: pct(plan.from), width: `calc(${pct(plan.until)} - ${pct(plan.from)})` }} />
        {now && toMin(now) >= start && toMin(now) <= end && <i className={styles.now} style={{ left: pct(now) }} />}
      </div>
      <div className={styles.ticks}>
        <span>9:00</span>
        <span>15:00</span>
        <span>21:00</span>
      </div>
    </div>
  )
}

function shortDate(date: string) {
  const [, m, d] = date.split('-').map(Number)
  return `${m}/${d}`
}

function dayLabel(date: string) {
  const [, m, d] = date.split('-').map(Number)
  return `${m}月${d}日 ${WEEK_FULL[weekday(date)]}`
}

function loadGear(): string[] {
  try {
    return JSON.parse(localStorage.getItem(accountKey('ski-gear')) || '[]')
  } catch {
    return []
  }
}

export function SkiApp() {
  const [today, setToday] = useState(() => todayInSeattle())
  const [selected, setSelected] = useState(today)
  const [cond, setCond] = useState<Conditions | null>(null)
  const [condError, setCondError] = useState('')
  const [log, setLog] = useState<SkiLog | null>(null)
  const [logError, setLogError] = useState('')
  const [saving, setSaving] = useState(false)
  const [note, setNote] = useState('')
  const [area, setArea] = useState<AreaId | null>(null)
  const [minutes, setMinutes] = useState<number | null>(null)
  const [editing, setEditing] = useState(false)
  const [gear, setGear] = useState<string[]>([])
  const [showSettings, setShowSettings] = useState(false)
  const [priceInput, setPriceInput] = useState('')
  const [originInput, setOriginInput] = useState('')

  const [ready, setReady] = useState(false)
  const [, setTick] = useState(0)

  // 页面是预先生成的，日期必须在手机上重新算一次，所以等挂载后再显示。
  useEffect(() => {
    const t0 = todayInSeattle()
    setToday(t0)
    // 运动教练里点一天滑雪会带着日期过来
    const asked = new URLSearchParams(window.location.search).get('day') ?? ''
    setSelected(/^\d{4}-\d{2}-\d{2}$/.test(asked) ? asked : t0)
    setReady(true)
    setGear(loadGear())
    const t = setInterval(() => {
      const next = todayInSeattle()
      setToday((prev) => {
        // 跨午夜：选中的是昨天（旧今天）就跟到新今天；用户选了别的日期不动。
        if (next !== prev) setSelected((sel) => (sel === prev ? next : sel))
        return next
      })
      setTick((n) => n + 1)
    }, 60_000)
    return () => clearInterval(t)
  }, [])

  const loadedAt = useRef(0)
  const condSeq = useRef(0)
  const loadConditions = useCallback(async () => {
    const seq = ++condSeq.current
    loadedAt.current = Date.now()
    setCondError('')
    try {
      const res = await accountFetch('/api/ski/conditions', { cache: 'no-store' })
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `HTTP ${res.status}`)
      const data = await res.json()
      if (seq === condSeq.current) setCond(data)
    } catch (error) {
      if (seq === condSeq.current) setCondError(error instanceof Error ? error.message : String(error))
    }
  }, [])


  // 页面在后台放久了，切回来时重新抓一次，不让旧路况一直挂着。
  useEffect(() => {
    const onReturn = () => {
      if (document.visibilityState === 'visible' && Date.now() - loadedAt.current > 5 * 60_000) loadConditions()
    }
    document.addEventListener('visibilitychange', onReturn)
    return () => document.removeEventListener('visibilitychange', onReturn)
  }, [loadConditions])

  const change = useCallback(async (body: Record<string, unknown>) => {
    setSaving(true)
    setLogError('')
    try {
      const res = await accountFetch('/api/ski/log', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
      setLog(data)
      return true
    } catch (error) {
      setLogError(error instanceof Error ? error.message : String(error))
      return false
    } finally {
      setSaving(false)
    }
  }, [])

  useEffect(() => {
    loadConditions()
    accountFetch('/api/ski/log', { cache: 'no-store' })
      .then(async (res) => {
        const data: SkiLog & { error?: string } = await res.json()
        if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
        setLog(data)
        // 上次没写进健身记录的，打开时自动补一次
        if (data.drops?.length || data.days.some((d) => d.owed)) void change({ action: 'sync' })
      })
      .catch((error) => setLogError(error instanceof Error ? error.message : String(error)))
  }, [loadConditions, change])

  const plan = useMemo(() => planDay(selected), [selected])
  const skiable = plan.status === 'full' || plan.status === 'after3'
  const loggedSet = useMemo(() => new Set(log?.days.map((d) => d.date) ?? []), [log])
  const selectedLog = log?.days.find((d) => d.date === selected)
  const price = log?.settings.passPrice ?? PASS_PRICE
  const origin = log?.settings.origin ?? 'Seattle, WA'

  useEffect(() => {
    setNote(selectedLog?.note ?? '')
    setArea(selectedLog?.area ?? null)
    setMinutes(selectedLog?.minutes ?? null)
    setEditing(false)
  }, [selected, selectedLog?.note, selectedLog?.area, selectedLog?.minutes])

  // 西雅图现在几点；每分钟的 tick 会让页面重画，排名和时间条跟着更新。
  const now = nowInSeattle()

  // 未来 7 天排名：能去的按分数排前面，去不了的放最后。
  const ranked = useMemo(() => {
    const days = cond?.snow.ok ? cond.snow.days.map((d) => ({ date: d.date, snowCm: d.snowCm, maxC: d.maxC })) : []
    const m = cond?.measured?.ok ? cond.measured.new24Cm : null
    return rankWeek(today, now, days, m).sort((a, b) => b.score - a.score || a.date.localeCompare(b.date))
  }, [today, now, cond])
  const best = ranked.find((r) => r.score >= 0)

  // 日期条：今天起 14 天。
  const strip = useMemo(() => Array.from({ length: 14 }, (_, i) => addDays(today, i)), [today])

  const stats = useMemo(() => {
    let full = 0
    let after3 = 0
    for (let d = today; d <= SEASON_END; d = addDays(d, 1)) {
      const p = planDay(d)
      if (p.status === 'full') full++
      else if (p.status === 'after3' && p.night) after3++
    }
    const skied = log?.days.filter((d) => d.date >= SEASON_START && d.date <= SEASON_END).length ?? 0
    return { full, after3, skied, perDay: skied ? Math.round(price / skied) : price }
  }, [today, log, price])

  const snow = cond?.snow.ok ? cond.snow : null
  const road = cond?.road.ok ? cond.road : null
  const forecast = cond?.forecast.ok ? cond.forecast : null
  const period = forecastForDate(forecast?.periods ?? [], selected)
  const roadTime = road && cond ? new Date(road.updated ?? cond.fetchedAt) : null
  const measured = cond?.measured?.ok ? cond.measured : null
  const maxSnow = Math.max(1, ...(snow?.days.map((d) => d.snowCm) ?? [1]))
  const lateToday = selected === today && plan.until && now >= plan.until

  const toggleGear = (item: string) => {
    const next = gear.includes(item) ? gear.filter((g) => g !== item) : [...gear, item]
    setGear(next)
    try {
      localStorage.setItem(accountKey('ski-gear'), JSON.stringify(next))
    } catch {}
  }

  if (!ready) {
    return (
      <div className={styles.page}>
        <section className={styles.hero}>
          <p className={styles.eyebrow}>THE SUMMIT · {PASS_NAME} 雪票</p>
          <p className={styles.verdict}>正在算今天…</p>
        </section>
      </div>
    )
  }

  return (
    <div className={styles.page}>
      {/* 一眼判断：选中的那天（默认今天） */}
      <section className={`${styles.hero} ${styles[plan.status]}`}>
        <p className={styles.eyebrow}>THE SUMMIT · {PASS_NAME} 雪票</p>
        <h1 className={styles.heroDate}>
          {selected === today ? '今天 · ' : selected === addDays(today, 1) ? '明天 · ' : ''}
          {dayLabel(selected)}
        </h1>
        <p className={styles.verdict}>
          {plan.status === 'closed' ? '雪场不营业' : plan.status === 'nopass' ? '雪票这天用不上' : plan.status === 'full' ? '雪票全天能用' : '雪票 15:00 起能用'}
        </p>
        {skiable && (
          <>
            <p className={styles.heroSub}>
              {plan.peak ? `${peakName(plan.date)}，雪票 9:00–15:00 不能用` : '非高峰日，雪票全天能用'} · 能滑 {plan.from}–{plan.until}，约 {plan.hours} 小时
              {lateToday ? '（今天已经关门了）' : ''}
            </p>
            <Timeline plan={plan} now={selected === today ? now : ''} />
          </>
        )}
        <p className={styles.heroTip}>{departureTip(plan)}</p>
        {skiable && (
          <a className={styles.heroCheck} href={LINKS.report} target="_blank" rel="noreferrer">
            <b>出门前先看雪场公告 ↗</b>
            <span>营业时间照官网日历（{shortDate(HOURS_READ_ON)} 读取）算，不知道当天停电、关缆车或少开区域。</span>
          </a>
        )}
      </section>

      {/* 四个小卡片 */}
      <section className={styles.tiles}>
        <div className={styles.tile}>
          <small>当前 · 24 小时新雪</small>
          <b>{measured ? `${measured.new24Cm} cm` : snow ? `${snow.past24Cm} cm` : cond ? '—' : '…'}</b>
          <em>
            {measured
              ? `48 小时 ${measured.new48Cm} cm · 积雪 ${measured.depthCm} cm`
              : snow
                ? `模型估计 · 48 小时 ${snow.past48Cm} cm`
                : '模型估计'}
          </em>
          {measured && <small>实测于 {measured.observedAt.slice(5)}</small>}
        </div>
        <div className={styles.tile}>
          <small>山口天气 · {shortDate(selected)}{period && (period.isDay ? ' 白天' : ' 夜间')}</small>
          <b>{period ? fcTemp(period) : cond || condError ? '—' : '…'}</b>
          <em>{period ? period.short : forecast ? '所选日期暂无预报' : cond || condError ? '预报暂时不可用' : '读取 NOAA 预报…'}</em>
        </div>
        <a className={`${styles.tile} ${road ? (styles['tile_' + CAR_TONE[road.myCar.level]] ?? '') : ''}`} href="#road">
          <small>当前路况 · I-90 · 四驱 Model Y</small>
          <b>{road ? road.myCar.title : cond ? '路况暂时拿不到' : '…'}</b>
          <em>{road ? `WSDOT：${road.summary} · 路面 ${road.road || '—'}` : 'WSDOT'}</em>
          {road && roadTime && (
            <small>
              {road.updated ? '更新于 ' : '查询于 '}
              {shortDate(todayInSeattle(roadTime))} {nowInSeattle(roadTime)}
            </small>
          )}
        </a>
        <a className={styles.tile} href={mapsLink(origin)} target="_blank" rel="noreferrer">
          <small>开车（{origin.split(',')[0]} 出发）</small>
          <b>平时约 1 小时</b>
          <em>点开看实时路况 ↗</em>
        </a>
      </section>

      {/* 各区域 */}
      <section className={styles.areaChips} aria-label="各区营业时间">
        <small>官网日历的时间（{shortDate(HOURS_READ_ON)} 读取），当天以雪场为准</small>
        {plan.areas.map((a) => (
          <span key={a.area.id} className={a.open ? styles.areaOn : ''}>
            {a.area.short} {a.open ? `${a.from === '09:00' ? '' : `${a.from} `}到 ${a.until}${a.night ? ' 夜场' : ''}` : '不开'}
          </span>
        ))}
      </section>

      {/* 日期条：今天起两周，另可选别的日子 */}
      <section className={styles.strip} aria-label="选日期">
        {strip.map((d) => {
          const p = planDay(d)
          const cls = [styles.stripDay, styles['bar_' + p.status], d === selected ? styles.sel : '']
          return (
            <button key={d} type="button" className={cls.join(' ')} onClick={() => setSelected(d)} aria-label={`${dayLabel(d)} ${STATUS_LABEL[p.status]}`}>
              <small>{d === today ? '今天' : WEEK_FULL[weekday(d)].slice(1)}</small>
              <b>{Number(d.slice(8))}</b>
              {loggedSet.has(d) && <i className={styles.logged} />}
            </button>
          )
        })}
      </section>
      <div className={styles.pickRow}>
        <div className={styles.legend}>
          <span><i className={styles.lgFull} />全天</span>
          <span><i className={styles.lgAfter} />15:00 后</span>
          <span><i className={styles.lgLogged} />滑过</span>
        </div>
        <label className={styles.pick}>
          其他日期
          <input
            type="date"
            className={styles.dateInput}
            min={SEASON_START}
            max={SEASON_END}
            value={selected}
            onChange={(e) => e.target.value && setSelected(e.target.value)}
          />
        </label>
      </div>

      {/* 未来 7 天哪天最值得去 */}
      {ranked.length > 0 && (
        <section className={styles.card}>
          <h2 className={styles.h2}>未来 7 天哪天最值得去</h2>
          {best ? (
            <p className={styles.big}>
              {best.date === today ? '今天' : best.date === addDays(today, 1) ? '明天' : dayLabel(best.date)}
              <span>{best.reasons.join('，')}</span>
            </p>
          ) : (
            <p className={styles.small}>这 7 天雪票都用不上。</p>
          )}
          <ol className={styles.rankList}>
            {ranked.map((r) => (
              <li key={r.date}>
                <button type="button" className={r.date === selected ? styles.rankOn : ''} onClick={() => setSelected(r.date)}>
                  <b>{r.date === today ? '今天' : `${WEEK_FULL[weekday(r.date)]} ${shortDate(r.date)}`}</b>
                  <span className={`${styles.rankTag} ${styles['bar_' + r.plan.status]}`}>{STATUS_LABEL[r.plan.status]}</span>
                  <small>{r.reasons.join('，') || '—'}</small>
                </button>
              </li>
            ))}
          </ol>
          <p className={styles.small}>按雪票能滑多久、新雪多少、人多不多和气温排；新雪用的是预报，今天用测站实测。</p>
        </section>
      )}

      {/* 记一笔：在哪个区、滑了多久，也同步进健身记录 */}
      {selected <= today && (skiable || selectedLog) && (
        <section className={styles.card}>
          {selectedLog && !editing ? (
            <div className={styles.logBox}>
              <p>
                ✓ {selected === today ? '今天' : '这天'}记过了
                {[
                  selectedLog.area ? AREAS.find((x) => x.id === selectedLog.area)?.short : '',
                  selectedLog.minutes ? hoursText(selectedLog.minutes) : '',
                  selectedLog.note,
                ]
                  .filter(Boolean)
                  .join(' · ')
                  .replace(/^/, '：')
                  .replace(/^：$/, '')}
                {selectedLog.owed ? (
                  <span className={styles.owed}>还没写进健身记录</span>
                ) : selectedLog.gone ? (
                  <span className={styles.owed}>健身记录里那条删掉了</span>
                ) : selectedLog.workoutId ? (
                  <a className={styles.synced} href={`/apps/workout/history?date=${selected}`}>
                    已记进健身记录
                  </a>
                ) : null}
              </p>
              {(selectedLog.owed || selectedLog.gone) && (
                <button type="button" className={styles.ghost} disabled={saving} onClick={() => change(selectedLog.owed ? { action: 'sync' } : { action: 'relink', date: selected })}>
                  {selectedLog.owed ? '再写一次' : '重新记进去'}
                </button>
              )}
              <button type="button" className={styles.ghost} disabled={saving} onClick={() => setEditing(true)}>
                改一下
              </button>
              <button type="button" className={styles.ghost} disabled={saving} onClick={async () => (await ask('删掉这天的滑雪？健身记录里的那条也会一起删。', { yes: '删掉', danger: true })) && change({ action: 'remove', date: selected })}>
                删掉这条
              </button>
            </div>
          ) : (
            <div className={styles.logForm}>
              <p className={styles.formLabel}>在哪个区滑的</p>
              <div className={styles.choiceRow}>
                {plan.areas
                  .filter((x) => x.open)
                  .map((x) => (
                    <button
                      key={x.area.id}
                      type="button"
                      className={area === x.area.id ? styles.choiceOn : styles.choice}
                      aria-pressed={area === x.area.id}
                      onClick={() => setArea(area === x.area.id ? null : x.area.id)}
                    >
                      {x.area.short}
                    </button>
                  ))}
              </div>
              <p className={styles.formLabel}>滑了多久</p>
              <div className={styles.choiceRow}>
                {DURATIONS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={minutes === m ? styles.choiceOn : styles.choice}
                    aria-pressed={minutes === m}
                    onClick={() => setMinutes(minutes === m ? null : m)}
                  >
                    {m / 60} 小时
                  </button>
                ))}
              </div>
              <div className={styles.logBox}>
                <input
                  className={styles.input}
                  id="ski-note"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="一句备注（可不填），比如：粉雪、人少"
                  maxLength={200}
                />
                <button
                  type="button"
                  className={styles.primary}
                  disabled={saving || !log}
                  onClick={() => change({ action: 'add', date: selected, note, area, minutes })}
                >
                  {selectedLog ? '保存' : `记下${selected === today ? '今天' : '这天'}滑了`}
                </button>
                {selectedLog && (
                  <button type="button" className={styles.ghost} disabled={saving} onClick={() => setEditing(false)}>
                    取消
                  </button>
                )}
              </div>
              <p className={styles.small}>会同时在健身记录里记一条「滑雪」，带上区域和时长。</p>
            </div>
          )}
          {logError && <p className={styles.error}>没存上：{logError}</p>}
          {log?.workoutError && <p className={styles.error}>{log.workoutError}</p>}
        </section>
      )}
      {logError && !(selected <= today && (skiable || selectedLog)) && <p className={styles.error}>{logError}</p>}

      {/* 路况和雪况 */}
      <section className={styles.grid2}>
        <div id="road" className={`${styles.card} ${road ? (styles['roadCard_' + road.level] ?? '') : ''}`}>
          <h2 className={styles.h2}>I-90 Snoqualmie Pass</h2>
          {road ? (
            <>
              <div className={`${styles.carBox} ${styles['car_' + road.myCar.level] ?? ''}`}>
                <small>你的 Tesla Model Y（四驱）</small>
                <b>{road.myCar.title}</b>
                <span>{road.myCar.detail}</span>
              </div>
              <p className={styles.big}>
                WSDOT：{road.summary}
                <span>
                  路面：{road.road || '—'} · 天气：{road.weather || '—'}
                </span>
              </p>
              {road.directions.map((d) => (
                <p key={d.dir} className={styles.small}>
                  <b>{d.dir === 'Eastbound' ? '往东（去雪场）' : d.dir === 'Westbound' ? '往西（回家）' : d.dir}</b>：{d.myCar.title}
                  <br />
                  {d.message || 'WSDOT 没写限制'}
                </p>
              ))}
            </>
          ) : (
            <p className={styles.small}>{cond ? 'WSDOT 路况暂时拿不到。' : condError ? `读取失败：${condError}` : '读取中…'}</p>
          )}
          <p className={styles.links}>
            <a href={LINKS.wsdot} target="_blank" rel="noreferrer">
              WSDOT 路况和摄像头 ↗
            </a>
            <a href={mapsLink(origin)} target="_blank" rel="noreferrer">
              Google Maps 实时开车时间 ↗
            </a>
            <a href={LINKS.winterGuide} target="_blank" rel="noreferrer">
              WSDOT 雪胎和链条规定 ↗
            </a>
          </p>
          <div className={styles.ev}>
            <b>电动车</b>
            <p>路上：North Bend 的 TA Petro 超充站，8 个桩，最高 250 kW，24 小时开，在 I-90 上山前。</p>
            <p>山上：Silver Fir Lodge 有 9 个 Tesla 目的地充电桩，最高 11 kW，是慢充。</p>
            <p>冷天加上一路爬坡会比平时多耗电，出门前电多留一些，并提前预热电池和车厢。</p>
          </div>
        </div>

        <div className={styles.card}>
          <h2 className={styles.h2}>雪况</h2>
          {measured ? (
            <>
              <p className={styles.sub}>
                实测：{measured.station} 测站，{measured.observedAt.slice(5).replace('-', '/')} 的数据
              </p>
              <div className={styles.stats}>
                <div>
                  <b>{measured.new24Cm}</b>
                  <small>24 小时新雪 cm</small>
                </div>
                <div>
                  <b>{measured.new48Cm}</b>
                  <small>48 小时新雪 cm</small>
                </div>
                <div>
                  <b>{measured.depthCm}</b>
                  <small>积雪深度 cm</small>
                </div>
              </div>
            </>
          ) : (
            <p className={styles.small}>{cond ? '实测积雪暂时拿不到，下面是模型估计。' : condError ? `读取失败：${condError}` : '读取中…'}</p>
          )}
          {snow ? (
            <>
              {!measured && <div className={styles.stats}>
                <div>
                  <b>{snow.past24Cm}</b>
                  <small>24 小时新雪 cm</small>
                </div>
                <div>
                  <b>{snow.past48Cm}</b>
                  <small>48 小时新雪 cm</small>
                </div>
                <div>
                  <b>{snow.depthCm ?? '—'}</b>
                  <small>积雪 cm（模型）</small>
                </div>
              </div>}
              <p className={styles.sub}>未来 7 天降雪预报（cm）</p>
              <div className={styles.bars}>
                {snow.days.map((d) => (
                  <div key={d.date} className={styles.barCol}>
                    <span className={styles.barVal}>{d.snowCm > 0 ? d.snowCm : ''}</span>
                    <div className={styles.bar} style={{ height: `${Math.max(3, (d.snowCm / maxSnow) * 100)}%` }} />
                    <span className={styles.barDay}>{d.date === today ? '今' : WEEK[(weekday(d.date) + 6) % 7]}</span>
                    <span className={styles.barTemp}>
                      {d.minC ?? '—'}°/{d.maxC ?? '—'}°
                    </span>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <p className={styles.small}>{cond ? '降雪数据暂时拿不到。' : condError ? `读取失败：${condError}` : '读取中…'}</p>
          )}
          <p className={styles.small}>实测来自 NRCS 的自动测站，新雪按积雪深度的增加算，雪压实后会比雪场量的少一点；预报来自 Open-Meteo。哪些缆车开着，雪场没有公开能读的数据，点下面看官网。</p>
          <p className={styles.links}>
            <a href={LINKS.report} target="_blank" rel="noreferrer">
              雪场实测雪况和缆车 ↗
            </a>
            <a href={LINKS.webcams} target="_blank" rel="noreferrer">
              山上摄像头 ↗
            </a>
          </p>
        </div>
      </section>

      {/* 天气预报 */}
      <section className={styles.card}>
        <div className={styles.rowHead}>
          <h2 className={styles.h2}>山口天气预报（NOAA）</h2>
          <button type="button" className={styles.ghost} onClick={loadConditions}>
            刷新
          </button>
        </div>
        {forecast ? (
          <ul className={styles.fc}>
            {forecast.periods.slice(0, 4).map((p) => (
              <li key={p.name}>
                <b>{p.name}</b>
                <span className={styles.fcTemp}>
                  {fcTemp(p)}
                  <small>{p.unit === 'F' && p.temp !== null ? ` ${p.temp}°F` : ''}</small>
                </span>
                <span>{p.short}</span>
                <small>风 {p.wind}</small>
              </li>
            ))}
          </ul>
        ) : (
          <p className={styles.small}>{cond ? '天气预报暂时拿不到。' : condError ? `读取失败：${condError}` : '读取中…'}</p>
        )}
        {condError && cond && <p className={styles.error}>没刷新成功，下面还是之前的数据：{condError}</p>}
        {cond && <p className={styles.small}>数据更新于 {new Date(cond.fetchedAt).toLocaleTimeString('zh-CN', { timeZone: 'America/Los_Angeles', hour: '2-digit', minute: '2-digit' })}</p>}
      </section>

      {/* 雪季统计 */}
      <section className={styles.card}>
        <h2 className={styles.h2}>这个雪季</h2>
        <div className={styles.stats}>
          <div>
            <b>{log ? stats.skied : '…'}</b>
            <small>已滑天数</small>
          </div>
          <div>
            <b>${stats.perDay}</b>
            <small>雪票每次成本</small>
          </div>
          <div>
            <b>{stats.full}</b>
            <small>剩下全天可滑</small>
          </div>
        </div>
        <p className={styles.small}>
          另外还有 {stats.after3} 个高峰日可以 15:00 后滑夜场。雪票 ${price}，雪季预计到 {Number(SEASON_END.slice(5, 7))} 月 {Number(SEASON_END.slice(8))} 日。
        </p>
        {log && log.days.length > 0 && (
          <ul className={styles.dayList}>
            {[...log.days].reverse().map((d) => (
              <li key={d.date}>
                <button type="button" onClick={() => { setSelected(d.date); window.scrollTo({ top: 0, behavior: 'smooth' }) }}>
                  {dayLabel(d.date)}
                </button>
                {(d.area || d.minutes || d.note) && (
                  <span>
                    {[d.area ? AREAS.find((x) => x.id === d.area)?.short : '', d.minutes ? hoursText(d.minutes) : '', d.note].filter(Boolean).join(' · ')}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
        <button type="button" className={styles.ghost} onClick={() => { setShowSettings(!showSettings); setPriceInput(String(price)); setOriginInput(origin) }}>
          {showSettings ? '收起设置' : '设置：雪票价格、出发地'}
        </button>
        {showSettings && (
          <form
            className={styles.settings}
            onSubmit={async (e) => {
              e.preventDefault()
              const p = Number(priceInput)
              const ok = await change({ action: 'settings', passPrice: Number.isFinite(p) && p >= 0 ? p : price, origin: originInput })
              if (ok) setShowSettings(false)
            }}
          >
            <label>
              雪票价格（美元）
              <input className={styles.input} id="ski-price" inputMode="decimal" value={priceInput} onChange={(e) => setPriceInput(e.target.value)} />
            </label>
            <label>
              出发地（用于开车路线）
              <input className={styles.input} id="ski-origin" value={originInput} onChange={(e) => setOriginInput(e.target.value)} />
            </label>
            <button type="submit" className={styles.primary} disabled={saving}>
              保存
            </button>
          </form>
        )}
      </section>

      {/* 装备清单 */}
      <section className={styles.card}>
        <div className={styles.rowHead}>
          <h2 className={styles.h2}>
            装备清单 <span className={styles.count}>{gear.filter((g) => GEAR.includes(g)).length}/{GEAR.length}</span>
          </h2>
          <button type="button" className={styles.ghost} onClick={() => { setGear([]); try { localStorage.removeItem(accountKey('ski-gear')) } catch {} }}>
            清空
          </button>
        </div>
        <div className={styles.gear}>
          {GEAR.map((g) => (
            <label key={g} className={gear.includes(g) ? styles.gearOn : ''}>
              <input type="checkbox" checked={gear.includes(g)} onChange={() => toggleGear(g)} />
              {g}
            </label>
          ))}
        </div>
        <p className={styles.small}>季票持有人车牌登记后停车免费；没登记的话，周五到周日和 12/18–1/3 每天停车收费。</p>
      </section>

      <p className={styles.foot}>
        雪票规则来自雪场官网的 Off-Peak 说明。路况：WSDOT；天气：NOAA；降雪：Open-Meteo。
        <a href={LINKS.nwac} target="_blank" rel="noreferrer">
          NWAC 山区气象站 ↗
        </a>
      </p>
    </div>
  )
}

