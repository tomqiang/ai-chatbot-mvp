'use client'

import { accountKey, accountFetch } from '@/shared/lib/accountClient'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  DIFFICULTIES,
  DIFFICULTY_IDS,
  EMPTY,
  LAYOUTS,
  LAYOUT_IDS,
  deal,
  findMove,
  kindsFor,
  layoutCells,
  matchPath,
  reshuffle,
  shuffle,
  tilesLeft,
  timeLimit,
  type DifficultyId,
  type Grid,
  type LayoutId,
  type Point,
} from '../lib/engine'
import { ICONS, ORANGE_ICONS } from '../lib/icons'
import { sounds } from '../lib/sounds'
import { keep, kept } from '@/shared/lib/localKeep'
import { scoreBox } from '../lib/unsent'
import styles from './Lianliankan.module.css'

type Status = 'playing' | 'paused' | 'won' | 'lost'
type BestScore = { left: number; used: number; at: number }
type Bests = Record<string, BestScore>

interface Game {
  difficulty: DifficultyId
  layout: LayoutId
  rows: number
  cols: number
  grid: Grid
  picks: number[] // kind -> which picture
  limit: number // seconds
  endAt: number // ms; while paused, the remaining ms are kept in pausedLeft
  pausedLeft: number
  hints: number
  shuffles: number
  status: Status
  record?: boolean
}

const SOUND_KEY = 'llk-sound'
const UNSENT_KEY = 'llk-unsent'
const fmt = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
const same = (a: Point | null, b: Point) => !!a && a[0] === b[0] && a[1] === b[1]

function newGame(difficulty: DifficultyId, layoutChoice: LayoutId | 'random', portrait: boolean): Game {
  const d = DIFFICULTIES[difficulty]
  // On a tall screen the board turns sideways so the tiles stay big.
  const [rows, cols] = portrait ? [d.cols, d.rows] : [d.rows, d.cols]
  const layout = layoutChoice === 'random' ? LAYOUT_IDS[Math.floor(Math.random() * LAYOUT_IDS.length)] : layoutChoice
  const tiles = layoutCells(rows, cols, layout).length
  const grid = deal(rows, cols, layout, kindsFor(tiles, ICONS.length))
  const limit = timeLimit(difficulty, tiles)
  return {
    difficulty,
    layout,
    rows,
    cols,
    grid,
    picks: shuffle(ICONS.map((_, i) => i)),
    limit,
    endAt: Date.now() + limit * 1000,
    pausedLeft: 0,
    hints: 3,
    shuffles: 3,
    status: 'playing',
  }
}

function secondsLeft(game: Game, now: number): number {
  const ms = game.status === 'playing' ? game.endAt - now : game.pausedLeft
  return Math.max(0, Math.ceil(ms / 1000))
}

export function LianliankanApp() {
  const [difficulty, setDifficulty] = useState<DifficultyId>('normal')
  const [layoutChoice, setLayoutChoice] = useState<LayoutId | 'random'>('random')
  const [game, setGame] = useState<Game | null>(null)
  const [sel, setSel] = useState<Point | null>(null)
  const [hint, setHint] = useState<Point[] | null>(null)
  const [line, setLine] = useState<Point[] | null>(null)
  const [fading, setFading] = useState<{ r: number; c: number; k: number }[]>([])
  const [toast, setToast] = useState('')
  const [now, setNow] = useState(() => Date.now())
  const [bests, setBests] = useState<Bests>({})
  const [bestError, setBestError] = useState('')
  const [soundOn, setSoundOn] = useState(true)
  const [area, setArea] = useState({ w: 900, h: 600 })
  const areaRef = useRef<HTMLDivElement>(null)
  const toastTimer = useRef<ReturnType<typeof setTimeout>>()
  const [scores] = useState(() =>
    scoreBox<{ bests: Bests; record?: boolean }>(
      { read: () => kept(accountKey(UNSENT_KEY)), write: (list) => keep(accountKey(UNSENT_KEY), list) },
      (score) =>
        accountFetch('/api/lianliankan/best', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(score),
        }),
    ),
  )

  // ---- saved things: best scores (per Google account) and the sound switch (this browser) ----
  useEffect(() => {
    try {
      setSoundOn(localStorage.getItem(accountKey(SOUND_KEY)) !== 'off')
    } catch {}
    accountFetch('/api/lianliankan/best')
      .then((res) => res.json())
      .then((data) => (data.bests ? setBests(data.bests) : setBestError(data.error || '读不到最好成绩')))
      .catch(() => setBestError('读不到最好成绩'))
      // 上次没存上的成绩，连上网就补发
      .then(() => scores.send())
      .then((answer) => {
        if (!answer) return
        setBests(answer.bests)
        setBestError('')
      })
      .catch(() => {})
  }, [scores])
  useEffect(() => {
    sounds.enabled = soundOn
    try {
      localStorage.setItem(accountKey(SOUND_KEY), soundOn ? 'on' : 'off')
    } catch {}
  }, [soundOn])

  // ---- board size follows the space it has ----
  useEffect(() => {
    const el = areaRef.current
    if (!el) return
    const measure = () => {
      const rect = el.getBoundingClientRect()
      setArea({ w: rect.width, h: Math.max(260, window.innerHeight - rect.top - 16) })
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    window.addEventListener('resize', measure)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [game?.rows, game?.cols])

  const showToast = useCallback((text: string) => {
    setToast(text)
    clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(''), 1800)
  }, [])

  // ---- countdown ----
  const playing = game?.status === 'playing'
  useEffect(() => {
    if (!playing) return
    const id = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(id)
  }, [playing])
  useEffect(() => {
    if (game?.status === 'playing' && now >= game.endAt) {
      setGame({ ...game, status: 'lost', pausedLeft: 0 })
      setSel(null)
      setHint(null)
      sounds.lose()
    }
  }, [now, game])

  // Leaving the tab pauses the game.
  useEffect(() => {
    const onHide = () => {
      if (document.hidden) setGame((g) => (g && g.status === 'playing' ? { ...g, status: 'paused', pausedLeft: g.endAt - Date.now() } : g))
    }
    document.addEventListener('visibilitychange', onHide)
    return () => document.removeEventListener('visibilitychange', onHide)
  }, [])

  const start = useCallback(
    (d: DifficultyId = difficulty) => {
      const portrait = window.innerWidth < 700 && window.innerHeight > window.innerWidth
      setGame(newGame(d, layoutChoice, portrait))
      setSel(null)
      setHint(null)
      setLine(null)
      setFading([])
      setNow(Date.now())
      sounds.unlock()
    },
    [difficulty, layoutChoice],
  )

  const finish = useCallback(async (g: Game) => {
    const left = secondsLeft(g, Date.now())
    const result = { difficulty: g.difficulty, layout: g.layout, left, used: g.limit - left }
    setGame({ ...g, status: 'won', pausedLeft: left * 1000 })
    sounds.win()
    scores.add(result)
    try {
      const answer = await scores.send()
      if (!answer) return
      setBests(answer.bests)
      setBestError('')
      setGame((cur) => (cur && cur.status === 'won' ? { ...cur, record: answer.record } : cur))
    } catch {
      setBestError('成绩先存在这台设备上，连上网会自动补上')
    }
  }, [scores])

  const tap = (p: Point) => {
    if (!game || game.status !== 'playing') return
    const k = game.grid[p[0]][p[1]]
    if (k === EMPTY) return
    if (!sel || same(sel, p)) {
      setSel(same(sel, p) ? null : p)
      sounds.pick()
      return
    }
    const path = matchPath(game.grid, sel, p)
    if (!path) {
      setSel(p)
      sounds.pick()
      return
    }
    // a match
    const grid = game.grid.map((row) => row.slice())
    grid[sel[0]][sel[1]] = EMPTY
    grid[p[0]][p[1]] = EMPTY
    setFading([
      { r: sel[0], c: sel[1], k },
      { r: p[0], c: p[1], k },
    ])
    setLine(path)
    setSel(null)
    setHint(null)
    sounds.match()
    setTimeout(() => {
      setLine(null)
      setFading([])
    }, 280)
    let next: Game = { ...game, grid }
    if (tilesLeft(grid) === 0) {
      void finish(next)
      return
    }
    if (!findMove(grid)) {
      next = { ...next, grid: reshuffle(grid) }
      showToast('没有能消的了，已自动重排')
    }
    setGame(next)
  }

  const giveHint = () => {
    if (!game || game.status !== 'playing' || game.hints <= 0) return
    const move = findMove(game.grid)
    if (!move) return
    setHint([move[0], move[move.length - 1]])
    setGame({ ...game, hints: game.hints - 1 })
  }

  const doShuffle = () => {
    if (!game || game.status !== 'playing' || game.shuffles <= 0) return
    setGame({ ...game, grid: reshuffle(game.grid), shuffles: game.shuffles - 1 })
    setSel(null)
    setHint(null)
  }

  const togglePause = () => {
    if (!game) return
    if (game.status === 'playing') setGame({ ...game, status: 'paused', pausedLeft: game.endAt - Date.now() })
    else if (game.status === 'paused') {
      setGame({ ...game, status: 'playing', endAt: Date.now() + game.pausedLeft })
      setNow(Date.now())
    }
  }

  // ---- geometry ----
  const geo = useMemo(() => {
    if (!game) return null
    const { rows, cols } = game
    const p = Math.max(22, Math.min(72, Math.floor(Math.min(area.w / (cols + 1), area.h / ((rows + 1) * 1.12)))))
    const py = p * 1.12
    const w = (cols + 1) * p
    const h = (rows + 1) * py
    const left = (c: number) => p / 2 + (c - 1) * p
    const top = (r: number) => py / 2 + (r - 1) * py
    const cx = (c: number) => (c < 1 ? p * 0.2 : c > cols ? w - p * 0.2 : left(c) + (p - 5) / 2)
    const cy = (r: number) => (r < 1 ? py * 0.2 : r > rows ? h - py * 0.2 : top(r) + (py - 6) / 2)
    return { p, py, w, h, left, top, cx, cy }
  }, [game, area])

  // ---- menu ----
  if (!game) {
    return (
      <div className={styles.wrap}>
        <div className={styles.menu}>
          <h1 className={styles.heading}>连连看</h1>
          <p className={styles.lead}>点两块一样的牌，能用最多拐两个弯的线连上就消掉，线可以从棋盘外面绕。倒计时走完之前全部消完就赢。</p>

          <h2 className={styles.label}>难度</h2>
          <div className={styles.levels}>
            {DIFFICULTY_IDS.map((id) => {
              const d = DIFFICULTIES[id]
              const best = layoutChoice === 'random' ? bests[id] : bests[`${id}:${layoutChoice}`] ?? bests[id]
              return (
                <button
                  key={id}
                  className={styles.level}
                  aria-pressed={difficulty === id}
                  onClick={() => setDifficulty(id)}
                >
                  <b>{d.name}</b>
                  <span>
                    {d.cols}×{d.rows}
                  </span>
                  <span className={styles.best}>{best ? `最好：还剩 ${fmt(best.left)}` : '还没有成绩'}</span>
                </button>
              )
            })}
          </div>

          <h2 className={styles.label}>摆法</h2>
          <div className={styles.chips}>
            {(['random', ...LAYOUT_IDS] as const).map((id) => (
              <button key={id} className={styles.chip} aria-pressed={layoutChoice === id} onClick={() => setLayoutChoice(id)}>
                {id === 'random' ? '每局随机' : LAYOUTS[id].name}
              </button>
            ))}
          </div>

          <div className={styles.menuActions}>
            <button className={styles.primary} onClick={() => start()}>
              开始
            </button>
            <button className={styles.ghost} onClick={() => setSoundOn(!soundOn)} aria-pressed={soundOn}>
              音效：{soundOn ? '开' : '关'}
            </button>
          </div>
          {bestError && <p className={styles.note}>{bestError}</p>}
        </div>
      </div>
    )
  }

  // ---- game ----
  const left = secondsLeft(game, now)
  const remaining = tilesLeft(game.grid)
  const tiles: JSX.Element[] = []
  if (geo) {
    for (let r = 1; r <= game.rows; r++) {
      for (let c = 1; c <= game.cols; c++) {
        const k = game.grid[r][c]
        const fade = fading.find((f) => f.r === r && f.c === c)
        const kind = k !== EMPTY ? k : fade ? fade.k : EMPTY
        if (kind === EMPTY) continue
        const icon = game.picks[kind]
        const cls = [
          styles.tile,
          ORANGE_ICONS.has(icon) ? styles.orange : '',
          same(sel, [r, c]) ? styles.sel : '',
          hint?.some((h) => h[0] === r && h[1] === c) ? styles.hint : '',
          fade ? styles.gone : '',
        ].join(' ')
        tiles.push(
          <button
            key={`${r}-${c}`}
            className={cls}
            style={{ left: geo.left(c), top: geo.top(r), width: geo.p - 5, height: geo.py - 6 }}
            onClick={() => tap([r, c])}
            aria-label={`第 ${r} 行第 ${c} 列`}
            tabIndex={-1}
          >
            <svg viewBox="0 0 100 100" aria-hidden="true" dangerouslySetInnerHTML={{ __html: ICONS[icon] }} />
          </button>,
        )
      }
    }
  }

  return (
    <div className={styles.wrap}>
      <div className={styles.table}>
        <div className={styles.toolbar}>
          <span className={styles.stat}>{fmt(left)}</span>
          <span className={`${styles.time} ${left < game.limit * 0.2 ? styles.low : ''}`}>
            <i style={{ width: `${(left / game.limit) * 100}%` }} />
          </span>
          <span className={styles.stat}>剩 {remaining} 块</span>
          <button className={styles.tool} onClick={giveHint} disabled={game.status !== 'playing' || game.hints <= 0}>
            提示 {game.hints}
          </button>
          <button className={styles.tool} onClick={doShuffle} disabled={game.status !== 'playing' || game.shuffles <= 0}>
            重排 {game.shuffles}
          </button>
          <button className={styles.tool} onClick={togglePause} disabled={game.status === 'won' || game.status === 'lost'}>
            {game.status === 'paused' ? '继续' : '暂停'}
          </button>
          <button className={styles.tool} onClick={() => setSoundOn(!soundOn)} aria-label={soundOn ? '关音效' : '开音效'}>
            {soundOn ? '音效开' : '音效关'}
          </button>
          <button className={styles.tool} onClick={() => setGame(null)}>
            换难度
          </button>
        </div>

        <div ref={areaRef} className={styles.area}>
          {geo && (
            <div className={styles.board} style={{ width: geo.w, height: geo.h }}>
              {game.status !== 'paused' && tiles}
              {line && (
                <svg className={styles.line} width={geo.w} height={geo.h}>
                  <polyline points={line.map(([r, c]) => `${geo.cx(c)},${geo.cy(r)}`).join(' ')} />
                </svg>
              )}
              {toast && <div className={styles.toast}>{toast}</div>}
              {game.status !== 'playing' && (
                <div className={styles.overlay}>
                  <div>
                    {game.status === 'paused' && <p className={styles.big}>已暂停</p>}
                    {game.status === 'won' && (
                      <>
                        <p className={styles.big}>{game.record ? '新纪录！' : '全部消完！'}</p>
                        <p>
                          {DIFFICULTIES[game.difficulty].name} · {LAYOUTS[game.layout].name} · 还剩 {fmt(left)}
                        </p>
                      </>
                    )}
                    {game.status === 'lost' && (
                      <>
                        <p className={styles.big}>时间到</p>
                        <p>还剩 {remaining} 块没消</p>
                      </>
                    )}
                    <div className={styles.overlayActions}>
                      {game.status === 'paused' ? (
                        <button className={styles.primary} onClick={togglePause}>
                          继续
                        </button>
                      ) : (
                        <button className={styles.primary} onClick={() => start(game.difficulty)}>
                          再来一局
                        </button>
                      )}
                      <button className={styles.ghost} onClick={() => setGame(null)}>
                        换难度
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
