'use client'

import Link from 'next/link'
import { useState } from 'react'
import { Loading, Trouble } from '@/shared/ui/States'
import { AREAS, todayInSeattle } from '../lib/pass'
import { changeText, seasonName, seasonOf, seasons, seasonStats, THIS_SEASON } from '../lib/season'
import { hoursText } from '../lib/words'
import { SkiTabs } from './SkiTabs'
import { useSkiLog } from './useSkiLog'
import styles from './Ski.module.css'

const label = (d: string) => `${Number(d.slice(5, 7))} 月 ${Number(d.slice(8))} 日`

/** 雪季总结。goal 是运动教练里填的目标天数和一句话。 */
export function SeasonApp({ goal }: { goal: { days: number | null; text: string } | null }) {
  const { log, error, reload } = useSkiLog()
  const [year, setYear] = useState(THIS_SEASON)
  const [back, setBack] = useState('')
  if (!log)
    return (
      <div className={styles.page}>
        <SkiTabs />
        {error ? <Trouble onRetry={() => void reload()}>没读出来：{error}</Trouble> : <Loading />}
      </div>
    )
  const years = seasons(log.days)
  const s = seasonStats(log, year)
  const last = years.find((y) => y < year)
  const before = last !== undefined ? seasonStats(log, last) : null
  const photos = log.days.filter((d) => seasonOf(d.date) === year).flatMap((d) => (d.photos ?? []).map((p) => ({ ...p, date: d.date })))
  const most = Math.max(1, ...s.months.map((m) => m.days))
  return (
    <div className={styles.page}>
      <SkiTabs />
      <section className={styles.card}>
        <h1 className={styles.h1}>{seasonName(year)} 雪季</h1>
        {years.length > 1 && (
          <div className={styles.choiceRow} role="group" aria-label="看哪个雪季">
            {years.map((y) => (
              <button key={y} type="button" className={y === year ? styles.choiceOn : styles.choice} aria-pressed={y === year} onClick={() => setYear(y)}>
                {seasonName(y)}
              </button>
            ))}
          </div>
        )}
        {s.days === 0 ? (
          <p className={styles.words}>
            这个雪季还没有滑雪日记。<Link href="/apps/ski">滑完回来记一笔</Link>
          </p>
        ) : (
          <>
            <div className={styles.stats}>
              <div>
                <b>{s.days}</b>
                <small>天{goal?.days && year === THIS_SEASON ? `，目标 ${goal.days}` : ''}</small>
              </div>
              <div>
                <b>{s.minutes ? hoursText(s.minutes).replace(' 小时', '') : '没记'}</b>
                <small>小时{s.timed < s.days ? `，${s.days - s.timed} 天没记` : ''}</small>
              </div>
              <div>
                <b>{s.perDay !== null ? `$${s.perDay}` : '没有'}</b>
                <small>{s.perDay !== null ? '雪票每天' : '雪票价'}</small>
              </div>
            </div>
            {goal?.days && year === THIS_SEASON ? (
              <progress className={styles.goal} max={goal.days} value={Math.min(goal.days, s.days)} aria-label={`目标 ${goal.days} 天，滑了 ${s.days} 天`} />
            ) : null}
            {goal?.text && year === THIS_SEASON && <p className={styles.words}>这个雪季想做到：{goal.text}</p>}
            <p className={styles.small}>
              {[s.perHour !== null ? `雪票每小时 $${s.perHour}` : s.perDay !== null && s.timed < s.days ? '每天都记了时长，才能算每小时多少钱' : '', s.runs ? `一共 ${s.runs} 趟` : '', s.vertical ? `落差 ${s.vertical.toLocaleString('en-US')} 英尺` : '', s.enjoy ? `开心程度平均 ${s.enjoy}/5` : ''].filter(Boolean).join('，')}
            </p>
          </>
        )}
      </section>

      {s.days > 0 && (
        <>
          <section className={styles.card}>
            <h2 className={styles.h2}>每个月滑几天</h2>
            <div className={styles.bars}>
              {s.months.map((m) => (
                <div key={m.month} className={styles.barCol}>
                  <span className={styles.barVal}>{m.days || ''}</span>
                  <div className={styles.bar} style={{ height: `${Math.max(3, (m.days / most) * 100)}%` }} />
                  <span className={styles.barDay}>{m.month} 月</span>
                </div>
              ))}
            </div>
          </section>
          {s.best.length > 0 && (
            <section className={styles.card}>
              <h2 className={styles.h2}>最开心的几天</h2>
              <ul className={styles.plain}>
                {s.best.map((d) => (
                  <li key={d.date}>
                    <Link href={`/apps/ski?day=${d.date}`}>{label(d.date)}</Link>
                    <small>{[`${d.enjoy}/5`, AREAS.find((a) => a.id === d.area)?.short, d.minutes ? hoursText(d.minutes) : '', d.good].filter(Boolean).join('，')}</small>
                  </li>
                ))}
              </ul>
              {s.snow.length > 1 && <p className={styles.small}>{s.snow.slice(0, 3).map((x) => `${x.name}平均 ${x.enjoy}/5（${x.days} 天）`).join('，')}。</p>}
            </section>
          )}
          {(s.areas.length > 0 || s.skills.length > 0) && (
            <section className={styles.card}>
              {s.areas.length > 0 && (
                <>
                  <h2 className={styles.h2}>去过的区</h2>
                  <p className={styles.words}>{s.areas.map((a) => `${a.name} ${a.days} 天`).join('，')}。</p>
                </>
              )}
              {s.skills.length > 0 && (
                <>
                  <h2 className={styles.h2}>练过的</h2>
                  <p className={styles.words}>{s.skills.slice(0, 8).map((x) => `${x.name} ${x.days} 天`).join('，')}。</p>
                </>
              )}
              {s.changes.map((c) => (
                <p key={c.id} className={styles.small}>
                  {changeText(c)}。
                </p>
              ))}
            </section>
          )}
          {photos.length > 0 && (
            <section className={styles.card}>
              <h2 className={styles.h2}>照片</h2>
              <div className={styles.photos}>
                {photos.slice(-12).map((p) => (
                  <Link key={p.id} href={`/apps/ski?day=${p.date}`} aria-label={`${label(p.date)}的照片`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={p.src} alt="" loading="lazy" />
                  </Link>
                ))}
              </div>
            </section>
          )}
          {before && before.days > 0 && (
            <section className={styles.card}>
              <h2 className={styles.h2}>和 {seasonName(before.year)} 比</h2>
              <p className={styles.words}>
                天数 {s.days} 和 {before.days}
                {s.minutes && before.minutes ? `，时长 ${hoursText(s.minutes)}和 ${hoursText(before.minutes)}` : ''}。
              </p>
              {year === THIS_SEASON && <p className={styles.small}>这个雪季还没结束。</p>}
            </section>
          )}
        </>
      )}
      <section className={`${styles.card} ${styles.logBox}`}>
        <label className={styles.pick}>
          补记以前的一天
          <input type="date" className={styles.dateInput} max={todayInSeattle()} value={back} onChange={(e) => setBack(e.target.value)} />
        </label>
        {back && (
          <Link className={styles.ghostLink} href={`/apps/ski?day=${back}`}>
            去记 {label(back)}
          </Link>
        )}
      </section>
    </div>
  )
}
