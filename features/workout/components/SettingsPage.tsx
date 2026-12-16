'use client'

import { useState } from 'react'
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
        <p className={s.hint}>AI 会把别名归到同一个动作，比如“squat”算作“深蹲”，这样图表不会分成两条线。</p>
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
                  onClick={() => {
                    if (!window.confirm(`从列表里去掉“${ex.name}”？已经记的数据不会删。`)) return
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
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
