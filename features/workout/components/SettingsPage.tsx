'use client'

import { ask } from '@/shared/ui/ask'
import { useState } from 'react'
import { MUSCLES, type MuscleId, type MuscleSplit } from '../lib/constants'
import { musclesFor, muscleName } from '../lib/muscles'
import type { Settings } from '../lib/schema'
import { GymSettings } from './GymSettings'
import { useSettings } from './SettingsContext'
import s from './workout.module.css'

export function SettingsPage() {
  const { settings, loaded, update } = useSettings()
  const [newName, setNewName] = useState('')
  const [aliasDraft, setAliasDraft] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [musclesOpen, setMusclesOpen] = useState<string | null>(null)

  // Tap cycles a muscle: not worked -> mainly worked -> helps -> not worked.
  const cycleMuscle = (name: string, id: MuscleId) => {
    const cur: MuscleSplit = musclesFor(name, settings) ?? { primary: [], secondary: [] }
    const primary = cur.primary.filter((x) => x !== id)
    const secondary = cur.secondary.filter((x) => x !== id)
    if (cur.primary.includes(id)) secondary.push(id)
    else if (!cur.secondary.includes(id)) primary.push(id)
    void save({ ...settings, exercises: settings.exercises.map((x) => (x.name === name ? { ...x, muscles: { primary, secondary } } : x)) })
  }
  const resetMuscles = (name: string) =>
    void save({ ...settings, exercises: settings.exercises.map((x) => (x.name === name ? { name: x.name, aliases: x.aliases } : x)) })

  const save = async (next: Settings) => {
    setError(null)
    setSaved(false)
    try {
      await update(next)
      setSaved(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  const taken = (name: string) =>
    settings.exercises.some(
      (ex) => ex.name.toLowerCase() === name.toLowerCase() || ex.aliases.some((a) => a.toLowerCase() === name.toLowerCase())
    )

  return (
    <div className={s.column}>
      <div className={s.pageHead}>
        <h1 className={s.h1}>设置</h1>
        <p className={s.sub}>{loaded ? (saved ? '已保存' : '改动会马上保存') : '读取中…'}</p>
      </div>
      {error && <p className={s.err}>{error}</p>}

      <section className={s.card}>
        <h2 className={s.cardTitle}>单位</h2>
        <div className={s.settingRow}>
          <span>重量</span>
          <div className={s.toggle}>
            {(['lb', 'kg'] as const).map((u) => (
              <button key={u} type="button" className={settings.weightUnit === u ? s.toggleOn : ''} onClick={() => save({ ...settings, weightUnit: u })}>
                {u === 'lb' ? '磅 lb' : '公斤 kg'}
              </button>
            ))}
          </div>
        </div>
        <div className={s.settingRow}>
          <span>高尔夫距离</span>
          <div className={s.toggle}>
            {(['yd', 'm'] as const).map((u) => (
              <button key={u} type="button" className={settings.distanceUnit === u ? s.toggleOn : ''} onClick={() => save({ ...settings, distanceUnit: u })}>
                {u === 'yd' ? '码 yd' : '米 m'}
              </button>
            ))}
          </div>
        </div>
        <p className={s.hint}>改单位后，以前的记录会自动换算显示，原数据不变。你记录时说了别的单位（比如“100 公斤”），也会自动换算。</p>
      </section>

      <GymSettings settings={settings} save={save} onError={setError} />

      <section className={s.card}>
        <h2 className={s.cardTitle}>健身动作和别名</h2>
        <p className={s.hint}>AI 会把别名归到同一个动作，比如“squat”算作“深蹲”，这样图表不会分成两条线。每个动作练到哪些肌肉，决定每周小结里人体图的颜色。</p>
        <form
          className={s.row}
          onSubmit={(e) => {
            e.preventDefault()
            const name = newName.trim()
            if (!name) return
            if (taken(name)) return setError(`“${name}”已经在列表里了`)
            setNewName('')
            void save({ ...settings, exercises: [...settings.exercises, { name, aliases: [] }] })
          }}
        >
          <input className={s.text} placeholder="新动作名" value={newName} maxLength={60} onChange={(e) => setNewName(e.target.value)} />
          <button type="submit" className={s.ghost}>
            添加
          </button>
        </form>
        <div className={s.exList}>
          {settings.exercises.map((ex) => (
            <div key={ex.name} className={s.exRow}>
              <div className={s.exName}>
                <b>{ex.name}</b>
                <button
                  type="button"
                  className={s.edit}
                  onClick={async () => {
                    if (!(await ask(`从列表里去掉“${ex.name}”？已经记的数据不会删。`, { yes: '去掉' }))) return
                    void save({ ...settings, exercises: settings.exercises.filter((x) => x.name !== ex.name) })
                  }}
                >
                  移除
                </button>
              </div>
              <div className={s.pills}>
                {ex.aliases.map((a) => (
                  <span key={a} className={s.pill}>
                    {a}
                    <button
                      type="button"
                      className={s.pillX}
                      aria-label={`去掉别名 ${a}`}
                      onClick={() =>
                        save({
                          ...settings,
                          exercises: settings.exercises.map((x) => (x.name === ex.name ? { ...x, aliases: x.aliases.filter((y) => y !== a) } : x)),
                        })
                      }
                    >
                      ×
                    </button>
                  </span>
                ))}
                <form
                  className={s.aliasForm}
                  onSubmit={(e) => {
                    e.preventDefault()
                    const alias = (aliasDraft[ex.name] ?? '').trim()
                    if (!alias) return
                    if (taken(alias)) return setError(`“${alias}”已经用过了`)
                    setAliasDraft({ ...aliasDraft, [ex.name]: '' })
                    void save({
                      ...settings,
                      exercises: settings.exercises.map((x) => (x.name === ex.name ? { ...x, aliases: [...x.aliases, alias] } : x)),
                    })
                  }}
                >
                  <input
                    className={s.aliasInput}
                    placeholder="+ 别名"
                    maxLength={60}
                    value={aliasDraft[ex.name] ?? ''}
                    onChange={(e) => setAliasDraft({ ...aliasDraft, [ex.name]: e.target.value })}
                  />
                </form>
              </div>
              <MuscleLine
                split={musclesFor(ex.name, settings)}
                own={!!ex.muscles}
                open={musclesOpen === ex.name}
                onToggle={() => setMusclesOpen(musclesOpen === ex.name ? null : ex.name)}
                onCycle={(id) => cycleMuscle(ex.name, id)}
                onReset={() => resetMuscles(ex.name)}
              />
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}

function MuscleLine({
  split,
  own,
  open,
  onToggle,
  onCycle,
  onReset,
}: {
  split: MuscleSplit | null
  own: boolean
  open: boolean
  onToggle: () => void
  onCycle: (id: MuscleId) => void
  onReset: () => void
}) {
  const primary = split?.primary ?? []
  const secondary = split?.secondary ?? []
  const text =
    primary.length || secondary.length
      ? [primary.length ? `主练 ${primary.map(muscleName).join('、')}` : '', secondary.length ? `辅助 ${secondary.map(muscleName).join('、')}` : '']
          .filter(Boolean)
          .join(' · ')
      : '还没设练哪块肌肉'
  return (
    <div className={s.exMuscles}>
      <button type="button" className={s.exMusclesLine} onClick={onToggle} aria-expanded={open}>
        <span>{text}</span>
        <span className={s.muted}>{open ? '收起' : '改'}</span>
      </button>
      {open && (
        <>
          <div className={s.muscleChips}>
            {MUSCLES.map((m) => {
              const state = primary.includes(m.id) ? 'main' : secondary.includes(m.id) ? 'help' : 'off'
              return (
                <button
                  key={m.id}
                  type="button"
                  className={state === 'main' ? s.muscleChipMain : state === 'help' ? s.muscleChipHelp : s.muscleChip}
                  onClick={() => onCycle(m.id)}
                >
                  {m.name}
                  {state === 'main' ? ' · 主' : state === 'help' ? ' · 辅' : ''}
                </button>
              )
            })}
          </div>
          <p className={s.hint}>
            点一下是主练，再点是辅助（算半组），再点去掉。
            {own && (
              <button type="button" className={s.edit} onClick={onReset}>
                恢复默认
              </button>
            )}
          </p>
        </>
      )}
    </div>
  )
}
