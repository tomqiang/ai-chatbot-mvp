'use client'

import { useState } from 'react'
import { ask } from '@/shared/ui/ask'
import { Loading, Trouble } from '@/shared/ui/States'
import { todayInSeattle } from '../lib/pass'
import { SKILL_STATES, skillFacts, skillsFor, STATE_NAME, type Board, type Skill } from '../lib/skills'
import { SkiTabs } from './SkiTabs'
import { useSkiLog, type LogView } from './useSkiLog'
import styles from './Ski.module.css'

const short = (d: string) => `${Number(d.slice(5, 7))} 月 ${Number(d.slice(8))} 日`
type Change = ReturnType<typeof useSkiLog>['change']

export function SkillsApp() {
  const { log, error, saving, change, reload } = useSkiLog()
  const [open, setOpen] = useState<string | null>(null)
  if (!log)
    return (
      <div className={styles.page}>
        <SkiTabs />
        {error ? <Trouble onRetry={() => void reload()}>没读出来：{error}</Trouble> : <Loading />}
      </div>
    )
  const board = log.settings.board
  const list = skillsFor(board, log.skills)
  const groups = [...new Set(list.map((s) => s.group))]
  const goals = list.filter((s) => log.skills[s.id]?.goal)
  return (
    <div className={styles.page}>
      <SkiTabs />
      <section className={styles.card}>
        <div className={styles.rowHead}>
          <h1 className={styles.h1}>练到哪一步了</h1>
          <div className={styles.choiceRow} role="group" aria-label="双板还是单板">
            {(['ski', 'snowboard'] as Board[]).map((b) => (
              <button key={b} type="button" className={board === b ? styles.choiceOn : styles.choice} aria-pressed={board === b} disabled={saving} onClick={() => board !== b && void change({ action: 'settings', board: b })}>
                {b === 'ski' ? '双板' : '单板'}
              </button>
            ))}
          </div>
        </div>
        <p className={styles.small}>自己觉得到哪一步就选哪一步。练了几天只当参考，不会自动升级。</p>
        {goals.length > 0 && <p className={styles.words}>这个雪季想练：{goals.map((s) => s.name).join('、')}。</p>}
      </section>
      {error && <p className={styles.error}>{error}</p>}
      {groups.map((g) => (
        <section key={g} className={styles.card}>
          <h2 className={styles.h2}>{g === '自己加的' ? g : `${g}能力`}</h2>
          <ul className={styles.skills}>
            {list
              .filter((s) => s.group === g)
              .map((s) => (
                <SkillRow key={s.id} skill={s} log={log} open={open === s.id} toggle={() => setOpen(open === s.id ? null : s.id)} saving={saving} change={change} />
              ))}
          </ul>
        </section>
      ))}
      <AddSkill board={board} saving={saving} change={change} />
    </div>
  )
}

function SkillRow({ skill, log, open, toggle, saving, change }: { skill: Skill; log: LogView; open: boolean; toggle: () => void; saving: boolean; change: Change }) {
  const r = log.skills[skill.id]
  const state = r?.state ?? 'none'
  const f = skillFacts(skill.id, log.days)
  const level = SKILL_STATES.indexOf(state)
  const set = (patch: { state?: typeof state; note?: string; coach?: string; goal?: boolean }) => void change({ action: 'skill', id: skill.id, date: todayInSeattle(), ...patch })
  return (
    <li>
      <button type="button" className={styles.skillRow} aria-expanded={open} onClick={toggle}>
        <span>
          <b>
            {skill.name}
            {r?.goal ? <i className={styles.goalTag}>想练</i> : null}
          </b>
          <small>{f.days ? `练过 ${f.days} 天，最近 ${short(f.last!)}` : '还没练过'}</small>
        </span>
        <span className={styles.level}>
          <small>{STATE_NAME[state]}</small>
          <span className={styles.pips} aria-hidden="true">
            {[1, 2, 3, 4].map((n) => (
              <i key={n} className={n <= level ? styles.pipOn : ''} />
            ))}
          </span>
        </span>
      </button>
      {open && (
        <div className={styles.logForm}>
          <div className={styles.choiceRow} role="group" aria-label={`${skill.name}练到哪一步`}>
            {SKILL_STATES.map((x) => (
              <button key={x} type="button" className={state === x ? styles.choiceOn : styles.choice} aria-pressed={state === x} disabled={saving} onClick={() => set({ state: x })}>
                {STATE_NAME[x]}
              </button>
            ))}
          </div>
          <label className={styles.tick}>
            <input type="checkbox" checked={r?.goal ?? false} disabled={saving} onChange={(e) => set({ goal: e.target.checked })} />
            这个雪季想练它
          </label>
          <Keep label="自己的笔记" value={r?.note ?? ''} save={(note) => set({ note })} />
          <Keep label="教练说的" value={r?.coach ?? ''} save={(coach) => set({ coach })} />
          {f.first && <p className={styles.small}>第一次练是 {short(f.first)}。</p>}
          {!!r?.history.length && (
            <p className={styles.small}>
              {r.history
                .slice(-5)
                .map((h) => `${short(h.date)}改成「${STATE_NAME[h.state]}」`)
                .join('，')}
              。
            </p>
          )}
          {r?.custom && (
            <button type="button" className={styles.textBtn} disabled={saving} onClick={async () => (await ask(`删掉「${skill.name}」？日记里勾过它的也会去掉。`, { yes: '删掉', danger: true })) && change({ action: 'drop-skill', id: skill.id })}>
              删掉这个技能
            </button>
          )}
        </div>
      )}
    </li>
  )
}

/** 写完离开输入框就存。 */
function Keep({ label, value, save }: { label: string; value: string; save: (v: string) => void }) {
  return (
    <label className={styles.line}>
      <span className={styles.formLabel}>{label}</span>
      <input key={value} className={styles.input} defaultValue={value} maxLength={300} placeholder="可以不填" onBlur={(e) => e.target.value.trim() !== value && save(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
    </label>
  )
}

function AddSkill({ board, saving, change }: { board: Board; saving: boolean; change: Change }) {
  const [name, setName] = useState('')
  return (
    <form
      className={`${styles.card} ${styles.logBox}`}
      onSubmit={async (e) => {
        e.preventDefault()
        if (name.trim() && (await change({ action: 'add-skill', id: crypto.randomUUID(), name, board }))) setName('')
      }}
    >
      <input className={styles.input} aria-label="自己加一个技能" value={name} maxLength={30} placeholder="自己加一个技能" onChange={(e) => setName(e.target.value)} />
      <button type="submit" className={styles.ghost} disabled={saving || !name.trim()}>
        加上
      </button>
    </form>
  )
}
