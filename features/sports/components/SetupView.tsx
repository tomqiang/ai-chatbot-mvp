'use client'

import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Loading, Trouble } from '@/shared/ui/States'
import { FOCUS } from '@/public/golf/focus.mjs'
import { duration } from '../lib/dates'
import { AREA_IDS, FAMILIES, FAMILY_NAME, GOLF_AREAS } from '../lib/names'
import type { Profile } from '../lib/schema'
import { sportsApi, useCoach } from './CoachContext'
import { Shell } from './Shell'
import s from './coach.module.css'

interface Setup {
  profile: Profile
  usual: string | null
  courses: { id: string; name: string; city: string }[]
  exercises: string[]
}

const DAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
const ORDER = [1, 2, 3, 4, 5, 6, 0]
const LENGTHS = [30, 45, 60, 90, 120, 180, 240, 300]
const SKI_AREA: Record<(typeof AREA_IDS)[number], string> = { west: 'West', central: 'Central', silverfir: 'Silver Fir', east: 'East', alpental: 'Alpental' }

const flip = <T,>(list: T[], x: T) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x])

function Q({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className={s.q}>
      <h3>{title}</h3>
      {hint && <p className={s.hint}>{hint}</p>}
      {children}
    </section>
  )
}

function Num({ value, onChange, min, max, unit, label }: { value: number | null; onChange: (n: number | null) => void; min: number; max: number; unit: string; label: string }) {
  const [text, setText] = useState(value === null ? '' : String(value))
  return (
    <span className={s.num}>
      <input
        type="number"
        inputMode="numeric"
        aria-label={label}
        min={min}
        max={max}
        value={text}
        placeholder="不填"
        onChange={(e) => {
          setText(e.target.value)
          const n = Math.round(Number(e.target.value))
          onChange(e.target.value === '' || !Number.isFinite(n) ? null : Math.min(max, Math.max(min, n)))
        }}
        onBlur={() => setText(value === null ? '' : String(value))}
      />
      {unit}
    </span>
  )
}

function Lengths({ value, onChange }: { value: number | null; onChange: (n: number | null) => void }) {
  return (
    <div className={s.chips}>
      {LENGTHS.map((n) => (
        <button key={n} type="button" aria-pressed={value === n} onClick={() => onChange(value === n ? null : n)}>
          {duration(n)}
        </button>
      ))}
    </div>
  )
}

export function SetupView() {
  const router = useRouter()
  const { send, busy } = useCoach()
  const [setup, setSetup] = useState<Setup | null>(null)
  const [p, setP] = useState<Profile | null>(null)
  const [error, setError] = useState('')
  const load = useCallback(async () => {
    setError('')
    try {
      const got = await sportsApi<Setup>('/api/sports')
      setSetup(got)
      setP(got.profile)
    } catch (e) {
      setError((e as Error).message)
    }
  }, [])
  useEffect(() => void load(), [load])

  if (!setup || !p) return <Shell>{error ? <Trouble onRetry={() => void load()}>没读出来：{error}</Trouble> : <Loading />}</Shell>
  const golf = (patch: Partial<Profile['golf']>) => setP({ ...p, golf: { ...p.golf, ...patch } })
  const ski = (patch: Partial<Profile['ski']>) => setP({ ...p, ski: { ...p.ski, ...patch } })
  const gym = (patch: Partial<Profile['gym']>) => setP({ ...p, gym: { ...p.gym, ...patch } })
  const course = p.golf.courses[0] ?? ''
  const usual = setup.courses.find((c) => c.id === setup.usual)

  const save = async () => {
    if (await send({ action: 'profile', profile: { ...p, setup: 'done' } }, '存好了，建议按这个排。')) {
      document.cookie = `coach-home=${p.homeCard ? 'on' : 'off'}; path=/; max-age=31536000; samesite=lax`
      router.push('/apps/workout/coach')
    }
  }

  return (
    <Shell>
      <h1 className={s.h1}>教练设置</h1>
      <p className={s.hint}>都可以不填。没填的，就只看你在几个 app 里的记录。</p>

      <Q title="你最看重哪几项" hint="按先后点，点一下选上，再点去掉。">
        <div className={s.chips}>
          {FAMILIES.map((f) => {
            const at = p.priorities.indexOf(f)
            return (
              <button key={f} type="button" aria-pressed={at >= 0} onClick={() => setP({ ...p, priorities: flip(p.priorities, f) })}>
                {at >= 0 ? `${at + 1} ` : ''}
                {FAMILY_NAME[f]}
              </button>
            )
          })}
        </div>
      </Q>
      <Q title="哪几天一般有空运动">
        <div className={s.chips}>
          {ORDER.map((d) => (
            <button key={d} type="button" aria-pressed={p.days.includes(d)} onClick={() => setP({ ...p, days: flip(p.days, d) })}>
              {DAYS[d]}
            </button>
          ))}
        </div>
      </Q>
      <Q title="平时一次有多久">
        <Lengths value={p.minutes} onChange={(minutes) => setP({ ...p, minutes })} />
      </Q>

      <details className={s.more}>
        <summary>高尔夫</summary>
        <Q title="常去的球场" hint={usual && !course ? `没选的话，按你记得最多的 ${usual.name} 看天气和日落。` : undefined}>
          <select aria-label="常去的球场" value={course} onChange={(e) => golf({ courses: e.target.value ? [e.target.value, ...p.golf.courses.filter((c) => c !== e.target.value && c !== course)] : [] })}>
            <option value="">不选</option>
            {setup.courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}（{c.city}）
              </option>
            ))}
          </select>
        </Q>
        <Q title="常去的练习场">
          <input type="text" aria-label="常去的练习场" maxLength={120} value={p.golf.ranges} placeholder="不填" onChange={(e) => golf({ ranges: e.target.value })} />
        </Q>
        <Q title="想改进哪里" hint="选了就先按第一个练。没选就看记分卡。">
          <div className={s.chips}>
            {GOLF_AREAS.map((a) => (
              <button key={a} type="button" aria-pressed={p.golf.improve.includes(a)} onClick={() => golf({ improve: flip(p.golf.improve, a) })}>
                {FOCUS[a]}
              </button>
            ))}
          </div>
        </Q>
        <Q title="目标和次数">
          <div className={s.nums}>
            <label>18 洞目标<Num label="18 洞目标杆数" value={p.golf.target} min={60} max={150} unit="杆" onChange={(target) => golf({ target })} /></label>
            <label>每周练习<Num label="每周练习几次" value={p.golf.practicePerWeek} min={0} max={14} unit="次" onChange={(practicePerWeek) => golf({ practicePerWeek })} /></label>
            <label>每周下场<Num label="每周下场几次" value={p.golf.roundsPerWeek} min={0} max={14} unit="次" onChange={(roundsPerWeek) => golf({ roundsPerWeek })} /></label>
            <label>一场最多花<Num label="一场最多花多少钱" value={p.golf.budget} min={0} max={2000} unit="美元" onChange={(budget) => golf({ budget })} /></label>
          </div>
        </Q>
        <Q title="一次练习多久">
          <Lengths value={p.golf.practiceMinutes} onChange={(practiceMinutes) => golf({ practiceMinutes })} />
        </Q>
        <label className={s.check}>
          <input type="checkbox" checked={p.golf.indoor} onChange={(e) => golf({ indoor: e.target.checked })} />
          下雨也有带棚或室内的地方练
        </label>
      </details>

      <details className={s.more}>
        <summary>滑雪</summary>
        <Q title="喜欢去哪个区" hint="那天开着的话先推荐它。">
          <div className={s.chips}>
            {AREA_IDS.map((a) => (
              <button key={a} type="button" aria-pressed={p.ski.areas.includes(a)} onClick={() => ski({ areas: flip(p.ski.areas, a) })}>
                {SKI_AREA[a]}
              </button>
            ))}
          </div>
        </Q>
        <Q title="这季目标">
          <div className={s.nums}>
            <label>滑雪天数<Num label="这季想滑几天" value={p.ski.goalDays} min={1} max={200} unit="天" onChange={(goalDays) => ski({ goalDays })} /></label>
          </div>
        </Q>
        <Q title="一次滑多久">
          <Lengths value={p.ski.minutes} onChange={(minutes) => ski({ minutes })} />
        </Q>
      </details>

      <details className={s.more}>
        <summary>健身</summary>
        <Q title="每周几次">
          <div className={s.nums}>
            <label>健身<Num label="每周健身几次" value={p.gym.perWeek} min={0} max={14} unit="次" onChange={(perWeek) => gym({ perWeek })} /></label>
          </div>
        </Q>
        <Q title="一次多久">
          <Lengths value={p.gym.minutes} onChange={(minutes) => gym({ minutes })} />
        </Q>
        {setup.exercises.length > 0 && (
          <Q title="不想被推荐的动作">
            <div className={s.chips}>
              {setup.exercises.map((x) => (
                <button key={x} type="button" aria-pressed={p.gym.avoid.includes(x)} onClick={() => gym({ avoid: flip(p.gym.avoid, x).slice(-30) })}>
                  {x}
                </button>
              ))}
            </div>
          </Q>
        )}
      </details>

      <details className={s.more}>
        <summary>别的</summary>
        <Q title="室外还是室内">
          <div className={s.chips}>
            {(['any', 'outdoor', 'indoor'] as const).map((x) => (
              <button key={x} type="button" aria-pressed={p.outdoors === x} onClick={() => setP({ ...p, outdoors: x })}>
                {{ any: '都行', outdoor: '更想在室外', indoor: '更想在室内' }[x]}
              </button>
            ))}
          </div>
        </Q>
        <label className={s.check}>
          <input type="checkbox" checked={p.homeCard} onChange={(e) => setP({ ...p, homeCard: e.target.checked })} />
          在应用中心首页显示今天的建议
        </label>
        <label className={s.check}>
          <input type="checkbox" checked={p.askBody} onChange={(e) => setP({ ...p, askBody: e.target.checked })} />
          问我腿累不累
        </label>
      </details>

      <div className={s.sticky}>
        <button type="button" className={s.primary} disabled={busy} onClick={() => void save()}>
          存好
        </button>
      </div>
    </Shell>
  )
}
