'use client'

import { AREAS } from '@/features/ski/lib/pass'
import { LEVELS, type Level } from '@/features/ski/lib/words'
import type { Draft, SkiBody, SkiData } from '../lib/schema'
import { areaName, LEVEL_IDS, levelSum, mergeSki } from '../lib/ski'
import { formatMinutes } from './format'
import { NumField } from './NumField'
import s from './workout.module.css'

type SkiDraft = Extract<Draft, { sport: 'ski' }>
const MAX = 200

/** 雪场路牌上的样子：绿圆、蓝方、黑菱、双黑菱。 */
export function LevelMark({ level }: { level: Level }) {
  return <i className={`${s.lv} ${s[`lv_${level}`]}`} aria-hidden="true" />
}

/** 「8 趟 · 3 小时」，都没记就是「滑雪」。 */
export const skiTitle = (ski: SkiData, minutes: number | null | undefined) =>
  [ski.runs !== null && `${ski.runs} 趟`, formatMinutes(minutes)].filter(Boolean).join(' · ') || '滑雪'

/** 各难度的比例，一条彩条加数字。 */
export function LevelBar({ ski }: { ski: Pick<SkiData, 'levels' | 'runs'> }) {
  const parts = LEVEL_IDS.flatMap((l) => (ski.levels[l] ? [{ l, n: ski.levels[l]! }] : []))
  if (!parts.length) return null
  const rest = Math.max(0, (ski.runs ?? 0) - levelSum(ski.levels))
  return (
    <>
      <div className={s.lvBar} aria-hidden="true">
        {parts.map(({ l, n }) => (
          <span key={l} className={s[`lv_${l}`]} style={{ flexGrow: n }} />
        ))}
        {rest > 0 && <span style={{ flexGrow: rest }} />}
      </div>
      <div className={s.lvKey}>
        {parts.map(({ l, n }) => (
          <span key={l}>
            <LevelMark level={l} />
            {LEVELS[l]} {n}
          </span>
        ))}
        {rest > 0 && <span className={s.muted}>没分难度 {rest}</span>}
      </div>
    </>
  )
}

export function SkiEditor({ draft, onChange }: { draft: SkiDraft; onChange: (d: Draft) => void }) {
  const { ski } = draft
  const sum = levelSum(ski.levels)
  const runs = ski.runs ?? 0
  const set = (patch: Partial<SkiData>) => onChange({ ...draft, ski: { ...ski, ...patch } })
  // 加减一个难度，总数跟着变；没分难度的那几趟不动
  const step = (level: Level, by: 1 | -1) => {
    const n = (ski.levels[level] ?? 0) + by
    const total = Math.max(runs, sum) + by
    if (n < 0 || total > MAX) return
    set({ levels: { ...ski.levels, [level]: n }, runs: total || null })
  }
  return (
    <div className={s.skiEdit}>
      {LEVEL_IDS.map((l) => {
        const n = ski.levels[l] ?? 0
        return (
          <div key={l} className={s.lvRow} role="group" aria-label={`${LEVELS[l]} ${n} 趟`}>
            <span className={s.lvName}>
              <LevelMark level={l} />
              {LEVELS[l]}
            </span>
            <button type="button" aria-label={`${LEVELS[l]}减一趟`} disabled={n === 0} onClick={() => step(l, -1)}>
              −
            </button>
            <b className={n ? '' : s.lvZero}>{n}</b>
            <button type="button" aria-label={`${LEVELS[l]}加一趟`} onClick={() => step(l, 1)}>
              +
            </button>
          </div>
        )
      })}
      <div className={s.lvTotal}>
        <span className={s.muted}>一共{runs > sum && sum > 0 ? `（${runs - sum} 趟没分难度）` : ''}</span>
        <label className={s.field}>
          <NumField label="一共几趟" value={ski.runs} placeholder="–" onChange={(v) => set({ runs: v === null ? null : Math.min(MAX, Math.max(0, Math.round(v))) })} />趟
        </label>
      </div>
      <div className={s.sportPick} role="group" aria-label="在哪滑的">
        {AREAS.map((a) => (
          <button key={a.id} type="button" aria-pressed={ski.area === a.id} className={`${s.sportOpt} ${ski.area === a.id ? s.sportOn : ''}`} onClick={() => set({ area: ski.area === a.id ? null : a.id })}>
            {a.short}
          </button>
        ))}
      </div>
      <label className={s.field}>
        落差
        <NumField label="垂直落差（英尺）" value={ski.vertical} wide placeholder="–" onChange={(v) => set({ vertical: v === null ? null : Math.min(100000, Math.max(0, Math.round(v))) })} />
        英尺
      </label>
    </div>
  )
}

const line = (b: SkiBody) => [skiTitle(b.ski, b.minutes), areaName(b.ski.area)].filter(Boolean).join(' · ')

/** 这天已经记过滑雪：问清楚是改掉还是加上去，不自己加。 */
export function SkiClash({ have, draft, onPick }: { have: SkiBody; draft: SkiDraft; onPick: (mode: 'update' | 'add') => void }) {
  return (
    <div className={s.ask}>
      <span>这天已经记过滑雪：{line(have)}。这次的要怎么存？</span>
      <div className={s.askOpts}>
        <button type="button" aria-pressed={draft.skiMode === 'update'} className={draft.skiMode === 'update' ? s.askOn : ''} onClick={() => onPick('update')}>
          按这次的改
        </button>
        <button type="button" aria-pressed={draft.skiMode === 'add'} className={draft.skiMode === 'add' ? s.askOn : ''} onClick={() => onPick('add')}>
          又滑了一场，加上去
        </button>
      </div>
      {draft.skiMode && <p className={s.askResult} aria-live="polite">存好后是：{line(mergeSki(have, draft, draft.skiMode))}</p>}
    </div>
  )
}
