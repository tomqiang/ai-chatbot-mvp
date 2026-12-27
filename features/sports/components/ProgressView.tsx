'use client'

import Link from 'next/link'
import { useState } from 'react'
import { Loading, Trouble } from '@/shared/ui/States'
import type { ClubDay, ClubView } from '../lib/clubs'
import { shortDay } from '../lib/dates'
import type { GolfDesk } from '../lib/golfDesk'
import { LOOK } from '../lib/look'
import { Shell } from './Shell'
import { useDesk } from './useDesk'
import s from './coach.module.css'

const RESULT = { worked: '管用', not: '不管用', unclear: '看不出来' }

/** 进步。现在是高尔夫这一块。 */
export function ProgressView() {
  const { desk, error, reload } = useDesk()
  if (!desk) return <Shell look={LOOK.golf_practice}>{error ? <Trouble onRetry={() => void reload()}>没读出来：{error}</Trouble> : <Loading />}</Shell>
  return (
    <Shell look={LOOK.golf_practice}>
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
    </Shell>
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
