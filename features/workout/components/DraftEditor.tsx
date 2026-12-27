'use client'

import { ask } from '@/shared/ui/ask'
import { useEffect, useId, useState, type CSSProperties, type ReactNode } from 'react'
import { ANGLE_NAMES, ANGLES, CLUBS, GRADES, SPORTS, sportColor, type Sport } from '../lib/constants'
import type { ClimbProblem, Draft, GolfShot, GymSet, Settings } from '../lib/schema'
import { SMALL_LABEL } from '../lib/units'
import { circuitLabel, findCircuit, findGym } from '../lib/climb'
import s from './workout.module.css'
import { useView } from './Tools'
import type { projects } from '../lib/training'

// Editable card for one entry: a fresh AI draft on the log page, or a saved
// entry being changed. Empty numbers are highlighted so they are easy to spot.

export function emptyDraft(sport: Sport, settings: Settings): Draft {
  const key = `m${Date.now()}${Math.random().toString(36).slice(2, 6)}`
  if (sport === 'gym') return { key, sport, gym: { exercise: '', sets: [{ reps: null, weight: null }], weightUnit: settings.weightUnit } }
  if (sport === 'golf')
    return { key, sport, clubMissing: true, golf: { mode: 'range', club: '7号铁', shots: [emptyShot()], distanceUnit: settings.distanceUnit } }
  return { key, sport, climb: { problems: [emptyProblem()] } }
}

const emptyShot = (): GolfShot => ({ carry: null, total: null, ballSpeed: null, launch: null, spin: null, offline: null, height: null, hangTime: null, curve: null })
const emptyProblem = (): ClimbProblem => ({ grade: null, color: null, attempts: null, sent: null, angle: null })

// Problems that must be fixed before saving (empty numbers are allowed).
export function draftProblems(draft: Draft): string[] {
  const out: string[] = []
  if (draft.sport === 'gym') {
    if (!draft.gym.exercise.trim()) out.push(draft.gym.session ? '写一下练了什么' : '写一下动作名')
    if (draft.unknownExercise && !draft.resolution) out.push(`“${draft.unknownExercise}”要新建还是归到已有动作`)
    if (!draft.gym.session && draft.gym.sets.length === 0) out.push('至少要有一组')
  }
  if (draft.sport === 'golf' && draft.golf.mode === 'range') {
    if (draft.clubMissing) out.push('选一下球杆')
    if (draft.golf.shots.length === 0) out.push('至少要有一球')
  }
  return out
}

export function countEmpty(draft: Draft): number {
  if (draft.sport === 'gym') return draft.gym.sets.filter((x) => x.reps === null || x.weight === null).length
  if (draft.sport === 'golf') {
    if (draft.golf.mode === 'round') return draft.golf.score === null ? 1 : 0
    if (draft.golf.mode === 'session') return draft.golf.balls === null && !draft.minutes ? 1 : 0
    return draft.golf.shots.filter((x) => x.carry === null).length
  }
  return draft.climb.problems.filter((p) => (p.grade === null && !p.color) || p.sent === null).length
}

function NumField({
  value,
  onChange,
  placeholder,
  wide,
  allowNegative,
  label,
}: {
  value: number | null
  onChange: (v: number | null) => void
  placeholder?: string
  wide?: boolean
  allowNegative?: boolean
  label: string
}) {
  const [text, setText] = useState(value === null ? '' : String(value))
  useEffect(() => {
    const parsed = text.trim() === '' ? null : Number(text)
    if (parsed !== value) setText(value === null ? '' : String(value))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])
  return (
    <input
      className={`${s.num} ${wide ? s.numWide : ''} ${value === null ? s.miss : ''}`}
      inputMode={allowNegative ? 'text' : 'decimal'}
      aria-label={label}
      placeholder={placeholder ?? '?'}
      value={text}
      onChange={(e) => {
        const t = e.target.value.replace(',', '.')
        setText(t)
        if (t.trim() === '') return onChange(null)
        const n = Number(t)
        if (Number.isFinite(n)) onChange(n)
      }}
    />
  )
}

function Remove({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button type="button" className={s.remove} onClick={onClick} aria-label={label}>
      ×
    </button>
  )
}

// What is filled in for the sport itself. Switching the sport or the way it is
// recorded clears that, so ask first when there is something to lose.
function hasNumbers(d: Draft): boolean {
  if (d.sport === 'gym') return d.gym.exercise.trim() !== '' || d.gym.sets.some((x) => x.weight !== null || x.reps !== null)
  if (d.sport === 'climb') return d.climb.problems.some((p) => p.grade || p.color || p.attempts !== null || p.sent !== null || p.project)
  const g = d.golf
  if (g.mode === 'range') return g.shots.some((shot) => Object.values(shot).some((v) => v !== null && v !== undefined))
  if (g.mode === 'session') return g.balls !== null || !!g.place || g.clubs.length > 0
  return g.score !== null || !!g.course
}
const okToClear = async (filled: boolean) => !filled || ask('切换后，这里已经填的内容会清空。要切换吗？', { yes: '切换' })

export function DraftEditor({
  draft,
  settings,
  onChange,
  header,
  footer,
}: {
  draft: Draft
  settings: Settings
  onChange: (d: Draft) => void
  header?: ReactNode
  footer?: ReactNode
}) {
  const [showAllShots, setShowAllShots] = useState(false)
  const color = sportColor(draft.sport)
  const exerciseNames = settings.exercises.map((e) => e.name)

  const setSport = async (sport: Sport) => {
    if (sport === draft.sport || !(await okToClear(hasNumbers(draft)))) return
    onChange({ ...emptyDraft(sport, settings), key: draft.key, note: draft.note, minutes: draft.minutes })
  }

  return (
    <div className={s.draft} style={{ '--c': color } as CSSProperties}>
      <div className={s.draftHead}>
        <div className={s.sportPick} role="radiogroup" aria-label="运动">
          {SPORTS.map((sp) => (
            <button
              key={sp.id}
              type="button"
              role="radio"
              aria-checked={sp.id === draft.sport}
              className={`${s.sportOpt} ${sp.id === draft.sport ? s.sportOn : ''}`}
              style={{ '--c': sp.color } as CSSProperties}
              onClick={() => setSport(sp.id)}
            >
              {sp.name}
            </button>
          ))}
        </div>
        {header}
      </div>

      {draft.sport === 'gym' && (
        <GymEditor draft={draft} settings={settings} names={exerciseNames} onChange={onChange} />
      )}

      {draft.sport === 'golf' && (
        <div>
          <div className={s.row}>
            <div className={s.toggle}>
              {(['range', 'session', 'round'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  className={draft.golf.mode === mode ? s.toggleOn : ''}
                  onClick={async () => {
                    if (mode === draft.golf.mode || !(await okToClear(hasNumbers(draft)))) return
                    onChange({
                      ...draft,
                      golf:
                        mode === 'range'
                          ? { mode, club: '7号铁', shots: [emptyShot()], distanceUnit: settings.distanceUnit }
                          : mode === 'session'
                            ? { mode, balls: null, place: null, clubs: [] }
                            : { mode, score: null, holes: 18, course: null },
                      clubMissing: mode === 'range',
                    })
                  }}
                >
                  {mode === 'range' ? '逐球数据' : mode === 'session' ? '只记球数' : '下场'}
                </button>
              ))}
            </div>
            {draft.golf.mode === 'range' && (
              <select
                className={`${s.select} ${draft.clubMissing ? s.miss : ''}`}
                aria-label="球杆"
                value={draft.clubMissing ? '' : draft.golf.club}
                onChange={(e) =>
                  draft.golf.mode === 'range' &&
                  onChange({ ...draft, clubMissing: false, golf: { ...draft.golf, club: e.target.value as (typeof CLUBS)[number] } })
                }
              >
                {draft.clubMissing && <option value="">选球杆</option>}
                {CLUBS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            )}
          </div>

          {draft.golf.mode === 'range' ? (
            <>
              <div className={s.shotTable}>
                <div className={s.shotHead}>
                  <span>#</span>
                  <span>Carry</span>
                  <span>Total</span>
                  <span>球速</span>
                  <span>起飞角</span>
                  <span>转速</span>
                  <span>偏左右</span>
                  <span>高度</span>
                  <span>滞空</span>
                  <span>弯曲</span>
                  <span />
                </div>
                {(showAllShots ? draft.golf.shots : draft.golf.shots.slice(0, 8)).map((shot, i) => {
                  const golf = draft.golf
                  if (golf.mode !== 'range') return null
                  const set = (patch: Partial<GolfShot>) =>
                    onChange({ ...draft, golf: { ...golf, shots: golf.shots.map((x, j) => (j === i ? { ...x, ...patch } : x)) } })
                  return (
                    <div key={i} className={s.shotRow}>
                      <span className={s.muted}>{i + 1}</span>
                      <NumField label={`第${i + 1}球 carry`} value={shot.carry} onChange={(v) => set({ carry: v })} />
                      <NumField label={`第${i + 1}球 total`} value={shot.total} onChange={(v) => set({ total: v })} placeholder="–" />
                      <NumField label={`第${i + 1}球球速`} value={shot.ballSpeed} onChange={(v) => set({ ballSpeed: v })} placeholder="–" />
                      <NumField label={`第${i + 1}球起飞角`} value={shot.launch} onChange={(v) => set({ launch: v })} placeholder="–" />
                      <NumField label={`第${i + 1}球转速`} value={shot.spin} onChange={(v) => set({ spin: v })} placeholder="–" />
                      <NumField label={`第${i + 1}球偏左右`} value={shot.offline} onChange={(v) => set({ offline: v })} placeholder="–" allowNegative />
                      <NumField label={`第${i + 1}球高度`} value={shot.height ?? null} onChange={(v) => set({ height: v })} placeholder="–" />
                      <NumField label={`第${i + 1}球滞空秒数`} value={shot.hangTime ?? null} onChange={(v) => set({ hangTime: v })} placeholder="–" />
                      <NumField label={`第${i + 1}球弯曲`} value={shot.curve ?? null} onChange={(v) => set({ curve: v })} placeholder="–" allowNegative />
                      <Remove label={`删掉第${i + 1}球`} onClick={() => onChange({ ...draft, golf: { ...golf, shots: golf.shots.filter((_, j) => j !== i) } })} />
                    </div>
                  )
                })}
              </div>
              <div className={s.row}>
                <button
                  type="button"
                  className={s.linkBtn}
                  onClick={() =>
                    draft.golf.mode === 'range' && onChange({ ...draft, golf: { ...draft.golf, shots: [...draft.golf.shots, emptyShot()] } })
                  }
                >
                  + 加一球
                </button>
                {draft.golf.shots.length > 8 && (
                  <button type="button" className={s.linkBtn} onClick={() => setShowAllShots(!showAllShots)}>
                    {showAllShots ? '收起' : `还有 ${draft.golf.shots.length - 8} 球`}
                  </button>
                )}
                <span className={s.hint}>
                  距离 {settings.distanceUnit} · 球速 mph · 高度和弯曲 {SMALL_LABEL[settings.distanceUnit]} · 滞空 秒 · 偏左为负
                </span>
              </div>
            </>
          ) : draft.golf.mode === 'session' ? (
            <SessionEditor draft={draft} onChange={onChange} />
          ) : (
            <div className={s.row}>
              <label className={s.field}>
                杆数
                <NumField label="杆数" value={draft.golf.score} onChange={(v) => draft.golf.mode === 'round' && onChange({ ...draft, golf: { ...draft.golf, score: v } })} />
              </label>
              <select
                className={s.select}
                aria-label="洞数"
                value={draft.golf.holes ?? ''}
                onChange={(e) =>
                  draft.golf.mode === 'round' &&
                  onChange({ ...draft, golf: { ...draft.golf, holes: e.target.value ? (Number(e.target.value) as 9 | 18) : null } })
                }
              >
                <option value="18">18 洞</option>
                <option value="9">9 洞</option>
                <option value="">洞数未填</option>
              </select>
              <input
                className={s.text}
                placeholder="球场（可不填）"
                value={draft.golf.course ?? ''}
                onChange={(e) => draft.golf.mode === 'round' && onChange({ ...draft, golf: { ...draft.golf, course: e.target.value || null } })}
              />
            </div>
          )}
        </div>
      )}

      {draft.sport === 'climb' && (
        <div>
          <ClimbGymPick draft={draft} settings={settings} onChange={onChange} />
          {draft.climb.problems.map((p, i) => {
            const gym = findGym(settings, draft.climb.gym)
            const set = (patch: Partial<ClimbProblem>) =>
              onChange({ ...draft, climb: { ...draft.climb, problems: draft.climb.problems.map((x, j) => (j === i ? { ...x, ...patch } : x)) } })
            return (
              <div key={i} className={s.climbRow}>
                <select
                  className={`${s.select} ${p.grade === null && !findCircuit(gym, p.color) ? s.miss : ''}`}
                  aria-label={`第${i + 1}条难度`}
                  value={p.grade ? `g:${p.grade}` : p.color ? `c:${p.color}` : ''}
                  onChange={(e) => {
                    const v = e.target.value
                    if (v.startsWith('c:')) set({ color: v.slice(2), grade: null })
                    else if (v.startsWith('g:')) set({ grade: v.slice(2) as ClimbProblem['grade'] })
                    else set({ grade: null, color: null })
                  }}
                >
                  <option value="">难度?</option>
                  {gym && gym.circuits.length > 0 && (
                    <optgroup label={`${gym.name} 的颜色`}>
                      {gym.circuits.map((c) => (
                        <option key={c.color} value={`c:${c.color}`}>
                          {circuitLabel(c)}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {p.color && !p.grade && !findCircuit(gym, p.color) && <option value={`c:${p.color}`}>{p.color}色</option>}
                  <optgroup label="V 级">
                    {GRADES.map((g) => (
                      <option key={g} value={`g:${g}`}>
                        {p.color ? `${p.color} ${g}` : g}
                      </option>
                    ))}
                  </optgroup>
                </select>
                <label className={s.field}>
                  <NumField label={`第${i + 1}条尝试次数`} value={p.attempts} onChange={(v) => set({ attempts: v })} placeholder="–" />
                  次
                </label>
                <div className={`${s.toggle} ${p.sent === null ? s.miss : ''}`}>
                  <button type="button" className={p.sent === true ? s.toggleOn : ''} onClick={() => set({ sent: p.sent === true ? null : true })}>
                    完成
                  </button>
                  <button type="button" className={p.sent === false ? s.toggleOn : ''} onClick={() => set({ sent: p.sent === false ? null : false })}>
                    没完成
                  </button>
                </div>
                <select
                  className={s.select}
                  aria-label={`第${i + 1}条墙型`}
                  value={p.angle ?? ''}
                  onChange={(e) => set({ angle: (e.target.value || null) as ClimbProblem['angle'] })}
                >
                  <option value="">墙型</option>
                  {ANGLES.map((a) => (
                    <option key={a} value={a}>
                      {ANGLE_NAMES[a]}
                    </option>
                  ))}
                </select>
                <ProjectInput value={p.project??''} gym={draft.climb.gym||gym?.name||'未指定场馆'} onChange={project=>set({project})}/>
                <Remove label={`删掉第${i + 1}条`} onClick={() => onChange({ ...draft, climb: { ...draft.climb, problems: draft.climb.problems.filter((_, j) => j !== i) } })} />
              </div>
            )
          })}
          <button
            type="button"
            className={s.linkBtn}
            onClick={() => onChange({ ...draft, climb: { ...draft.climb, problems: [...draft.climb.problems, emptyProblem()] } })}
          >
            + 加一条
          </button>
          {draft.climb.problems.length === 0 && <span className={s.hint}>没记具体的线也可以，只记时长。</span>}
        </div>
      )}

      <div className={s.row}>
        <label className={s.field}>
          时长
          <NumField label="时长分钟" value={draft.minutes ?? null} placeholder="–" onChange={(v) => onChange({ ...draft, minutes: v })} />
          分钟
        </label>
      </div>

      <input
        className={`${s.text} ${s.note}`}
        placeholder="备注（可不填）"
        value={draft.note ?? ''}
        maxLength={300}
        onChange={(e) => onChange({ ...draft, note: e.target.value || null })}
      />

      {footer}
    </div>
  )
}

function GymEditor({
  draft,
  settings,
  names,
  onChange,
}: {
  draft: Extract<Draft, { sport: 'gym' }>
  settings: Settings
  names: string[]
  onChange: (d: Draft) => void
}) {
  const gym = draft.gym
  const listId = `ex-${draft.key}`
  const setSets = (sets: GymSet[]) => onChange({ ...draft, gym: { ...gym, sets } })
  const unknown = draft.unknownExercise
  const modeToggle = (
    <div className={s.toggle}>
      <button
        type="button"
        className={!gym.session ? s.toggleOn : ''}
        onClick={async () => gym.session && (await okToClear(gym.exercise.trim() !== '')) && onChange({ ...draft, gym: { ...gym, session: undefined, exercise: '', sets: [{ reps: null, weight: null }] } })}
      >
        按组记
      </button>
      <button
        type="button"
        className={gym.session ? s.toggleOn : ''}
        onClick={async () => !gym.session && (await okToClear(gym.sets.some((x) => x.weight !== null || x.reps !== null))) && onChange({ ...draft, unknownExercise: null, resolution: undefined, gym: { ...gym, session: true, sets: [] } })}
      >
        只记练了什么
      </button>
    </div>
  )
  if (gym.session) {
    return (
      <div>
        <div className={s.row}>{modeToggle}</div>
        <input
          className={`${s.text} ${s.exercise} ${gym.exercise.trim() ? '' : s.miss}`}
          placeholder="练了什么，比如 腿"
          value={gym.exercise}
          maxLength={60}
          onChange={(e) => onChange({ ...draft, gym: { ...gym, exercise: e.target.value } })}
        />
      </div>
    )
  }
  return (
    <div>
      <div className={s.row}>{modeToggle}</div>
      <input
        className={`${s.text} ${s.exercise} ${gym.exercise.trim() ? '' : s.miss}`}
        list={listId}
        placeholder="动作名，比如 深蹲"
        value={gym.exercise}
        onChange={(e) => onChange({ ...draft, unknownExercise: null, resolution: undefined, gym: { ...gym, exercise: e.target.value } })}
      />
      <datalist id={listId}>
        {names.map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>

      {unknown && (
        <div className={s.ask}>
          <span>“{unknown}”不在你的动作列表里：</span>
          <div className={s.askOpts}>
            <button
              type="button"
              className={draft.resolution === 'new' ? s.askOn : ''}
              onClick={() => onChange({ ...draft, resolution: 'new', gym: { ...gym, exercise: unknown } })}
            >
              新建这个动作
            </button>
            <select
              className={`${s.select} ${typeof draft.resolution === 'object' ? s.askOn : ''}`}
              aria-label="归到已有动作"
              value={typeof draft.resolution === 'object' ? draft.resolution.aliasOf : ''}
              onChange={(e) =>
                e.target.value
                  ? onChange({ ...draft, resolution: { aliasOf: e.target.value }, gym: { ...gym, exercise: e.target.value } })
                  : onChange({ ...draft, resolution: undefined, gym: { ...gym, exercise: unknown } })
              }
            >
              <option value="">归到已有动作…</option>
              {names.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      <div className={s.sets}>
        {gym.sets.map((set, i) => (
          <div key={i} className={s.setRow}>
            <span className={s.setNo}>第 {i + 1} 组</span>
            <NumField label={`第${i + 1}组重量`} value={set.weight} wide onChange={(v) => setSets(gym.sets.map((x, j) => (j === i ? { ...x, weight: v } : x)))} />
            <span className={s.muted}>{settings.weightUnit} ×</span>
            <NumField label={`第${i + 1}组次数`} value={set.reps} onChange={(v) => setSets(gym.sets.map((x, j) => (j === i ? { ...x, reps: v } : x)))} />
            <span className={s.muted}>次</span>
            <Remove label={`删掉第${i + 1}组`} onClick={() => setSets(gym.sets.filter((_, j) => j !== i))} />
          </div>
        ))}
      </div>
      <div className={s.row}>
        <button
          type="button"
          className={s.linkBtn}
          onClick={() => setSets([...gym.sets, gym.sets.at(-1) ? { ...gym.sets.at(-1)! } : { reps: null, weight: null }])}
        >
          + 加一组
        </button>
        <span className={s.hint}>自重的动作重量可以空着</span>
      </div>
    </div>
  )
}

// Golf practice with no numbers per shot: how many balls, where, which clubs.
function SessionEditor({ draft, onChange }: { draft: Extract<Draft, { sport: 'golf' }>; onChange: (d: Draft) => void }) {
  const golf = draft.golf
  if (golf.mode !== 'session') return null
  const set = (patch: { balls?: number | null; place?: string | null; clubs?: Array<(typeof CLUBS)[number]> }) =>
    onChange({ ...draft, golf: { ...golf, ...patch } })
  return (
    <div>
      <div className={s.row}>
        <label className={s.field}>
          <NumField label="球数" value={golf.balls} onChange={(v) => set({ balls: v === null ? null : Math.max(0, Math.round(v)) })} />
          球
        </label>
        <input className={s.text} placeholder="地点，比如 Topgolf（可不填）" value={golf.place ?? ''} maxLength={80} onChange={(e) => set({ place: e.target.value || null })} />
      </div>
      <div className={s.clubPick} role="group" aria-label="用了哪些杆">
        {CLUBS.map((c) => {
          const on = golf.clubs.includes(c)
          return (
            <button
              key={c}
              type="button"
              aria-pressed={on}
              className={on ? s.toggleOn : ''}
              onClick={() => set({ clubs: on ? golf.clubs.filter((x) => x !== c) : [...golf.clubs, c] })}
            >
              {c}
            </button>
          )
        })}
      </div>
      <span className={s.hint}>用了哪些杆可以不选。这种记录不进球杆距离和纪录。</span>
    </div>
  )
}

function ProjectInput({value,gym,onChange}:{value:string;gym:string;onChange:(v:string)=>void}){
  const [show,setShow]=useState(!!value)
  const id=useId()
  const {data}=useView<ReturnType<typeof projects>>(show?'projects':'')
  if(!show)return <button type="button" className={s.linkBtn} onClick={()=>setShow(true)}>＋ 追踪路线</button>
  return <><input className={s.text} aria-label="路线名" list={id} placeholder="路线名 · 同馆同名会合并" maxLength={48} value={value} onChange={e=>onChange(e.target.value)}/>
    <datalist id={id}>{data?.filter(item=>item.gym===gym).map(item=><option key={item.name} value={item.name}/>)}</datalist></>
}

// Which gym a climbing session was at: the home gym unless another is picked.
function ClimbGymPick({ draft, settings, onChange }: { draft: Extract<Draft, { sport: 'climb' }>; settings: Settings; onChange: (d: Draft) => void }) {
  const gyms = settings.gyms ?? []
  const current = !draft.climb.gym || draft.climb.gym === gyms[0]?.name ? '' : draft.climb.gym
  const known = !current || gyms.slice(1).some((g) => g.name === current)
  const gym = findGym(settings, draft.climb.gym)
  return (
    <div className={s.row}>
      <select
        className={s.select}
        aria-label="攀岩馆"
        value={current}
        onChange={(e) => onChange({ ...draft, climb: { ...draft.climb, gym: e.target.value || null } })}
      >
        <option value="">{gyms[0] ? `${gyms[0].name}（常去）` : '没选馆'}</option>
        {gyms.slice(1).map((g) => (
          <option key={g.name} value={g.name}>
            {g.name}
          </option>
        ))}
        {!known && <option value={current}>{current}</option>}
      </select>
      {current && !gym && <span className={s.hint}>这个馆还没有颜色表，可以在设置里加，没加也能按 V 级记。</span>}
    </div>
  )
}
