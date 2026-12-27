'use client'

import { useEffect, useMemo, useState } from 'react'
import { shrinkForStorage } from '@/features/workout/components/client'
import { accountKey } from '@/shared/lib/accountClient'
import { AREAS, type AreaId } from '../lib/pass'
import { quickSkills, skillsFor } from '../lib/skills'
import type { DayMore, LogChange } from '../lib/storage'
import { CROWDS, SNOW, TERRAIN, VISIBILITY } from '../lib/words'
import { readWaiting, type DayView, type LogView } from './useSkiLog'
import styles from './Ski.module.css'

const DURATIONS = [60, 120, 180, 210, 240, 300, 360, 420]
type Draft = { area: AreaId | null; minutes: number | null; note: string } & DayMore
const blank: Draft = { area: null, minutes: null, note: '' }
const from = (d?: DayView): Draft =>
  d
    ? { area: d.area ?? null, minutes: d.minutes ?? null, note: d.note, runs: d.runs, vertical: d.vertical, terrain: d.terrain, snow: d.snow, visibility: d.visibility, crowds: d.crowds, gear: d.gear, skills: d.skills, confidence: d.confidence, enjoy: d.enjoy, legs: d.legs, effort: d.effort, good: d.good, hard: d.hard, next: d.next }
    : blank

/**
 * 今天滑得怎么样。上面几样点几下就能存，十几秒；想多记的在下面展开。
 * 写到一半的留在这台设备上，刷新不丢。
 */
export function DayForm({ date, isToday, day, log, areas, saving, change, done }: { date: string; isToday: boolean; day?: DayView; log: LogView; areas: AreaId[]; saving: boolean; change: (body: LogChange) => Promise<boolean>; done: () => void }) {
  const key = accountKey(`ski-draft:${date}`)
  const [d, setD] = useState<Draft>(() => {
    try {
      const kept = JSON.parse(localStorage.getItem(key) ?? 'null') as Draft | null
      if (kept) return kept
    } catch {
      /* 读不懂就从头填 */
    }
    const waiting = readWaiting()[date]
    return waiting ? { ...from(day), area: waiting.area ?? null, minutes: waiting.minutes ?? null, note: waiting.note ?? '', ...waiting.more } : from(day)
  })
  const [touched, setTouched] = useState(false)
  const [photos, setPhotos] = useState<string[]>([])
  const [photoError, setPhotoError] = useState('')
  const [all, setAll] = useState(false)
  const set = (patch: Partial<Draft>) => {
    setD((old) => ({ ...old, ...patch }))
    setTouched(true)
  }
  useEffect(() => {
    if (!touched) return
    try {
      localStorage.setItem(key, JSON.stringify(d))
    } catch {
      /* 存不下就只留在这个页面上 */
    }
  }, [d, key, touched])

  const board = log.settings.board
  const skills = useMemo(() => {
    const quick = quickSkills(board, log.skills, log.days)
    const list = all ? skillsFor(board, log.skills) : quick
    // 选过的总要看得见
    const more = skillsFor(board, log.skills).filter((s) => d.skills?.includes(s.id) && !list.includes(s))
    return [...list, ...more]
  }, [all, board, log.skills, log.days, d.skills])

  async function pick(files: FileList | null) {
    setPhotoError('')
    const room = 4 - photos.length - (day?.photos?.length ?? 0)
    for (const file of [...(files ?? [])].slice(0, room)) {
      const url = URL.createObjectURL(file)
      try {
        const small = await shrinkForStorage(url, 1400, 0.8)
        setPhotos((list) => [...list, small])
      } catch (e) {
        setPhotoError((e as Error).message)
      } finally {
        URL.revokeObjectURL(url)
      }
    }
  }

  async function save() {
    const { area, minutes, note, ...more } = d
    if (!(await change({ action: 'add', date, area, minutes, note, more }))) return
    try {
      localStorage.removeItem(key)
    } catch {
      /* 没关系 */
    }
    for (const image of photos)
      if (!(await change({ action: 'photo', date, id: crypto.randomUUID(), image }))) {
        setPhotoError('日记存好了，照片没传上去，换个有网的地方再加。')
        return
      }
    done()
  }

  const toggle = <T extends string>(list: T[] | undefined, v: T) => (list?.includes(v) ? list.filter((x) => x !== v) : [...(list ?? []), v])
  const many = Object.values(d).filter((v) => v !== null && v !== undefined && v !== '' && !(Array.isArray(v) && !v.length)).length

  return (
    <form
      className={styles.logForm}
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
    >
      <h2 className={styles.h2}>{isToday ? '今天' : '这天'}滑得怎么样</h2>
      <Pick label="滑了多久" options={DURATIONS.map((m) => [String(m), `${m / 60} 小时`])} value={d.minutes ? [String(d.minutes)] : []} on={(v) => set({ minutes: d.minutes === Number(v) ? null : Number(v) })} />
      <Pick label="在哪个区" options={AREAS.filter((a) => areas.includes(a.id) || d.area === a.id).map((a) => [a.id, a.short])} value={d.area ? [d.area] : []} on={(v) => set({ area: d.area === v ? null : (v as AreaId) })} />
      <Pick label="主要雪道" options={Object.entries(TERRAIN)} value={d.terrain ?? []} on={(v) => set({ terrain: toggle(d.terrain, v as keyof typeof TERRAIN) })} />
      <Pick label="雪况" options={Object.entries(SNOW)} value={d.snow ?? []} on={(v) => set({ snow: toggle(d.snow, v as keyof typeof SNOW) })} />
      <Five label="腿累不累" ends={['不累', '很累']} value={d.legs} on={(legs) => set({ legs })} />
      <Five label="开心吗" ends={['一般', '很开心']} value={d.enjoy} on={(enjoy) => set({ enjoy })} />
      <Pick label="练了什么" options={skills.map((s) => [s.id, s.name])} value={d.skills ?? []} on={(v) => set({ skills: toggle(d.skills, v) })}>
        {!all && (
          <button type="button" className={styles.textBtn} onClick={() => setAll(true)}>
            全部技能
          </button>
        )}
      </Pick>
      <Line label="下次记住" value={d.next} on={(next) => set({ next })} placeholder="可以不填" />

      <details className={styles.moreBox}>
        <summary>多记几样{many > 9 ? '（填过一些）' : ''}</summary>
        <div className={styles.logForm}>
          <div className={styles.numRow}>
            <Num label="几趟" value={d.runs} max={200} on={(runs) => set({ runs })} />
            <Num label="垂直落差（英尺）" value={d.vertical} max={100000} on={(vertical) => set({ vertical })} />
          </div>
          <Pick label="能见度" options={Object.entries(VISIBILITY)} value={d.visibility ? [d.visibility] : []} on={(v) => set({ visibility: d.visibility === v ? null : (v as keyof typeof VISIBILITY) })} />
          <Pick label="人多吗" options={Object.entries(CROWDS)} value={d.crowds ? [d.crowds] : []} on={(v) => set({ crowds: d.crowds === v ? null : (v as keyof typeof CROWDS) })} />
          <Five label="有把握吗" ends={['没有', '很有']} value={d.confidence} on={(confidence) => set({ confidence })} />
          <Five label="整体累不累" ends={['轻松', '很累']} value={d.effort} on={(effort) => set({ effort })} />
          <Line label="滑得好的" value={d.good} on={(good) => set({ good })} />
          <Line label="难的地方" value={d.hard} on={(hard) => set({ hard })} />
          <Line label="装备" value={d.gear} on={(gear) => set({ gear })} max={120} placeholder="比如：租的 170 板" />
          <Line label="别的" value={d.note} on={(note) => set({ note: note ?? '' })} max={200} placeholder="这句会写进健身记录" />
          {(day?.photos?.length ?? 0) + photos.length < 4 && (
            <label className={styles.addPhoto}>
              加照片（最多 4 张）
              <input type="file" accept="image/*" multiple onChange={(e) => void pick(e.target.files).then(() => (e.target.value = ''))} />
            </label>
          )}
          {photos.length > 0 && (
            <div className={styles.photos}>
              {photos.map((src, i) => (
                <button key={src.slice(-40)} type="button" aria-label={`不要第 ${i + 1} 张`} onClick={() => setPhotos(photos.filter((p) => p !== src))}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={src} alt="" />
                  不要
                </button>
              ))}
            </div>
          )}
          {photoError && <p className={styles.error}>{photoError}</p>}
        </div>
      </details>

      <div className={styles.logBox}>
        <button type="submit" className={styles.primary} disabled={saving}>
          {saving ? '正在存…' : '保存滑雪日记'}
        </button>
        {day && (
          <button
            type="button"
            className={styles.ghost}
            disabled={saving}
            onClick={() => {
              try {
                localStorage.removeItem(key)
              } catch {
                /* 没关系 */
              }
              done()
            }}
          >
            取消
          </button>
        )}
      </div>
      <p className={styles.small}>都可以不填。会同时在健身记录里记一条「滑雪」，带上区域和时长。</p>
    </form>
  )
}

function Pick({ label, options, value, on, children }: { label: string; options: [string, string][]; value: string[]; on: (v: string) => void; children?: React.ReactNode }) {
  return (
    <div role="group" aria-label={label}>
      <p className={styles.formLabel}>{label}</p>
      <div className={styles.choiceRow}>
        {options.map(([v, name]) => (
          <button key={v} type="button" className={value.includes(v) ? styles.choiceOn : styles.choice} aria-pressed={value.includes(v)} onClick={() => on(v)}>
            {name}
          </button>
        ))}
        {children}
      </div>
    </div>
  )
}
function Five({ label, ends, value, on }: { label: string; ends: [string, string]; value?: number | null; on: (v: number | null) => void }) {
  return (
    <div className={styles.five} role="group" aria-label={`${label}，1 是${ends[0]}，5 是${ends[1]}`}>
      <p className={styles.formLabel}>{label}</p>
      <div>
        <small>{ends[0]}</small>
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" className={value === n ? styles.choiceOn : styles.choice} aria-pressed={value === n} onClick={() => on(value === n ? null : n)}>
            {n}
          </button>
        ))}
        <small>{ends[1]}</small>
      </div>
    </div>
  )
}
function Line({ label, value, on, max = 300, placeholder = '' }: { label: string; value?: string; on: (v: string) => void; max?: number; placeholder?: string }) {
  return (
    <label className={styles.line}>
      <span className={styles.formLabel}>{label}</span>
      <input className={styles.input} value={value ?? ''} maxLength={max} placeholder={placeholder} onChange={(e) => on(e.target.value)} />
    </label>
  )
}
function Num({ label, value, max, on }: { label: string; value?: number | null; max: number; on: (v: number | null) => void }) {
  return (
    <label className={styles.line}>
      <span className={styles.formLabel}>{label}</span>
      <input
        className={styles.input}
        type="number"
        inputMode="numeric"
        min={0}
        max={max}
        value={value ?? ''}
        onChange={(e) => {
          const n = Math.round(Number(e.target.value))
          on(e.target.value === '' || !Number.isFinite(n) ? null : Math.min(max, Math.max(0, n)))
        }}
      />
    </label>
  )
}
