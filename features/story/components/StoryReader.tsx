'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { accountKey } from '@/shared/lib/accountClient'
import { keep, kept } from '@/shared/lib/localKeep'
import { LINES, PAPERS, SIZES, parseReading, placeIn, type Paper, type Reading } from '../lib/reading'
import styles from './reader.module.css'

interface Chapter {
  day: number
  title?: string
  storyText: string
}

// 像翻书一样读：一次一章，记得读到哪一段。字号、行距和纸的颜色留在这台设备上。
export function StoryReader({ storyId, title, chapters, start, go, onWrite }: {
  storyId: string
  title: string
  chapters: Chapter[]
  start: number // 要打开第几章，0 是接着上次
  go: (day: number) => void // 换章：改网址，返回键能退
  onWrite: () => void
}) {
  const days = useMemo(() => chapters.map((c) => c.day), [chapters])
  const placeKey = accountKey('story-at:' + storyId)
  const [reading, setReading] = useState<Reading>(() => parseReading(kept(accountKey('story-reading'))))
  const [panel, setPanel] = useState(false)
  const [first] = useState(() => placeIn(days, kept(placeKey)))
  const day = days.includes(start) ? start : first.day
  const index = days.indexOf(day)
  const chapter = chapters[index]
  const parts = useMemo(() => (chapter?.storyText ?? '').split(/\n+/).filter((p) => p.trim()), [chapter])
  const body = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDialogElement>(null)
  const scroller = useRef<HTMLDivElement>(null)

  const set = (change: Partial<Reading>) => {
    const next = { ...reading, ...change }
    setReading(next)
    keep(accountKey('story-reading'), next)
  }

  // 打开一章：接着上次的那章回到那一段，别的从头
  useEffect(() => {
    const saved = placeIn(days, kept(placeKey))
    const box = scroller.current
    if (!box) return
    box.scrollTop = 0
    const target = saved.day === day && saved.part > 0 ? (body.current?.children[saved.part] as HTMLElement | undefined) : undefined
    if (target) box.scrollTop = Math.max(0, target.offsetTop - 90)
    else keep(placeKey, { day, part: 0 })
    box.focus({ preventScroll: true })
    // 只在换章时
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [day])

  // 停下来的时候记住顶上是第几段
  useEffect(() => {
    const box = scroller.current
    if (!box) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const note = () => {
      clearTimeout(timer)
      timer = undefined
      const all = [...(body.current?.children ?? [])] as HTMLElement[]
      const part = all.findIndex((p) => p.offsetTop + p.offsetHeight > box.scrollTop + 90)
      keep(placeKey, { day, part: part < 0 ? Math.max(0, all.length - 1) : part })
    }
    const onScroll = () => {
      clearTimeout(timer)
      timer = setTimeout(note, 250)
    }
    box.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      if (timer) note()
      box.removeEventListener('scroll', onScroll)
    }
  }, [day, placeKey])

  const turn = useCallback(
    (step: number) => {
      const next = days[index + step]
      if (next !== undefined) go(next)
    },
    [days, index, go]
  )
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey || document.querySelector('dialog[open]')) return
      if ((event.target as Element)?.closest?.('input, textarea, select')) return
      if (event.key === 'ArrowLeft') turn(-1)
      else if (event.key === 'ArrowRight') turn(1)
      else if (event.key === 'Escape' && panel) setPanel(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [turn, panel])

  if (!chapter) return null
  const step = (name: 'size' | 'line', by: number, max: number) => set({ [name]: Math.min(max - 1, Math.max(0, reading[name] + by)) })

  return (
    <div className={styles.book} data-paper={reading.paper} style={{ '--size': SIZES[reading.size] + 'px', '--line': LINES[reading.line] } as React.CSSProperties}>
      <div className={styles.top}>
        <button type="button" onClick={onWrite}>
          合上
        </button>
        <button type="button" className={styles.where} onClick={() => list.current?.showModal()} aria-label={`目录，现在是第 ${day} 章`}>
          目录 · {index + 1} / {chapters.length}
        </button>
        <button type="button" aria-expanded={panel} onClick={() => setPanel(!panel)}>
          字号
        </button>
      </div>

      {panel && (
        <div className={styles.panel} role="group" aria-label="怎么读">
          <div>
            <span id="size-label">字</span>
            <button type="button" aria-label="小一点" disabled={reading.size === 0} onClick={() => step('size', -1, SIZES.length)}>
              小
            </button>
            <output aria-labelledby="size-label">{SIZES[reading.size]}</output>
            <button type="button" aria-label="大一点" disabled={reading.size === SIZES.length - 1} onClick={() => step('size', 1, SIZES.length)}>
              大
            </button>
          </div>
          <div>
            <span>行距</span>
            {['紧', '中', '松'].map((name, i) => (
              <button key={name} type="button" aria-pressed={reading.line === i} onClick={() => set({ line: i })}>
                {name}
              </button>
            ))}
          </div>
          <div>
            <span>颜色</span>
            {(Object.keys(PAPERS) as Paper[]).map((id) => (
              <button key={id} type="button" aria-pressed={reading.paper === id} onClick={() => set({ paper: id })}>
                {PAPERS[id]}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className={styles.scroll} ref={scroller} tabIndex={-1}>
        <article className={styles.page}>
          <p className={styles.title}>{title}</p>
          <h1>
            <small>第 {day} 章</small>
            {chapter.title}
          </h1>
          <div className={styles.text} ref={body}>
            {parts.map((p, i) => (
              <p key={i}>{p}</p>
            ))}
          </div>
          <nav className={styles.turn} aria-label="换章">
            <button type="button" disabled={index === 0} onClick={() => turn(-1)}>
              ← 上一章
            </button>
            {index < days.length - 1 ? (
              <button type="button" className={styles.next} onClick={() => turn(1)}>
                下一章 →
              </button>
            ) : (
              <button type="button" className={styles.next} onClick={onWrite}>
                接着写下一章
              </button>
            )}
          </nav>
        </article>
      </div>

      <dialog ref={list} className={styles.list} aria-label="目录" onClick={(e) => e.target === list.current && list.current?.close()}>
        <div>
          <header>
            <h2>目录</h2>
            <button type="button" onClick={() => list.current?.close()}>
              关闭
            </button>
          </header>
          <ol>
            {chapters.map((c) => (
              <li key={c.day}>
                <button
                  type="button"
                  aria-current={c.day === day ? 'true' : undefined}
                  onClick={() => {
                    list.current?.close()
                    go(c.day)
                  }}
                >
                  <span>第 {c.day} 章</span>
                  {c.title}
                </button>
              </li>
            ))}
          </ol>
        </div>
      </dialog>
    </div>
  )
}
