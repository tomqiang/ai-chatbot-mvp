'use client'

import { ask } from '@/shared/ui/ask'
import { AREAS } from '../lib/pass'
import { skillName } from '../lib/skills'
import type { LogChange } from '../lib/storage'
import { levelText } from '../lib/session'
import { CROWDS, hoursText, SNOW, TERRAIN, VISIBILITY } from '../lib/words'
import type { DayView, LogView } from './useSkiLog'
import styles from './Ski.module.css'

/** 一天的日记，记过的才列。 */
export function DayCard({ day, isToday, log, saving, change, edit }: { day: DayView; isToday: boolean; log: LogView; saving: boolean; change: (body: LogChange) => Promise<boolean>; edit: () => void }) {
  const facts = [
    ['滑了', day.minutes ? hoursText(day.minutes) : ''],
    ['在', day.area ? (AREAS.find((a) => a.id === day.area)?.name ?? '') : ''],
    ['雪道', day.terrain?.map((t) => TERRAIN[t]).join('、')],
    ['雪况', day.snow?.map((t) => SNOW[t]).join('、')],
    ['腿', day.legs ? `累 ${day.legs}/5` : ''],
    ['开心', day.enjoy ? `${day.enjoy}/5` : ''],
    ['把握', day.confidence ? `${day.confidence}/5` : ''],
    ['整体累', day.effort ? `${day.effort}/5` : ''],
    ['趟数', day.runs ? `${day.runs} 趟${levelText(day.levelRuns) ? `（${levelText(day.levelRuns)}）` : ''}` : ''],
    ['落差', day.vertical ? `${day.vertical.toLocaleString('en-US')} 英尺` : ''],
    ['能见度', day.visibility ? VISIBILITY[day.visibility] : ''],
    ['人', day.crowds ? CROWDS[day.crowds] : ''],
    ['装备', day.gear],
  ].filter((x): x is [string, string] => !!x[1])
  const words = [
    ['滑得好的', day.good],
    ['难的地方', day.hard],
    ['别的', day.note],
  ].filter((x): x is [string, string] => !!x[1])
  return (
    <>
      <h2 className={styles.h2}>
        {isToday ? '今天' : '这天'}的滑雪日记
        {day.owed ? <span className={styles.owed}>还没写进健身记录</span> : day.gone ? <span className={styles.owed}>健身记录里那条删掉了</span> : day.workoutId ? (
          <a className={styles.synced} href={`/apps/workout/history?date=${day.date}`}>
            已记进健身记录
          </a>
        ) : null}
      </h2>
      {facts.length > 0 && (
        <dl className={styles.facts}>
          {facts.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      )}
      {!!day.skills?.length && <p className={styles.words}>练了{day.skills.map((id) => skillName(id, log.skills)).join('、')}。</p>}
      {words.map(([k, v]) => (
        <p key={k} className={styles.words}>
          <small>{k}</small>
          {v}
        </p>
      ))}
      {day.next && (
        <div className={styles.nextBox}>
          <small>下次记住{day.nextDone ? '，已经做到了' : ''}</small>
          <p>{day.next}</p>
          <button type="button" className={styles.textBtn} disabled={saving} onClick={() => void change({ action: 'next', date: day.date, done: !day.nextDone })}>
            {day.nextDone ? '还要提醒我' : '做到了，不用再提醒'}
          </button>
        </div>
      )}
      {!!day.photos?.length && (
        <div className={styles.photos}>
          {day.photos.map((p, i) => (
            <figure key={p.id}>
              <a href={p.src} target="_blank" rel="noreferrer" aria-label={`看第 ${i + 1} 张大图`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.src} alt="" loading="lazy" />
              </a>
              <button type="button" className={styles.textBtn} disabled={saving} onClick={async () => (await ask('删掉这张照片？', { yes: '删掉', danger: true })) && change({ action: 'drop-photo', date: day.date, id: p.id })}>
                删掉
              </button>
            </figure>
          ))}
        </div>
      )}
      <div className={styles.logBox}>
        {(day.owed || day.gone) && (
          <button type="button" className={styles.ghost} disabled={saving} onClick={() => void change(day.owed ? { action: 'sync' } : { action: 'relink', date: day.date })}>
            {day.owed ? '再写一次' : '重新记进去'}
          </button>
        )}
        <button type="button" className={styles.ghost} disabled={saving} onClick={edit}>
          改一下
        </button>
        <button type="button" className={styles.ghost} disabled={saving} onClick={async () => (await ask('删掉这天的滑雪？健身记录里的那条也会一起删。', { yes: '删掉', danger: true })) && change({ action: 'remove', date: day.date })}>
          删掉这条
        </button>
      </div>
    </>
  )
}
