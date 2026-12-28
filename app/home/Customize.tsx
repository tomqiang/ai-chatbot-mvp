'use client'

import { useEffect, useRef, useState, type PointerEvent as Press, type ReactNode } from 'react'
import { APPS, getApp } from '@/shared/apps'
import { DEFAULT_PREFS, MAX_FAVORITES, SECTIONS, THEMES, canHide, moved, toggled, type HomePrefs, type ThemeId } from '@/shared/lib/homePrefs'
import { clearRecent } from '@/shared/lib/recentApps'
import { AppGlyph } from '@/shared/ui/AppGlyph'
import { ask } from '@/shared/ui/ask'
import { say } from '@/shared/ui/say'
import home from './home.module.css'
import styles from './customize.module.css'

const Arrow = ({ up }: { up?: boolean }) => (
  <svg viewBox="0 0 12 12" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={up ? 'M6 10V2M2.8 5.2 6 2l3.2 3.2' : 'M6 2v8M2.8 6.8 6 10l3.2-3.2'} />
  </svg>
)

// 能排顺序的一列：拖左边的把手（鼠标、手指都行），或者点上下箭头。
function Sortable<T extends string>({ items, name, onMove, children }: { items: T[]; name: (id: T) => string; onMove: (from: number, to: number) => void; children: (id: T) => ReactNode }) {
  const list = useRef<HTMLUListElement>(null)
  const [held, setHeld] = useState<T | null>(null)

  // 把捕获留在不随排序移动的列表上，移动行节点会让浏览器提前丢失捕获。
  const drag = (event: Press<HTMLUListElement>) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId) || held === null || !list.current) return
    const from = items.indexOf(held)
    const rows = [...list.current.children].map((el) => el.getBoundingClientRect())
    // 越过隔壁一行的中线才换，来回不会抖
    let to = from
    while (to > 0 && event.clientY < rows[to - 1].top + rows[to - 1].height / 2) to--
    while (to < rows.length - 1 && event.clientY > rows[to + 1].top + rows[to + 1].height / 2) to++
    if (to !== from) onMove(from, to)
  }

  return (
    <ul ref={list} className={styles.list} onPointerMove={drag} onLostPointerCapture={() => setHeld(null)}>
      {items.map((id, i) => (
        <li key={id} data-held={held === id || undefined}>
          <span
            className={styles.grip}
            aria-hidden="true"
            onPointerDown={(event) => {
              if (!event.isPrimary || event.button !== 0 || !list.current) return
              event.preventDefault()
              list.current.setPointerCapture(event.pointerId)
              setHeld(id)
            }}
          >
            <svg viewBox="0 0 12 12" width="16" height="16" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
              <path d="M2 3.5h8M2 6h8M2 8.5h8" />
            </svg>
          </span>
          {children(id)}
          <button type="button" className={styles.arrow} disabled={i === 0} aria-label={`${name(id)}往前`} onClick={() => onMove(i, i - 1)}>
            <Arrow up />
          </button>
          <button type="button" className={styles.arrow} disabled={i === items.length - 1} aria-label={`${name(id)}往后`} onClick={() => onMove(i, i + 1)}>
            <Arrow />
          </button>
        </li>
      ))}
    </ul>
  )
}

export function Customize({
  prefs,
  status,
  onChange,
  onRetry,
  onCleared,
  onClose,
}: {
  prefs: HomePrefs
  status: '' | 'saving' | 'saved' | 'failed'
  onChange: (next: HomePrefs, reset?: boolean) => void
  onRetry: () => void
  onCleared: () => void
  onClose: () => void
}) {
  const box = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = box.current
    if (!dialog || dialog.open) return
    const back = document.activeElement as HTMLElement | null
    dialog.showModal()
    return () => {
      if (back?.isConnected) back.focus({ preventScroll: true })
    }
  }, [])

  const set = (part: Partial<HomePrefs>) => onChange({ ...prefs, ...part })
  const full = prefs.favorites.length >= MAX_FAVORITES
  const rest = APPS.filter((app) => !prefs.favorites.includes(app.id))
  const reset = async () => {
    if (!(await ask('首页恢复成最开始的样子？', { yes: '恢复' }))) return
    const old = prefs
    onChange(DEFAULT_PREFS, true)
    say('恢复成默认了', { undo: () => onChange(old) })
  }

  return (
    <dialog ref={box} className={styles.box} aria-labelledby="customize" onClose={onClose} onClick={(event) => event.target === box.current && box.current?.close()}>
      <div className={styles.sheet}>
        <header>
          <h2 id="customize">布置首页</h2>
          <span role="status">
            {status === 'saving' ? '正在保存…' : status === 'saved' ? '已保存' : ''}
            {status === 'failed' && (
              <>
                没存上
                <button type="button" onClick={onRetry}>
                  再试一次
                </button>
              </>
            )}
          </span>
          <button type="button" className={styles.done} onClick={() => box.current?.close()}>
            完成
          </button>
        </header>

        <div className={styles.body}>
          <h3>
            常用 <small>{prefs.favorites.length} / {MAX_FAVORITES}</small>
          </h3>
          <Sortable items={prefs.favorites} name={(id) => getApp(id).shortName} onMove={(from, to) => set({ favorites: moved(prefs.favorites, from, to) })}>
            {(id) => {
              const app = getApp(id)
              return (
                <>
                  <span className={home.small} style={{ background: app.gradient }}>
                    <AppGlyph id={id} size={18} />
                  </span>
                  <b>{app.shortName}</b>
                  <button type="button" className={styles.drop} onClick={() => set({ favorites: toggled(prefs.favorites, id) })} aria-label={`从常用里拿掉${app.shortName}`}>
                    拿掉
                  </button>
                </>
              )
            }}
          </Sortable>
          <p className={styles.hint}>{full ? '放满了，先拿掉一个才能加。' : '点一下加进常用：'}</p>
          <div className={styles.more}>
            {rest.map((app) => (
              <button key={app.id} type="button" disabled={full} onClick={() => set({ favorites: [...prefs.favorites, app.id] })}>
                <span className={home.small} style={{ background: app.gradient }}>
                  <AppGlyph id={app.id} size={14} />
                </span>
                {app.shortName}
              </button>
            ))}
          </div>

          <h3>版块</h3>
          <Sortable items={prefs.order} name={(id) => SECTIONS[id]} onMove={(from, to) => set({ order: moved(prefs.order, from, to) })}>
            {(id) => (
              <label className={styles.section}>
                <input type="checkbox" checked={!prefs.hidden.includes(id)} disabled={!canHide(id)} onChange={() => set({ hidden: toggled(prefs.hidden, id) })} />
                <b>{SECTIONS[id]}</b>
              </label>
            )}
          </Sortable>
          <p className={styles.hint}>电脑上，今天和继续在左边，常用和最近在右边，各自按这个顺序排。</p>

          <h3>疏密</h3>
          <div className={styles.choice} role="group" aria-label="疏密">
            {[false, true].map((c) => (
              <button key={String(c)} type="button" aria-pressed={prefs.compact === c} onClick={() => set({ compact: c })}>
                {c ? '紧凑' : '宽松'}
              </button>
            ))}
          </div>

          <h3>背景</h3>
          <div className={styles.choice} role="group" aria-label="背景">
            {(Object.keys(THEMES) as ThemeId[]).map((t) => (
              <button key={t} type="button" aria-pressed={prefs.theme === t} onClick={() => set({ theme: t })}>
                <i data-theme={t} aria-hidden="true" />
                {THEMES[t]}
              </button>
            ))}
          </div>

          <div className={styles.foot}>
            <button
              type="button"
              onClick={() => {
                clearRecent()
                onCleared()
                say('最近开过的清空了')
              }}
            >
              清空最近开过
            </button>
            <button type="button" onClick={() => void reset()}>
              恢复默认
            </button>
          </div>
          <p className={styles.hint}>这些跟着你的账号走，换一台设备也一样。</p>
        </div>
      </div>
    </dialog>
  )
}
