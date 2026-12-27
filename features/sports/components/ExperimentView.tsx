'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { CLUBS } from '@/features/workout/lib/constants'
import { ask } from '@/shared/ui/ask'
import { Loading, Trouble } from '@/shared/ui/States'
import { groupFacts } from '../lib/clubs'
import { shortDay } from '../lib/dates'
import type { GolfDesk } from '../lib/golfDesk'
import { LOOK } from '../lib/look'
import type { Experiment, ShotGroup } from '../lib/schema'
import { useCoach } from './CoachContext'
import { Shell } from './Shell'
import { useDesk } from './useDesk'
import s from './coach.module.css'

const LOOKS = LOOK.golf_practice
type Draft = Omit<Experiment, 'at'>
type Start = { id?: string; club?: string; goal?: string; change?: string; plan?: string }
const NONE: ShotGroup = { left: 0, straight: 0, right: 0, carry: [], swing: null, note: '' }
const STEPS = ['想试什么', '先照平时打', '只改一处', '比一比', '下结论']

/** 小实验：平时的打一组，只改一处再打一组，数字摆在一起，结论自己下。 */
export function ExperimentView({ start }: { start: Start }) {
  const { desk, error, reload } = useDesk()
  if (!desk) return <Shell look={LOOKS}>{error ? <Trouble onRetry={() => void reload()}>没读出来：{error}</Trouble> : <Loading />}</Shell>
  const old = start.id ? desk.experiments.find((e) => e.id === start.id) : undefined
  if (start.id && !old)
    return (
      <Shell look={LOOKS}>
        <p className={s.hint}>
          这次小实验已经不在了。<Link href="/apps/workout/coach/progress?part=golf">回去看别的</Link>
        </p>
      </Shell>
    )
  return <Edit desk={desk} old={old} start={start} />
}

const balls = (g: ShotGroup) => g.left + g.straight + g.right

function Edit({ desk, old, start }: { desk: GolfDesk; old?: Experiment; start: Start }) {
  const router = useRouter()
  const { send, busy } = useCoach()
  const [e, setE] = useState<Draft>(
    () =>
      old ?? {
        id: crypto.randomUUID(),
        date: desk.today,
        club: (CLUBS as readonly string[]).includes(start.club ?? '') ? (start.club as Draft['club']) : ((desk.clubs[0]?.club as Draft['club']) ?? '7号铁'),
        goal: (start.goal ?? '').slice(0, 120),
        change: (start.change ?? '').slice(0, 200),
        unit: desk.facts.clubs[0]?.unit ?? 'yd',
        a: NONE,
        b: NONE,
        result: null,
        keep: '',
        plan: null,
        rev: 0,
      }
  )
  const [step, setStep] = useState(() => (!old ? 0 : old.result ? 4 : balls(old.b) ? 3 : balls(old.a) ? 2 : 1))
  const set = (patch: Partial<Draft>) => setE((x) => ({ ...x, ...patch }))

  async function go(next: number) {
    if (!(await send({ action: 'experiment', experiment: e }, next > 4 ? '存好了。' : ''))) return
    set({ rev: e.rev + 1 })
    if (next > 4) return router.push('/apps/workout/coach/progress?part=golf')
    setStep(next)
    window.scrollTo(0, 0)
  }
  async function drop() {
    if (!(await ask('删掉这次小实验？', { yes: '删掉', no: '留着', danger: true }))) return
    if (await send({ action: 'drop-experiment', id: e.id }, '删掉了。')) router.push('/apps/workout/coach/progress?part=golf')
  }
  const [a, b] = [groupFacts(e.a), groupFacts(e.b)]
  const few = Math.min(a.balls, b.balls) < 10
  const swings = desk.swings.filter((w) => w.date === e.date)

  return (
    <Shell look={LOOKS}>
      <p className={s.date}>
        小实验 · 第 {step + 1} 步，一共 {STEPS.length} 步
      </p>
      <h1 className={s.h1}>{STEPS[step]}</h1>
      {step > 0 && (
        <p className={s.sum}>
          {shortDay(e.date)}，{e.club}，{e.goal}
        </p>
      )}
      {step === 0 && (
        <>
          <section className={s.q}>
            <h3>用哪支杆</h3>
            <select aria-label="球杆" value={e.club} onChange={(x) => set({ club: x.target.value as Draft['club'] })}>
              {CLUBS.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </section>
          <section className={s.q}>
            <h3>想看到什么变化</h3>
            <input type="text" aria-label="想看到什么变化" maxLength={120} value={e.goal} placeholder="比如：少一点偏右" onChange={(x) => set({ goal: x.target.value })} />
          </section>
          <section className={s.q}>
            <h3>这次只改哪一处</h3>
            <input type="text" aria-label="这次只改哪一处" maxLength={200} value={e.change} placeholder="比如：站位再开一点" onChange={(x) => set({ change: x.target.value })} />
            <p className={s.hint}>一次只改一处，不然不知道是哪一处起的作用。可以打完第一组再填。</p>
          </section>
        </>
      )}
      {step === 1 && <Group key="a" g={e.a} unit={e.unit} swings={swings} set={(a) => set({ a })} hint="先别改动作，照平时打 10 球左右。" />}
      {step === 2 && (
        <>
          <section className={s.q}>
            <h3>只改这一处</h3>
            <input type="text" aria-label="这次只改哪一处" maxLength={200} value={e.change} placeholder="比如：站位再开一点" onChange={(x) => set({ change: x.target.value })} />
          </section>
          <Group key="b" g={e.b} unit={e.unit} swings={swings} set={(b) => set({ b })} hint={`再打 10 球左右，和第一组差不多多${balls(e.a) ? `（第一组 ${balls(e.a)} 球）` : ''}。`} />
        </>
      )}
      {step >= 3 && (
        <>
          <table className={s.table}>
            <thead>
              <tr>
                <th scope="col">
                  <span className={s.dim}>和平时比</span>
                </th>
                <th scope="col">平时</th>
                <th scope="col">改了以后</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">直的</th>
                <td>{a.balls ? `${e.a.straight}/${a.balls}` : '没记'}</td>
                <td>{b.balls ? `${e.b.straight}/${b.balls}` : '没记'}</td>
              </tr>
              <tr>
                <th scope="row">偏左 / 偏右</th>
                <td>
                  {e.a.left} / {e.a.right}
                </td>
                <td>
                  {e.b.left} / {e.b.right}
                </td>
              </tr>
              {(a.carry !== null || b.carry !== null) && (
                <tr>
                  <th scope="row">落点距离</th>
                  <td>{a.carry === null ? '没记' : `${a.carry} ${e.unit}（${a.carries} 球）`}</td>
                  <td>{b.carry === null ? '没记' : `${b.carry} ${e.unit}（${b.carries} 球）`}</td>
                </tr>
              )}
              {a.spread !== null && b.spread !== null && (
                <tr>
                  <th scope="row">前后差</th>
                  <td>
                    {a.spread} {e.unit}
                  </td>
                  <td>
                    {b.spread} {e.unit}
                  </td>
                </tr>
              )}
              {(e.a.note || e.b.note) && (
                <tr>
                  <th scope="row">感觉</th>
                  <td>{e.a.note || '没写'}</td>
                  <td>{e.b.note || '没写'}</td>
                </tr>
              )}
            </tbody>
          </table>
          {e.change && <p className={s.reasons}>改的是：{e.change}</p>}
          <p className={s.hint}>{few ? '有一组不到 10 球，差一两球就会差很多，先别急着下结论，换一天再试一次更准。' : '一次的差别可能只是运气，换一天再试一次，两次都一样才比较可信。'}</p>
          {step === 4 && (
            <>
              <section className={s.q}>
                <h3>你觉得管用吗</h3>
                <div className={s.chips}>
                  {(['worked', 'not', 'unclear'] as const).map((r) => (
                    <button key={r} type="button" aria-pressed={e.result === r} onClick={() => set({ result: e.result === r ? null : r })}>
                      {{ worked: '管用', not: '不管用', unclear: '看不出来' }[r]}
                    </button>
                  ))}
                </div>
              </section>
              <section className={s.q}>
                <h3>记一句</h3>
                <input type="text" aria-label="记一句" maxLength={300} value={e.keep} placeholder="下次怎么做（可以不填）" onChange={(x) => set({ keep: x.target.value })} />
              </section>
            </>
          )}
        </>
      )}
      <div className={s.actions}>
        <button type="button" className={s.primary} disabled={busy || !e.goal.trim()} onClick={() => void go(step + 1)}>
          {busy ? '正在存…' : step === 4 ? '存好' : `下一步：${STEPS[step + 1]}`}
        </button>
        {step > 0 && (
          <button type="button" className={s.ghost} disabled={busy} onClick={() => setStep(step - 1)}>
            上一步
          </button>
        )}
      </div>
      {step === 0 && !e.goal.trim() && <p className={s.hint}>先写一下想看到什么变化。</p>}
      {(old || e.rev > 0) && (
        <button type="button" className={s.link} disabled={busy} onClick={() => void drop()}>
          删掉这次小实验
        </button>
      )}
    </Shell>
  )
}

/** 一组球：每打一球点一下方向，有测距就再填距离。 */
function Group({ g, unit, swings, set, hint }: { g: ShotGroup; unit: string; swings: GolfDesk['swings']; set: (g: ShotGroup) => void; hint: string }) {
  const [typed, setTyped] = useState(g.carry.join(' '))
  const SIDES = [
    ['left', '偏左'],
    ['straight', '直的'],
    ['right', '偏右'],
  ] as const
  return (
    <>
      <p className={s.reasons}>{hint}每打一球点一下。</p>
      <div className={s.three}>
        {SIDES.map(([k, name]) => (
          <div key={k}>
            <button type="button" className={k === 'straight' ? s.hit : s.miss} disabled={g[k] >= 200} onClick={() => set({ ...g, [k]: g[k] + 1 })}>
              <b>{g[k]}</b>
              {name}
            </button>
            <button type="button" className={s.link} disabled={!g[k]} aria-label={`${name}少一球`} onClick={() => set({ ...g, [k]: g[k] - 1 })}>
              少一球
            </button>
          </div>
        ))}
      </div>
      <section className={s.q}>
        <h3>每球的落点距离（可以不填）</h3>
        <input
          type="text"
          inputMode="decimal"
          aria-label="每球的落点距离，用空格隔开"
          value={typed}
          placeholder="用空格隔开，比如 142 150 147"
          onChange={(x) => {
            setTyped(x.target.value)
            const list = x.target.value.split(/[^\d.]+/).map(Number)
            set({ ...g, carry: list.filter((n) => n >= 1 && n <= 500).slice(0, 60) })
          }}
        />
        {typed.trim() && (
          <p className={s.hint}>
            读到 {g.carry.length} 球，单位 {unit}。
          </p>
        )}
      </section>
      {swings.length > 0 && (
        <section className={s.q}>
          <h3>这组录的挥杆（可以不选）</h3>
          <div className={s.chips}>
            {swings.map((w) => (
              <button key={w.id} type="button" aria-pressed={g.swing === w.id} onClick={() => set({ ...g, swing: g.swing === w.id ? null : w.id })}>
                {w.club} {w.swings.length} 杆{w.note ? `，${w.note}` : ''}
              </button>
            ))}
          </div>
        </section>
      )}
      <section className={s.q}>
        <h3>自己的感觉</h3>
        <input type="text" aria-label="自己的感觉" maxLength={200} value={g.note} placeholder="可以不填" onChange={(x) => set({ ...g, note: x.target.value })} />
      </section>
    </>
  )
}
