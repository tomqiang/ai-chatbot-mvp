'use client'

import { useEffect, useMemo, useState } from 'react'
import type { Diary } from './journey'
import { excerpt, monthCells, monthsWith, searchDays, type DayRow } from './find'
import { isDaily } from './journey'
import s from './finder.module.css'

const name = (d: DayRow) => d.title ?? (d.moment ? '有随记' : isDaily(d) ? '日常随记' : '等待落笔')

// 找某一天：月历看哪天有东西，也能搜。点一下就翻到那天。
export function Finder({ book, busy, turn }: { book: Diary; busy: boolean; turn: (date: string) => void }) {
  const here = book.selected?.date ?? book.today
  const [month, setMonth] = useState(here.slice(0, 7))
  const [text, setText] = useState('')
  useEffect(() => setMonth(here.slice(0, 7)), [here])
  const byDate = useMemo(() => new Map(book.days.map((d) => [d.date, d])), [book.days])
  const months = useMemo(() => monthsWith(book.days, book.today), [book.days, book.today])
  const at = months.indexOf(month)
  const found = searchDays(book.days, text)
  const label = (date: string, d?: DayRow) => {
    const has = d ? [d.title && '有故事', d.moment && '有随记', d.photoId && '有照片', d.kinds.length && '有训练'].filter(Boolean).join('，') : '没有记录'
    return `${Number(date.slice(5, 7))}月${Number(date.slice(8))}日，${has}`
  }

  return (
    <div className={s.finder} id="finder">
      <input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="搜标题、随记或日期" aria-label="搜日记" enterKeyHint="search" />
      {text.trim() ? (
        <div className={s.found} role="status">
          {found.length === 0 && <p>没有找到「{text.trim()}」。故事正文搜不到，试试标题或随记里的字。</p>}
          {found.slice(0, 40).map((d) => (
            <button key={d.date} type="button" disabled={busy} aria-current={d.date === here} onClick={() => turn(d.date)}>
              <time>{d.date}</time>
              <b>{name(d)}</b>
              {d.moment && <small>{excerpt(d.moment, text)}</small>}
            </button>
          ))}
          {found.length > 40 && <p>还有 {found.length - 40} 天，再多打几个字。</p>}
        </div>
      ) : (
        <>
          <div className={s.month}>
            <button type="button" disabled={at <= 0} onClick={() => setMonth(months[at - 1])} aria-label="上一个有记录的月份">
              ←
            </button>
            <b aria-live="polite">
              {month.slice(0, 4)} 年 {Number(month.slice(5))} 月
            </b>
            <button type="button" disabled={at < 0 || at >= months.length - 1} onClick={() => setMonth(months[at + 1])} aria-label="下一个有记录的月份">
              →
            </button>
          </div>
          <div className={s.grid}>
            {['一', '二', '三', '四', '五', '六', '日'].map((d) => (
              <span key={d} aria-hidden="true">
                {d}
              </span>
            ))}
            {monthCells(month).map((date, i) => {
              const d = date ? byDate.get(date) : undefined
              if (!date) return <i key={i} />
              return (
                <button
                  key={date}
                  type="button"
                  disabled={busy || !d}
                  aria-label={label(date, d)}
                  aria-current={date === here ? 'date' : undefined}
                  data-today={date === book.today || undefined}
                  data-story={d?.title ? '' : undefined}
                  onClick={() => turn(date)}
                >
                  {Number(date.slice(8))}
                  <em aria-hidden="true">
                    {d?.moment ? <i className={s.note} /> : null}
                    {d?.photoId ? <i className={s.photo} /> : null}
                    {d?.kinds.length ? <i className={s.train} /> : null}
                  </em>
                </button>
              )
            })}
          </div>
          <p className={s.key}>
            <span data-story="">有故事</span>
            <span>
              <i className={s.note} />
              随记
            </span>
            <span>
              <i className={s.photo} />
              照片
            </span>
            <span>
              <i className={s.train} />
              训练
            </span>
          </p>
        </>
      )}
    </div>
  )
}
