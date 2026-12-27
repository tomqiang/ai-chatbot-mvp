'use client'

import { ask } from '@/shared/ui/ask'
import { useState } from 'react'
import { Measurement, type awards } from '../lib/training'
import { localDay } from '../lib/dates'
import { convertWeight, round } from '../lib/units'
import { LineChart } from './LineChart'
import { useSettings } from './SettingsContext'
import { Sheet, edit, useView } from './Tools'
import s from './tools.module.css'

const fields = { kg: '体重', fat: '体脂率', waist: '腰围', chest: '胸围', arm: '臂围' }
type Field = keyof typeof fields
const keys = Object.keys(fields) as Field[]
const empty = { kg: '', fat: '', waist: '', chest: '', arm: '' }
function Body() {
  const { settings } = useSettings()
  const weightUnit = settings.weightUnit
  const { data, setData, status } = useView<Measurement[]>('measurements')
  const [date, setDate] = useState(() => localDay())
  const [metric, choose] = useState<Field>('kg')
  const [values, set] = useState(empty)
  const [editing, show] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const rows = [...(data ?? [])].sort((a, b) => a.date.localeCompare(b.date))
  const unit = (key: Field) => (key === 'kg' ? weightUnit : key === 'fat' ? '%' : 'cm')
  function display(key: Field, x: number) {
    return key === 'kg' ? round(convertWeight(x, 'kg', weightUnit), 2) : x
  }
  const points = rows.flatMap((row) => (row[metric] === null ? [] : [{ x: row.date, y: display(metric, row[metric]) }]))
  const change = points.length > 1 ? round(points.at(-1)!.y - points[0].y, 2) : null
  function pick(day: string) {
    const row = rows.find((r) => r.date === day)
    const fields = { ...empty }
    if (row) for (const k of keys) if (row[k] !== null) fields[k] = String(display(k, row[k]))
    set(fields)
    setDate(day)
    show(true)
    setError('')
  }
  async function submit(remove?: string) {
    if (busy) return
    setError('')
    const val = (k: Field) => (values[k].trim() === '' ? null : Number(values[k]))
    const kg = val('kg')
    const parsed = Measurement.safeParse({
      date,
      kg: kg === null ? null : convertWeight(kg, weightUnit, 'kg'),
      fat: val('fat'),
      waist: val('waist'),
      chest: val('chest'),
      arm: val('arm'),
    })
    if (!remove && (!parsed.success || date > localDay())) {
      setError('选择今天或以前的日期，至少填一项有效数据。')
      return
    }
    if (remove && !(await ask('删除 ' + remove + ' 的体测记录？', { yes: '删除', danger: true }))) return
    setBusy(true)
    try {
      setData(await edit<Measurement>('measurements', remove ? undefined : parsed.data, remove))
      if (!remove && !values[metric]) choose(keys.find((k) => values[k]) ?? metric)
      set(empty)
      show(false)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      {status}
      {error && (
        <p className={s.error} role="alert">
          {error}
        </p>
      )}
      {data &&
        (editing ? (
          <form
            className={s.stack}
            onSubmit={(e) => {
              e.preventDefault()
              void submit()
            }}
          >
            <label>
              日期 · 每天一条，选择已有日期可以修改
              <input type="date" required value={date} max={localDay()} onChange={(e) => pick(e.target.value)} />
            </label>
            <div className={s.pair}>
              {keys.map((k) => (
                <label key={k}>
                  {fields[k]}（{unit(k)}）
                  <input
                    type="number"
                    step="any"
                    min="0"
                    inputMode="decimal"
                    value={values[k]}
                    placeholder="可不填"
                    onChange={(e) => set({ ...values, [k]: e.target.value })}
                  />
                </label>
              ))}
            </div>
            <div className={s.pair}>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  show(false)
                  setError('')
                }}
              >
                取消
              </button>
              <button className={s.primary} disabled={busy}>
                保存体测
              </button>
            </div>
            {rows.some((r) => r.date === date) && (
              <button type="button" className={s.remove} disabled={busy} onClick={() => submit(date)}>
                删除这天的记录
              </button>
            )}
          </form>
        ) : (
          <>
            <button className={s.primary} onClick={() => pick(localDay())}>
              {rows.some((r) => r.date === localDay()) ? '更新今日体测' : '＋ 记录体测'}
            </button>
            {rows.length ? (
              <>
                <select aria-label="趋势指标" value={metric} onChange={(e) => choose(e.target.value as Field)}>
                  {keys.map((k) => (
                    <option key={k} value={k}>
                      {fields[k]}（{unit(k)}）
                    </option>
                  ))}
                </select>
                {points.length > 0 && (
                  <div className={s.between}>
                    <b>
                      最近 {points.at(-1)!.y} {unit(metric)}
                    </b>
                    {change !== null && (
                      <span className={s.dim}>
                        比首次 {change > 0 ? '+' : ''}
                        {change} {unit(metric)}
                      </span>
                    )}
                  </div>
                )}
                <LineChart key={metric} points={points} height={165} color="#7ee0c8" />
                {rows.reverse().map((r) => (
                  <button key={r.date} onClick={() => pick(r.date)} className={s.entry}>
                    <b>{r.date}</b>
                    <p className={s.dim}>
                      {keys
                        .map((k) => (r[k] == null ? null : fields[k] + ' ' + display(k, r[k]) + ' ' + unit(k)))
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </button>
                ))}
              </>
            ) : (
              <p className={s.dim}>记录体重、体脂率或围度，逐次查看变化。只填想追踪的项目。</p>
            )}
          </>
        ))}
    </>
  )
}

function Awards() {
  const { data, status } = useView<ReturnType<typeof awards>>('awards')
  return (
    <>
      {status}
      {data && (
        <>
          <p className={s.good}>
            已达成 {data.filter((x) => x.value >= x.need).length} / {data.length} · 根据全部训练记录计算
          </p>
          {data.map((a) => (
            <div key={a.name} className={s.block}>
              <div className={s.between}>
                <b>{a.name}</b>
                {a.value >= a.need && <strong className={s.good}>✓ 达成</strong>}
              </div>
              <small className={s.dim}>
                {Math.min(a.value, a.need)} / {a.need} {a.unit}
              </small>
              <progress aria-label={a.name} value={Math.min(a.value, a.need)} max={a.need} />
            </div>
          ))}
        </>
      )}
    </>
  )
}

export function Milestones() {
  const [view, set] = useState('')
  return (
    <div className={s.tools}>
      <button onClick={() => set('体测')}>体测与成就</button>
      {view && (
        <Sheet title="个人记录" close={() => set('')}>
          <div className={s.pair}>
            {['体测', '成就'].map((v) => (
              <button key={v} aria-pressed={view === v} className={view === v ? s.primary : ''} onClick={() => set(v)}>
                {v}
              </button>
            ))}
          </div>
          {view === '体测' ? <Body /> : <Awards />}
        </Sheet>
      )}
    </div>
  )
}
