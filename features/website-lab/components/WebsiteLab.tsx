'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useDraft } from '@/shared/lib/useDraft'
import { copyText, say } from '@/shared/ui/say'
import { SaveNote } from '@/shared/ui/SaveNote'
import { FONTS, LIMITS, PALETTES, START, STEPS, changedLines, parsePage, push, redo, toHtml, undo, type History, type Page } from '../lib/page'
import styles from './WebsiteLab.module.css'

type Saved = { page: Page; seen: { phone: boolean; code: boolean } }

export default function WebsiteLab() {
  const [history, setHistory] = useState<History>({ past: [], now: START, next: [] })
  const [view, setView] = useState<'wide' | 'phone' | 'code'>('wide')
  const [seen, setSeen] = useState({ phone: false, code: false })
  const typing = useRef('') // 正在连着改哪一处
  const page = history.now
  const code = useMemo(() => toHtml(page), [page])
  const before = history.past.at(-1)
  const lit = useMemo(() => new Set(before ? changedLines(toHtml(before), code) : []), [before, code])

  const touched = JSON.stringify(page) !== JSON.stringify(START) || seen.phone || seen.code
  const saved = useMemo<Saved | undefined>(() => (touched ? { page, seen } : undefined), [touched, page, seen])
  useDraft<Saved>('website-lab', saved, (found) => {
    const old = parsePage(found?.page)
    if (!old) return
    setHistory({ past: [], now: old, next: [] })
    setSeen({ phone: found.seen?.phone === true, code: found.seen?.code === true })
  })

  const change = <K extends keyof Page>(key: K, value: Page[K], text = false) => {
    setHistory((h) => push(h, { ...h.now, [key]: value }, text && typing.current === key))
    typing.current = text ? key : ''
  }
  const step = (go: (h: History) => History) => {
    typing.current = ''
    setHistory(go)
  }
  const look = (next: typeof view) => {
    setView(next)
    if (next !== 'wide' && !seen[next]) setSeen({ ...seen, [next]: true })
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || document.querySelector('dialog[open]')) return
      const key = event.key.toLowerCase()
      const back = key === 'z' && !event.shiftKey
      const forth = (key === 'z' && event.shiftKey) || key === 'y'
      if (!back && !forth) return
      event.preventDefault()
      typing.current = ''
      setHistory(back ? undo : redo)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const download = () => {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([code], { type: 'text/html' }))
    link.download = 'index.html'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000)
    say('下载好了，用浏览器打开就能看')
  }

  const done = STEPS.map((s) => s.done(page, seen))
  const at = done.indexOf(false)
  const text = (key: 'name' | 'headline' | 'intro' | 'button', label: string, rows = 1) => {
    const props = {
      id: 'lab-' + key,
      maxLength: LIMITS[key],
      value: page[key],
      onChange: (e: { target: { value: string } }) => change(key, e.target.value, true),
      onBlur: () => (typing.current = ''),
    }
    return (
      <div className={styles.field}>
        <label htmlFor={props.id}>{label}</label>
        {rows > 1 ? <textarea rows={rows} {...props} /> : <input {...props} />}
      </div>
    )
  }

  return (
    <main className={styles.page}>
      <header className={styles.intro}>
        <h1>做你的第一个网页</h1>
        <p>改字、换颜色、动排版，旁边马上变。想看它是怎么写出来的，点「看代码」。</p>
      </header>

      <section className={styles.steps} aria-label="一步一步试">
        <ol>
          {STEPS.map((s, i) => (
            <li key={s.title} data-done={done[i] || undefined} aria-current={i === at ? 'step' : undefined}>
              <span className="visually-hidden">{done[i] ? '做到了：' : ''}</span>
              {s.title}
            </li>
          ))}
        </ol>
        <p role="status">{at < 0 ? '六步都试过了。下载下来，它就是一个真的网页。' : STEPS[at].why}</p>
      </section>

      <div className={styles.workspace}>
        <aside className={styles.controls} aria-label="改这个网页">
          <div className={styles.bar}>
            <button type="button" disabled={!history.past.length} onClick={() => step(undo)}>
              撤销
            </button>
            <button type="button" disabled={!history.next.length} onClick={() => step(redo)}>
              重做
            </button>
            <button
              type="button"
              disabled={JSON.stringify(page) === JSON.stringify(START)}
              onClick={() => {
                step((h) => push(h, START))
                say('回到最初的样子了', { undo: () => step(undo) })
              }}
            >
              从头来
            </button>
          </div>
          {text('name', '网站名字')}
          {text('headline', '标题', 2)}
          {text('intro', '介绍一下', 3)}
          {text('button', '按钮上的字')}
          <fieldset>
            <legend>颜色</legend>
            <div className={styles.options}>
              {(Object.keys(PALETTES) as (keyof typeof PALETTES)[]).map((id) => (
                <button key={id} type="button" aria-pressed={page.palette === id} onClick={() => change('palette', id)}>
                  <span className={styles.swatch} style={{ background: `linear-gradient(135deg, ${PALETTES[id].bg} 50%, ${PALETTES[id].pop} 50%)` }} />
                  {PALETTES[id].name}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend>字体</legend>
            <div className={styles.options}>
              {(Object.keys(FONTS) as (keyof typeof FONTS)[]).map((id) => (
                <button key={id} type="button" aria-pressed={page.font === id} onClick={() => change('font', id)}>
                  {FONTS[id].name}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend>排版</legend>
            <div className={styles.options}>
              <button type="button" aria-pressed={!page.center} onClick={() => change('center', false)}>
                靠左
              </button>
              <button type="button" aria-pressed={page.center} onClick={() => change('center', true)}>
                居中
              </button>
            </div>
          </fieldset>
          <div className={styles.field}>
            <label htmlFor="lab-round">按钮的圆角</label>
            <input id="lab-round" type="range" min={0} max={32} value={page.round} onChange={(e) => change('round', Number(e.target.value), true)} onPointerUp={() => (typing.current = '')} />
          </div>
          {touched && <SaveNote state="saved">留在这台设备上</SaveNote>}
        </aside>

        <section className={styles.preview} aria-label="看效果">
          <div className={styles.bar} role="group" aria-label="怎么看">
            {(
              [
                ['wide', '电脑'],
                ['phone', '手机'],
                ['code', '看代码'],
              ] as const
            ).map(([id, label]) => (
              <button key={id} type="button" aria-pressed={view === id} onClick={() => look(id)}>
                {label}
              </button>
            ))}
          </div>
          {view === 'code' ? (
            <>
              <pre className={styles.code} tabIndex={0} aria-label="这个网页的代码">
                {code.split('\n').map((row, i) => (
                  <span key={i} data-lit={lit.has(i) || undefined}>
                    {row + '\n'}
                  </span>
                ))}
              </pre>
              <div className={styles.bar}>
                <button type="button" onClick={() => void copyText(code)}>
                  复制代码
                </button>
                <button type="button" onClick={download}>
                  下载网页
                </button>
              </div>
            </>
          ) : (
            <div className={styles.canvas}>
              {/* 关在沙盒里：里面不能跑脚本，也碰不到网站 */}
              <iframe title="你的网页" sandbox="" srcDoc={code} className={view === 'phone' ? styles.phone : styles.wide} />
            </div>
          )}
        </section>
      </div>
    </main>
  )
}
