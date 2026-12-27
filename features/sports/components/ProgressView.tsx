'use client'

import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'
import { Loading, Trouble } from '@/shared/ui/States'
import type { ClubDay, ClubView } from '../lib/clubs'
import { duration, relativeDay, shortDay } from '../lib/dates'
import type { GoalView } from '../lib/goals'
import type { GolfDesk } from '../lib/golfDesk'
import { LOOK } from '../lib/look'
import { sportsApi } from './CoachContext'
import { GoalRow, GoalSheet } from './Goals'
import { Shell } from './Shell'
import { useDesk } from './useDesk'
import s from './coach.module.css'

const RESULT = { worked: '管用', not: '不管用', unclear: '看不出来' }

interface Data {
  today: string
  goals: GoalView[]
  strength: { id: string; title: string; detail: string; pct: number; done: boolean }[]
  ski: { days: number; minutes: number; goal: number | null; months: { month: number; days: number }[]; skills: { id: string; name: string; state: string; goal: boolean; days: number }[]; list: { id: string; name: string }[] }
  gym: { perWeek: number | null; weeks: { from: string; times: number; legs: number }[] }
  body: { date: string; legs: number | null; overall: number | null; sleep: number | null }[]
  missing: string[]
}
const PARTS = [
  ['goals', '目标'],
  ['golf', '高尔夫'],
  ['ski', '滑雪'],
  ['gym', '健身'],
] as const
type Part = (typeof PARTS)[number][0]

/** 进步：先看目标，再一种一种看。高尔夫的材料多，点开才读。 */
export function ProgressView({ part: first }: { part?: string }) {
  const [part, setPart] = useState<Part>(PARTS.find(([id]) => id === first)?.[0] ?? 'goals')
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState('')
  const load = useCallback(async () => {
    setError('')
    try {
      setData(await sportsApi<Data>('/api/sports/progress'))
    } catch (e) {
      setError((e as Error).message)
    }
  }, [])
  useEffect(() => void load(), [load])
  return (
    <Shell look={part === 'golf' ? LOOK.golf_practice : part === 'ski' ? LOOK.ski : part === 'gym' ? LOOK.gym : LOOK.custom}>
      <div className={s.chips} role="group" aria-label="看哪一块">
        {PARTS.map(([id, name]) => (
          <button key={id} type="button" aria-pressed={part === id} onClick={() => setPart(id)}>
            {name}
          </button>
        ))}
      </div>
      {part === 'golf' ? <Golf /> : !data ? error ? <Trouble onRetry={() => void load()}>没读出来：{error}</Trouble> : <Loading /> : part === 'goals' ? <Goals data={data} reload={load} /> : part === 'ski' ? <Ski data={data} /> : <Gym data={data} />}
      {part !== 'golf' && !!data?.missing.length && <p className={s.hint}>{data.missing.join('、')}这次没读出来。</p>}
    </Shell>
  )
}

function Goals({ data, reload }: { data: Data; reload: () => Promise<void> }) {
  const [open, setOpen] = useState<GoalView | 'new' | null>(null)
  return (
    <>
      <h1 className={s.h1}>目标</h1>
      {data.goals.length === 0 && <p className={s.hint}>还没有目标。定一个，进度会从你的记录里自己数。</p>}
      <div className={s.cols}>
        <div>
          {data.goals.map((g) => (
            <GoalRow key={g.id} goal={g} onClick={() => setOpen(g)} />
          ))}
          <div className={s.actions}>
            <button type="button" className={s.small} onClick={() => setOpen('new')}>
              定一个目标
            </button>
          </div>
        </div>
        <div>
          {data.strength.length > 0 && (
            <section className={s.block}>
              <header>
                <h2>健身记录里的目标</h2>
                <Link href="/apps/workout/progress">去改</Link>
              </header>
              {data.strength.map((g) => (
                <div key={g.id} className={s.goal}>
                  <span className={s.goalTop}>
                    <b>{g.title}</b>
                    <small>{g.done ? '做到了' : ''}</small>
                  </span>
                  <span className={s.goalBar} aria-hidden="true">
                    <i style={{ width: `${Math.round(g.pct * 100)}%` }} />
                  </span>
                  <small>{g.detail}</small>
                </div>
              ))}
            </section>
          )}
          {data.body.length > 1 && (
            <section className={s.block}>
              <header>
                <h2>这两周的身体</h2>
              </header>
              <ul className={s.notes}>
                {[...data.body].reverse().map((b) => (
                  <li key={b.date}>
                    {relativeDay(b.date, data.today)}：{[b.legs ? `腿累 ${b.legs}/5` : '', b.overall ? `整体 ${b.overall}/5` : '', b.sleep ? `睡眠 ${b.sleep}/5` : ''].filter(Boolean).join('，') || '记过'}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
      {open && <GoalSheet goal={open === 'new' ? null : open} today={data.today} skills={data.ski.list} close={() => setOpen(null)} saved={reload} />}
    </>
  )
}

function Ski({ data }: { data: Data }) {
  const k = data.ski
  const most = Math.max(1, ...k.months.map((m) => m.days))
  return (
    <>
      <h1 className={s.h1}>滑雪</h1>
      <p className={s.big}>
        {k.days}
        <small>
          天{k.minutes ? `，${duration(k.minutes)}` : ''}
          {k.goal ? `，目标 ${k.goal} 天` : ''}
        </small>
      </p>
      <div className={s.cols}>
        <section className={s.block}>
          <header>
            <h2>每个月</h2>
          </header>
          <Bars list={k.months.map((m) => ({ key: String(m.month), name: `${m.month}月`, value: m.days }))} most={most} unit="天" />
        </section>
        <section className={s.block}>
          <header>
            <h2>技能</h2>
            <Link href="/apps/ski/skills">全部</Link>
          </header>
          {k.skills.length === 0 ? (
            <p className={s.hint}>还没评过。练到哪一步自己选。</p>
          ) : (
            <ul className={s.outList}>
              {k.skills.map((x) => (
                <li key={x.id}>
                  <span>
                    <b>{x.name}</b>
                    {x.goal ? '，想练' : ''}
                  </span>
                  <span>
                    {x.state}
                    {x.days ? `，练过 ${x.days} 天` : ''}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      <div className={s.actions}>
        <Link href="/apps/ski/season" className={s.small}>
          看雪季总结
        </Link>
      </div>
    </>
  )
}

function Gym({ data }: { data: Data }) {
  const { weeks, perWeek } = data.gym
  const now = weeks[weeks.length - 1]
  return (
    <>
      <h1 className={s.h1}>健身</h1>
      <p className={s.big}>
        {now.times}
        <small>这周几次{perWeek ? `，目标 ${perWeek} 次` : ''}</small>
      </p>
      <section className={s.block}>
        <header>
          <h2>最近 8 周</h2>
        </header>
        <Bars list={weeks.map((w) => ({ key: w.from, name: `${Number(w.from.slice(5, 7))}/${Number(w.from.slice(8))}`, value: w.times }))} most={Math.max(1, perWeek ?? 0, ...weeks.map((w) => w.times))} unit="次" />
        <p className={s.hint}>下面写的是周一的日期。8 周里练腿 {weeks.reduce((n, w) => n + w.legs, 0)} 次。</p>
      </section>
      <div className={s.actions}>
        <Link href="/apps/workout/progress" className={s.small}>
          看重量和肌群
        </Link>
      </div>
    </>
  )
}

/** 小柱子，数字直接写在上面，不用点就能读。 */
function Bars({ list, most, unit }: { list: { key: string; name: string; value: number }[]; most: number; unit: string }) {
  return (
    <ol className={s.bars}>
      {list.map((b) => (
        <li key={b.key} aria-label={`${b.name} ${b.value} ${unit}`}>
          <b aria-hidden="true">{b.value || ''}</b>
          <i style={{ height: `${Math.max(2, (b.value / most) * 100)}%` }} aria-hidden="true" />
          <small aria-hidden="true">{b.name}</small>
        </li>
      ))}
    </ol>
  )
}

function Golf() {
  const { desk, error, reload } = useDesk()
  if (!desk) return error ? <Trouble onRetry={() => void reload()}>没读出来：{error}</Trouble> : <Loading />
  return (
    <>
      <h1 className={s.h1}>高尔夫</h1>
      {desk.missing.length > 0 && <p className={s.hint}>{desk.missing.join('、')}这次没读出来。</p>}
      <div className={s.cols}>
        <div>
          <Scores desk={desk} />
          <Chances desk={desk} />
          <Effects desk={desk} />
        </div>
        <div>
          <Clubs clubs={desk.clubs} />
          <Experiments desk={desk} />
        </div>
      </div>
    </>
  )
}

function Scores({ desk }: { desk: GolfDesk }) {
  const f = desk.form
  if (!f)
    return (
      <p className={s.hint}>
        还没有打完的一场。<Link href="/apps/golf#play">开始下场</Link>
      </p>
    )
  return (
    <section className={s.block}>
      <header>
        <h2>{f.holes} 洞成绩</h2>
      </header>
      <p className={s.big}>
        {f.average}
        <small>最近 {f.of} 场平均</small>
      </p>
      <p className={s.sum}>
        {[f.was !== null ? `再往前 ${f.wasOf} 场平均 ${f.was}` : '', desk.best && f.holes === 18 ? `最好 ${desk.best}` : '', desk.target && f.holes === 18 ? `目标 ${desk.target}` : ''].filter(Boolean).join('，')}
      </p>
    </section>
  )
}

function Chances({ desk }: { desk: GolfDesk }) {
  return (
    <section className={s.block}>
      <header>
        <h2>最值得练的</h2>
      </header>
      {desk.chances.length === 0 ? (
        <p className={s.hint}>逐洞记一场分，这里就会说哪里最值得练。</p>
      ) : (
        <ul className={s.rows}>
          {desk.chances.map((c) => (
            <li key={c.id}>
              <Link href={`/apps/workout/coach/practice?focus=${c.id}`} className={s.row}>
                <span className={s.rowTwo}>
                  <b>{c.title}</b>
                  <small>{c.fact}</small>
                </span>
                <span className={s.rowEnd}>
                  <small>去练</small>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <div className={s.actions}>
        <Link href="/apps/workout/coach/practice" className={s.small}>
          安排练习
        </Link>
      </div>
    </section>
  )
}

function Effects({ desk }: { desk: GolfDesk }) {
  const waiting = desk.plans.some((p) => p.status === 'completed' && p.practice)
  if (!desk.effects.length && !waiting) return null
  return (
    <section className={s.block}>
      <header>
        <h2>练之前和之后</h2>
      </header>
      {desk.effects.length === 0 ? (
        <p className={s.hint}>练完以后再逐洞记一场，这里就能比。</p>
      ) : (
        <>
          <ul className={s.outList}>
            {desk.effects.map((e) => (
              <li key={e.plan}>
                <span>
                  <b>{e.text}</b>
                  <br />
                  <Link href={`/apps/workout/coach/practice/${e.plan}`}>{shortDay(e.date)} 的练习</Link>
                </span>
              </li>
            ))}
          </ul>
          <p className={s.hint}>场次少，场地和天气也会变，所以这只是前后的数，不等于是练出来的。</p>
        </>
      )}
    </section>
  )
}

const side = (d: ClubDay) => (d.sided >= 5 ? `偏右 ${d.right}，偏左 ${d.left}，共 ${d.sided} 球` : '没记够')

function Clubs({ clubs }: { clubs: ClubView[] }) {
  const [at, setAt] = useState(0)
  if (!clubs.length)
    return (
      <section className={s.block}>
        <header>
          <h2>每支杆</h2>
        </header>
        <p className={s.hint}>
          在<Link href="/apps/workout">健身记录</Link>里传一张测距仪或者练习场屏幕的截图，这里就会比最近三次。
        </p>
      </section>
    )
  const c = clubs[Math.min(at, clubs.length - 1)]
  const names = [...new Set(c.days.flatMap((d) => d.extra.map((x) => x.name)))]
  return (
    <section className={s.block}>
      <header>
        <h2>每支杆</h2>
        <small>最近 {c.days.length} 次</small>
      </header>
      <div className={s.chips} role="group" aria-label="看哪支杆">
        {clubs.map((x, i) => (
          <button key={x.club} type="button" aria-pressed={x === c} onClick={() => setAt(i)}>
            {x.club}
          </button>
        ))}
      </div>
      <div className={s.scroll}>
        <table className={s.table}>
          <thead>
            <tr>
              <th scope="col">{c.club}</th>
              {c.days.map((d) => (
                <th key={d.date} scope="col">
                  {shortDay(d.date)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <Line name="落点距离" days={c.days} get={(d) => (d.carry === null ? null : `${d.carry} ${d.unit}`)} of={(d) => d.shots} />
            <Line name="前后差" days={c.days} get={(d) => (d.spread === null ? null : `${d.spread} ${d.unit}`)} of={(d) => d.shots} />
            <Line name="左右" days={c.days} get={side} of={() => null} />
            {names.map((n) => (
              <Line key={n} name={n} days={c.days} get={(d) => pick(d, n)} of={(d) => d.extra.find((x) => x.name === n)?.of ?? null} />
            ))}
            <Line name="挥杆" days={c.days} get={(d) => (d.swing ? `节奏 ${d.swing.tempo?.toFixed(1) ?? '没有'}` : null)} of={(d) => d.swing?.of ?? null} unit="杆" />
          </tbody>
        </table>
      </div>
      <Say title="记下来的" list={c.seen} />
      <Say title="可能有关的" list={c.maybe} />
      {c.tries.length > 0 && (
        <>
          <h3 className={s.h3}>可以自己试试</h3>
          <ul className={s.outList}>
            {c.tries.map((t) => (
              <li key={t.goal}>
                <span>
                  <b>{t.goal}</b>
                  <br />
                  {t.change}
                </span>
                <Link className={s.small} href={`/apps/workout/coach/experiment?club=${encodeURIComponent(c.club)}&goal=${encodeURIComponent(t.goal)}`}>
                  试一次
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className={s.hint}>数字都是中位数，括号里是球数。</p>
    </section>
  )
}
const pick = (d: ClubDay, name: string) => {
  const x = d.extra.find((e) => e.name === name)
  return x ? `${x.value} ${x.unit}` : null
}
function Line({ name, days, get, of, unit = '' }: { name: string; days: ClubDay[]; get: (d: ClubDay) => string | null; of: (d: ClubDay) => number | null; unit?: string }) {
  if (days.every((d) => get(d) === null)) return null
  return (
    <tr>
      <th scope="row">{name}</th>
      {days.map((d) => {
        const v = get(d)
        const n = of(d)
        return (
          <td key={d.date}>
            {v ?? '没记'}
            {v !== null && n !== null && (
              <small>
                （{n}
                {unit}）
              </small>
            )}
          </td>
        )
      })}
    </tr>
  )
}
function Say({ title, list }: { title: string; list: string[] }) {
  if (!list.length) return null
  return (
    <>
      <h3 className={s.h3}>{title}</h3>
      <ul className={s.notes}>
        {list.map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ul>
    </>
  )
}

function Experiments({ desk }: { desk: GolfDesk }) {
  return (
    <section className={s.block}>
      <header>
        <h2>小实验</h2>
      </header>
      {desk.experiments.length === 0 && <p className={s.hint}>只改一处，前后各打 10 球，看看管不管用。</p>}
      <ul className={s.rows}>
        {desk.experiments.slice(0, 8).map((e) => (
          <li key={e.id}>
            <Link href={`/apps/workout/coach/experiment?id=${e.id}`} className={s.row}>
              <span className={s.rowTwo}>
                <b>{e.goal}</b>
                <small>{[shortDay(e.date), e.club, e.change].filter(Boolean).join('，')}</small>
              </span>
              <span className={s.rowEnd}>
                <small>{e.result ? RESULT[e.result] : '还没做完'}</small>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <div className={s.actions}>
        <Link href="/apps/workout/coach/experiment" className={s.small}>
          做一个小实验
        </Link>
      </div>
    </section>
  )
}
