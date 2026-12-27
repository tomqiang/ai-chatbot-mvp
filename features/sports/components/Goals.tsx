'use client'

import { useState } from 'react'
import { Sheet } from '@/features/workout/components/Tools'
import { SKILL_STATES, STATE_NAME } from '@/features/ski/lib/skills'
import { ask } from '@/shared/ui/ask'
import { addDays } from '../lib/dates'
import type { GoalView } from '../lib/goals'
import { METRIC_IDS, METRICS, type Metric } from '../lib/metrics'
import { FAMILY_NAME, type Family } from '../lib/names'
import { useCoach } from './CoachContext'
import s from './coach.module.css'

export function GoalRow({ goal: g, onClick }: { goal: Pick<GoalView, 'title' | 'now' | 'pct' | 'done' | 'left' | 'active' | 'metric' | 'baseline'>; onClick?: () => void }) {
  const unit = METRICS[g.metric].unit
  const now = g.metric === 'own' ? (g.done ? '做到了' : '还没做到') : g.metric === 'ski-skill' ? g.now.note : g.now.value === null ? g.now.note : `现在 ${g.now.value}${unit === '%' ? '%' : ` ${unit}`}（${g.now.note}）`
  const body = (
    <>
      <span className={s.goalTop}>
        <b>{g.title}</b>
        <small>{!g.active ? '停着' : g.done ? '做到了' : g.left}</small>
      </span>
      {g.pct !== null && (
        <span className={s.goalBar} aria-hidden="true">
          <i style={{ width: `${Math.round(g.pct * 100)}%` }} />
        </span>
      )}
      <small>
        {now}
        {g.baseline !== null && METRICS[g.metric].down && g.now.value !== null ? `，定的时候 ${g.baseline}` : ''}
      </small>
    </>
  )
  return onClick ? (
    <button type="button" className={s.goal} onClick={onClick}>
      {body}
    </button>
  ) : (
    <div className={s.goal}>{body}</div>
  )
}

const GROUPS: (Family | 'all')[] = ['golf', 'ski', 'gym', 'all']

/** 定一个目标，或者改、停、删。进度全从记录里数。 */
export function GoalSheet({ goal, today, skills, close, saved }: { goal: GoalView | null; today: string; skills: { id: string; name: string }[]; close: () => void; saved: () => Promise<void> }) {
  const { send, busy } = useCoach()
  const [metric, setMetric] = useState<Metric | null>(goal?.metric ?? null)
  // 「打破 90」存的是 89 杆，给人看还是 90
  const shift = (m: Metric) => (m === 'golf-score' ? 1 : 0)
  const [target, setTarget] = useState(goal ? String(goal.target + shift(goal.metric)) : '')
  const [title, setTitle] = useState(goal?.metric === 'own' ? goal.title : '')
  const [skill, setSkill] = useState(goal?.skill ?? skills[0]?.id ?? '')
  const [deadline, setDeadline] = useState(goal?.deadline ?? '')
  const [id] = useState(() => goal?.id ?? crypto.randomUUID())
  const m = metric ? METRICS[metric] : null
  const n = Number(target)
  const value = metric === 'own' ? 1 : metric ? n - shift(metric) : 0
  const ok = !!m && (metric === 'own' ? !!title.trim() : target !== '' && Number.isFinite(n) && value >= m.min && value <= m.max && (metric !== 'ski-skill' || !!skill))

  async function save(patch: { active?: boolean; doneAt?: string | null } = {}, done = '定好了。') {
    if (!metric) return
    const body = { id, metric, target: value, title: metric === 'own' ? title.trim() : '', skill: metric === 'ski-skill' ? skill : null, deadline: deadline || null, active: goal?.active ?? true, doneAt: goal?.doneAt ?? null, rev: goal?.rev ?? 0, ...patch }
    if (await send({ action: 'goal', goal: body }, done)) {
      await saved()
      close()
    }
  }
  return (
    <Sheet plain title={goal ? goal.title : '定一个目标'} close={close}>
      <form
        className={s.sheet}
        onSubmit={(e) => {
          e.preventDefault()
          if (ok) void save({}, goal ? '改好了。' : '定好了。')
        }}
      >
        {!goal &&
          GROUPS.map((f) => (
            <section key={f}>
              <h3>{f === 'all' ? '总的' : FAMILY_NAME[f]}</h3>
              <div className={s.chips}>
                {METRIC_IDS.filter((k) => METRICS[k].family === f).map((k) => (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={metric === k}
                    onClick={() => {
                      setMetric(k)
                      setTarget(k === 'ski-skill' ? '3' : '')
                    }}
                  >
                    {METRICS[k].name}
                  </button>
                ))}
              </div>
            </section>
          ))}
        {m && metric === 'own' && (
          <section className={s.fields}>
            <label>
              想做到什么
              <input type="text" maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} />
            </label>
          </section>
        )}
        {m && metric === 'ski-skill' && (
          <section>
            <h3>哪个技能，练到哪一步</h3>
            <div className={s.chips}>
              {skills.map((x) => (
                <button key={x.id} type="button" aria-pressed={skill === x.id} onClick={() => setSkill(x.id)}>
                  {x.name}
                </button>
              ))}
            </div>
            <div className={s.chips}>
              {SKILL_STATES.slice(2).map((x) => (
                <button key={x} type="button" aria-pressed={n === SKILL_STATES.indexOf(x)} onClick={() => setTarget(String(SKILL_STATES.indexOf(x)))}>
                  {STATE_NAME[x]}
                </button>
              ))}
            </div>
          </section>
        )}
        {m && metric !== 'own' && metric !== 'ski-skill' && (
          <section>
            <h3>{m.name}</h3>
            <span className={s.num}>
              <input type="number" inputMode="numeric" aria-label={m.name} min={m.min + shift(metric!)} max={m.max + shift(metric!)} value={target} onChange={(e) => setTarget(e.target.value)} />
              {m.unit}
            </span>
            {ok && <p className={s.hint}>{m.say(value)}。</p>}
          </section>
        )}
        {m && (
          <section>
            <h3>到哪天（可以不填）</h3>
            <div className={s.chips}>
              {(
                [
                  [30, '一个月'],
                  [90, '三个月'],
                ] as const
              ).map(([d, name]) => (
                <button key={d} type="button" aria-pressed={deadline === addDays(today, d)} onClick={() => setDeadline(deadline === addDays(today, d) ? '' : addDays(today, d))}>
                  {name}
                </button>
              ))}
              <label className={s.dateInput}>
                选一天
                <input type="date" min={today} value={deadline} onChange={(e) => setDeadline(e.target.value)} />
              </label>
            </div>
          </section>
        )}
        <div className={s.sheetActions}>
          <button type="submit" className={s.primary} disabled={busy || !ok}>
            {goal ? '存好' : '定下'}
          </button>
          {goal?.metric === 'own' && (
            <button type="button" className={s.ghost} disabled={busy} onClick={() => void save({ doneAt: goal.doneAt ? null : today }, goal.doneAt ? '改回来了。' : '做到了，真好。')}>
              {goal.doneAt ? '还没做到' : '做到了'}
            </button>
          )}
        </div>
        {goal && (
          <div className={s.sheetActions}>
            <button type="button" className={s.link} disabled={busy} onClick={() => void save({ active: !goal.active }, goal.active ? '先停着。' : '又开始了。')}>
              {goal.active ? '先停一停' : '接着做'}
            </button>
            <button
              type="button"
              className={s.link}
              disabled={busy}
              onClick={async () => {
                if (!(await ask(`删掉「${goal.title}」这个目标？记录不会动。`, { yes: '删掉', danger: true }))) return
                if (await send({ action: 'drop-goal', id }, '删掉了。')) {
                  await saved()
                  close()
                }
              }}
            >
              删掉
            </button>
          </div>
        )}
      </form>
    </Sheet>
  )
}
