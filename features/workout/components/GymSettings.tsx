'use client'

import { ask } from '@/shared/ui/ask'
import { useState } from 'react'
import { GRADES, HOLD_COLORS, gradeValue, type Grade } from '../lib/constants'
import { circuitLabel, holdColor } from '../lib/climb'
import type { Settings } from '../lib/schema'
import { api, shrinkImage } from './client'
import s from './workout.module.css'

type Gym = Settings['gyms'][number]
type Circuit = Gym['circuits'][number]

// Climbing gyms and their colour circuits. The first gym is the home gym:
// a climbing entry with no gym named is counted there.
export function GymSettings({ settings, save, onError }: { settings: Settings; save: (next: Settings) => Promise<void>; onError: (m: string) => void }) {
  const gyms = settings.gyms ?? []
  const [newGym, setNewGym] = useState('')
  const [reading, setReading] = useState(false)
  const [preview, setPreview] = useState<Gym | null>(null)
  const setGyms = (next: Gym[]) => save({ ...settings, gyms: next })
  const taken = (name: string) => gyms.some((g) => g.name.trim().toLowerCase() === name.trim().toLowerCase())

  const readChart = async (file: File | undefined) => {
    if (!file) return
    setReading(true)
    try {
      const image = await shrinkImage(file)
      const result = await api.gymChart(image)
      if (result.circuits.length === 0) return onError('这张图里没读出颜色分级，可以手动加。')
      setPreview({ name: result.name ?? '', circuits: result.circuits })
    } catch (e) {
      onError(e instanceof Error ? e.message : String(e))
    } finally {
      setReading(false)
    }
  }

  return (
    <section className={s.card}>
      <h2 className={s.cardTitle}>攀岩馆和颜色分级</h2>
      <p className={s.hint}>
        按颜色分级的馆，每个颜色对应一段 V 级。只写颜色时按这里的表算难度；写了 V 级就按 V 级，颜色只当标签。第一个是常去的馆，记录里没写馆名就算这里。
      </p>

      {gyms.map((g, gi) => (
        <GymRow
          key={g.name}
          gym={g}
          home={gi === 0}
          onChange={(next) => setGyms(gyms.map((x, j) => (j === gi ? next : x)))}
          onHome={() => setGyms([g, ...gyms.filter((_, j) => j !== gi)])}
          onRemove={async () => {
            if (!(await ask(`去掉“${g.name}”的颜色表？已经记的数据不会删。`, { yes: '去掉' }))) return
            void setGyms(gyms.filter((_, j) => j !== gi))
          }}
        />
      ))}

      <form
        className={s.row}
        onSubmit={(e) => {
          e.preventDefault()
          const name = newGym.trim()
          if (!name) return
          if (taken(name)) return onError(`“${name}”已经在列表里了`)
          setNewGym('')
          void setGyms([...gyms, { name, circuits: [] }])
        }}
      >
        <input className={s.text} placeholder="新攀岩馆名字" value={newGym} maxLength={60} onChange={(e) => setNewGym(e.target.value)} />
        <button type="submit" className={s.ghost}>
          添加
        </button>
        <label className={s.ghost}>
          {reading ? '读取中…' : '拍难度表读取'}
          <input type="file" accept="image/*" hidden disabled={reading} onChange={(e) => void readChart(e.target.files?.[0])} />
        </label>
      </form>

      {preview && (
        <div className={s.ask}>
          <span>从图上读到的颜色表，确认后保存：</span>
          <input
            className={s.text}
            placeholder="馆名"
            value={preview.name}
            maxLength={60}
            onChange={(e) => setPreview({ ...preview, name: e.target.value })}
          />
          <div className={s.pills}>
            {preview.circuits.map((c) => (
              <span key={c.color} className={s.pill}>
                <i className={s.holdDot} style={{ background: holdColor(c.color) }} />
                {circuitLabel(c)}
              </span>
            ))}
          </div>
          <div className={s.askOpts}>
            <button
              type="button"
              onClick={() => {
                const name = preview.name.trim()
                if (!name) return onError('写一下馆名')
                const rest = gyms.filter((g) => g.name.trim().toLowerCase() !== name.toLowerCase())
                setPreview(null)
                void setGyms([...rest, { name, circuits: preview.circuits }])
              }}
            >
              保存这个馆
            </button>
            <button type="button" onClick={() => setPreview(null)}>
              不要了
            </button>
          </div>
        </div>
      )}
    </section>
  )
}

function GymRow({ gym, home, onChange, onHome, onRemove }: { gym: Gym; home: boolean; onChange: (g: Gym) => void; onHome: () => void; onRemove: () => void }) {
  const [color, setColor] = useState<string>('')
  const [min, setMin] = useState<Grade>('V0')
  const [max, setMax] = useState<Grade>('V2')
  const add = () => {
    if (!color) return
    const [lo, hi] = gradeValue(min) <= gradeValue(max) ? [min, max] : [max, min]
    const next: Circuit = { color, min: lo, max: hi }
    const circuits = [...gym.circuits.filter((c) => c.color !== color), next].sort((a, b) => gradeValue(a.min) - gradeValue(b.min) || gradeValue(a.max) - gradeValue(b.max))
    onChange({ ...gym, circuits })
    setColor('')
  }
  return (
    <div className={s.exRow}>
      <div className={s.exName}>
        <b>{gym.name}</b>
        {home ? (
          <span className={s.muted}>常去</span>
        ) : (
          <button type="button" className={s.edit} onClick={onHome}>
            设为常去
          </button>
        )}
        <button type="button" className={s.edit} onClick={onRemove}>
          移除
        </button>
      </div>
      <div className={s.pills}>
        {gym.circuits.length === 0 && <span className={s.muted}>按 V 级，没有颜色表</span>}
        {gym.circuits.map((c) => (
          <span key={c.color} className={s.pill}>
            <i className={s.holdDot} style={{ background: holdColor(c.color) }} />
            {circuitLabel(c)}
            <button
              type="button"
              className={s.pillX}
              aria-label={`去掉${c.color}色`}
              onClick={() => onChange({ ...gym, circuits: gym.circuits.filter((x) => x.color !== c.color) })}
            >
              ×
            </button>
          </span>
        ))}
      </div>
      <div className={s.row}>
        <select className={s.select} aria-label="颜色" value={color} onChange={(e) => setColor(e.target.value)}>
          <option value="">+ 颜色</option>
          {HOLD_COLORS.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select className={s.select} aria-label="最低难度" value={min} onChange={(e) => setMin(e.target.value as Grade)}>
          {GRADES.map((g) => (
            <option key={g} value={g}>
              {g}
            </option>
          ))}
        </select>
        <span className={s.muted}>到</span>
        <select className={s.select} aria-label="最高难度" value={max} onChange={(e) => setMax(e.target.value as Grade)}>
          {GRADES.map((g) => (
            <option key={g} value={g}>
              {g}
            </option>
          ))}
        </select>
        <button type="button" className={s.ghost} disabled={!color} onClick={add}>
          加上
        </button>
      </div>
    </div>
  )
}
