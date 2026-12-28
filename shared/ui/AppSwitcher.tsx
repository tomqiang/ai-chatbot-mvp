'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { APPS, getApp, groupApps, type AppInfo } from '@/shared/apps'
import { GAME_FILTERS, gameLine, gamesWith, type GameFilter } from '@/shared/gameInfo'
import { searchApps } from '@/shared/lib/appSearch'
import { parseRecent, readRecentCookie, rememberApp } from '@/shared/lib/recentApps'
import { AppGlyph } from './AppGlyph'
import styles from './AppSwitcher.module.css'

interface Block {
  title: string
  apps: AppInfo[]
}

// 找 app：打字就搜（中文、英文、拼音都行），上下键选，回车打开，Esc 关掉。
// 没打字时先放最近用过的，再按分组放全部。
export function AppSwitcher({ onClose }: { onClose: () => void }) {
  const router = useRouter()
  const box = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [text, setText] = useState('')
  const [at, setAt] = useState(0)
  const [filter, setFilter] = useState<GameFilter | null>(null)
  const recent = useMemo(() => parseRecent(readRecentCookie(), document.documentElement.dataset.account ?? ''), [])

  const blocks = useMemo<Block[]>(() => {
    if (filter) {
      const ids = gamesWith(filter)
      const found = text.trim() ? searchApps(text, recent) : APPS
      return [{ title: '', apps: found.filter((app) => ids.includes(app.id)) }]
    }
    if (text.trim()) return [{ title: '', apps: searchApps(text, recent) }]
    // 正开着的那个不用再列在「最近」里
    const here = location.pathname
    const last = recent.map(getApp).filter((app) => !here.startsWith(app.href)).slice(0, 4)
    const shown = new Set(last.map((app) => app.id))
    return [
      { title: '最近用过', apps: last },
      ...groupApps(APPS.filter((app) => !shown.has(app.id))).map((g) => ({ title: g.name, apps: g.apps })),
    ].filter((b) => b.apps.length)
  }, [text, recent, filter])
  const flat = blocks.flatMap((b) => b.apps)
  const chosen = flat[Math.min(at, flat.length - 1)]

  useEffect(() => {
    const dialog = box.current
    if (!dialog || dialog.open) return
    const back = document.activeElement as HTMLElement | null
    dialog.showModal()
    input.current?.focus()
    return () => {
      if (back?.isConnected) back.focus({ preventScroll: true })
    }
  }, [])

  useEffect(() => {
    box.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [chosen])

  const go = (app: AppInfo) => {
    rememberApp(app.id)
    onClose()
    // 静态游戏不是站里的页面，要整页打开
    if (app.staticGame) location.assign(app.href)
    else router.push(app.href)
  }

  const onKey = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing) return // 拼音还没选字时，回车和方向键是输入法的
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (flat.length) setAt((Math.min(at, flat.length - 1) + (event.key === 'ArrowDown' ? 1 : flat.length - 1)) % flat.length)
    } else if (event.key === 'Enter' && chosen && event.target === input.current) {
      event.preventDefault()
      go(chosen)
    }
    event.stopPropagation()
  }

  return (
    <dialog
      ref={box}
      className={styles.box}
      aria-label="找 app"
      onClose={onClose}
      onKeyDown={onKey}
      onClick={(event) => event.target === box.current && onClose()}
    >
      <div className={styles.panel}>
        <div className={styles.field}>
          <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <circle cx="9" cy="9" r="5.5" />
            <path d="m13.2 13.2 3.8 3.8" />
          </svg>
          <input
            ref={input}
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls="app-results"
            aria-activedescendant={chosen ? 'app-' + chosen.id : undefined}
            aria-label="找 app"
            placeholder="找 app，中文、英文、拼音都行"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            enterKeyHint="go"
            value={text}
            onChange={(event) => {
              setText(event.target.value)
              setAt(0)
            }}
          />
          <button type="button" className={styles.close} onClick={onClose}>
            关闭
          </button>
        </div>
        <div className={styles.chips} role="group" aria-label="挑游戏">
          {GAME_FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={filter === f.id}
              onClick={() => {
                setFilter(filter === f.id ? null : f.id)
                setAt(0)
              }}
            >
              {f.name}
            </button>
          ))}
        </div>
        <div className={styles.list} id="app-results" role="listbox" aria-label="app">
          {blocks.map((block) => (
            <div key={block.title} role="group" aria-label={block.title || '搜到的'}>
              {block.title && <p className={styles.head}>{block.title}</p>}
              {block.apps.map((app) => (
                <div
                  key={app.id}
                  id={'app-' + app.id}
                  role="option"
                  aria-selected={app === chosen}
                  className={styles.row}
                  onClick={() => go(app)}
                  onPointerMove={() => app !== chosen && setAt(flat.indexOf(app))}
                >
                  <span className={styles.icon} style={{ background: app.gradient }}>
                    <AppGlyph id={app.id} size={20} />
                  </span>
                  <span className={styles.words}>
                    <b>{app.shortName}</b>
                    <small>{gameLine(app.id) || app.desc}</small>
                  </span>
                </div>
              ))}
            </div>
          ))}
          {!flat.length && <p className={styles.none}>{text.trim() ? `没有找到「${text.trim()}」，换个叫法试试。` : '没有这样的游戏。'}</p>}
        </div>
      </div>
    </dialog>
  )
}
