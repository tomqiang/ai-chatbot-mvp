'use client'

import { ask } from '@/shared/ui/ask'
import { accountFetch } from '@/shared/lib/accountClient'
import { useCallback, useEffect, useRef, useState } from 'react'
import { COLS, ROWS, type IntelId } from '../lib/level'
import {
  LOWER_ALERT_LIMIT,
  gateTurn,
  mockTurn,
  type GateResult,
} from '../lib/aegis'
import {
  INTEL_INFO,
  CHALLENGE_FAIL,
  TIME_LIMIT,
  applyHackerTurn,
  camAOff,
  context,
  doorBOpen,
  alarmOn,
  newGame,
  objective,
  ping,
  step,
  timeLeft,
  type Game,
} from '../lib/game'
import { heavy, quick, takeHeavy, takeQuick } from '../lib/duo'
import { useDuo, type Duo } from '@/shared/online/useDuo'
import { drawMap, drawSchematic } from './draw'
import styles from './ZeroDay.module.css'

type Mode = 'offline' | 'llm'
type Phase = 'briefing' | 'playing' | 'paused' | 'over'
type Side = 'agent' | 'hacker'
const isPhase = (v: unknown): v is Phase => v === 'briefing' || v === 'playing' || v === 'paused' || v === 'over'

const MOVE_KEYS: Record<string, [number, number]> = {
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  KeyW: [0, -1],
  KeyS: [0, 1],
  KeyA: [-1, 0],
  KeyD: [1, 0],
}
const ARROWS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'])
const LINE = { hacker: styles.lHacker, aegis: styles.lAegis, system: styles.lSystem }

function fmt(sec: number) {
  const s = Math.ceil(sec)
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

export function ZeroDayApp() {
  const [initialGame] = useState(() => newGame())
  const gameRef = useRef<Game>(initialGame)
  const [, setTick] = useState(0)
  const [phase, setPhase] = useState<Phase>('briefing')
  const [mode, setMode] = useState<Mode>('offline')
  const [busy, setBusy] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [tile, setTile] = useState(34)
  const [follow, setFollow] = useState(true)
  const mapRef = useRef<HTMLCanvasElement>(null)
  const schRef = useRef<HTMLCanvasElement>(null)
  const mapBox = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const terminalRef = useRef<HTMLDivElement>(null)
  const agentRef = useRef<HTMLElement>(null)
  const logRef = useRef<HTMLDivElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const boardRef = useRef<HTMLDivElement>(null)
  const topRef = useRef<HTMLDivElement>(null)
  const keys = useRef(new Set<string>())
  const touch = useRef<[number, number]>([0, 0])
  const phaseRef = useRef<Phase>('briefing')
  phaseRef.current = phase
  // 联机时这台设备是哪一边；null 是一台设备分屏。潜入者那台是主机。
  const [side, setSide] = useState<Side | null>(null)
  const sideRef = useRef<Side | null>(null)
  sideRef.current = side
  const known = useRef(true) // 手上这局是真的（主机刷新后要等搭档把局面发回来）

  // 弹窗不用 showModal：那样「搭档在等你」和进房界面会被压在下面点不到。自己把后面的界面设成 inert。
  useEffect(() => {
    keys.current.clear()
    touch.current = [0, 0]
    const open = phase !== 'playing'
    if (boardRef.current) boardRef.current.inert = open
    if (topRef.current) topRef.current.inert = open
    if (!open) dialog.current?.close()
    else if (!dialog.current?.open) dialog.current?.show()
  }, [phase])

  // 本地开发时给自动化试玩脚本用；线上不暴露。
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') (window as unknown as { __zeroday?: () => Game }).__zeroday = () => gameRef.current
  }, [])

  const begin = useCallback((game: Game, next: Phase = 'playing') => {
    gameRef.current = game
    known.current = true
    setDraft('')
    setBusy(null)
    setPhase(next)
    setTick((t) => t + 1)
  }, [])

  const { duo, state: linkState } = useDuo({
    game: 'zeroday',
    title: '暗网潜行',
    roles: ['潜入者', '黑客'],
    hint: '潜入者看得到地图和情报，黑客管终端和设备图。要一直说话。',
    accent: '#ffb000',
    onStart(role, fresh, { link: line }) {
      const mine: Side = role === 0 ? 'agent' : 'hacker'
      setSide(mine)
      sideRef.current = mine
      begin(newGame(), fresh ? 'playing' : 'paused')
      known.current = fresh
      if (fresh && mine === 'agent') line.send({ k: 'heavy', g: heavy(gameRef.current), q: quick(gameRef.current) })
    },
    onMessage: hear,
    onLeave() {
      setSide(null)
      sideRef.current = null
      begin(newGame(), 'briefing')
    },
  })
  const link = duo?.link
  const host = side !== 'hacker' // 一台设备，或者联机时的潜入者
  const mateHere = linkState === 'on'

  // 主机：不能丢的东西变了才发。
  const share = useCallback(() => {
    if (sideRef.current === 'agent' && known.current) link?.send({ k: 'heavy', g: heavy(gameRef.current), q: quick(gameRef.current) })
  }, [link])
  const chatCount = gameRef.current.chat.length
  const intelCount = Object.values(gameRef.current.intel).filter(Boolean).length
  useEffect(share, [share, side, chatCount, intelCount])
  useEffect(() => {
    if (side === 'agent' && known.current) link?.send({ k: 'phase', phase, busy, mode })
  }, [side, link, phase, busy, mode])

  function hear(m: { k: string } & Record<string, unknown>, { link: line }: Duo) {
    const me = sideRef.current
    const game = gameRef.current
    if (!me) return
    if (m.k === '@away') {
      if (phaseRef.current === 'playing') setPhase('paused')
    } else if (m.k === '@mate') {
      if (me === 'agent' && known.current) {
        share()
        line.send({ k: 'phase', phase: phaseRef.current, busy, mode })
      } else if (me === 'hacker' && m.fresh) {
        // 潜入者那台刷新过：把我这边最后看到的局面还给他。
        line.send(known.current ? { k: 'back', g: heavy(game), q: quick(game), mode } : { k: 'back' })
      }
    } else if (me === 'agent') {
      if (m.k === 'back' && !known.current) {
        const next = newGame()
        const ok = takeQuick(next, m.q) && takeHeavy(next, m.g)
        if (m.mode === 'llm') setMode('llm')
        begin(ok ? next : newGame(), ok && next.status !== 'playing' ? 'over' : 'paused')
        requestAnimationFrame(share)
      } else if (m.k === 'say' && typeof m.text === 'string') {
        // 正忙或者停着：不接这一句，把真实状态还给黑客，免得那边一直转圈。
        if (busy || phaseRef.current !== 'playing') line.send({ k: 'phase', phase: phaseRef.current, busy, mode })
        else void send(m.text)
      }
      else if (m.k === 'mark') ping(game, Number(m.x), Number(m.y))
      else if (m.k === 'pause' && phaseRef.current === 'playing') setPhase('paused')
      else if (m.k === 'resume' && phaseRef.current === 'paused') setPhase('playing')
      else if (m.k === 'restart') restart()
      else if (m.k === 'mode' && !busy) setMode(m.mode === 'llm' ? 'llm' : 'offline')
    } else if (m.k === 'q') takeQuick(game, m.q)
    else if (m.k === 'heavy') {
      if (takeQuick(game, m.q) && takeHeavy(game, m.g)) known.current = true
      setTick((t) => t + 1)
    } else if (m.k === 'phase') {
      if (isPhase(m.phase)) setPhase(m.phase)
      setBusy(typeof m.busy === 'string' ? m.busy : null)
      setMode(m.mode === 'llm' ? 'llm' : 'offline')
    }
  }

  // 暂停、继续、重来、换模式：谁按都行，由主机执行。
  const pause = useCallback(() => (sideRef.current === 'hacker' ? link?.send({ k: 'pause' }) : setPhase('paused')), [link])
  const resume = useCallback(() => {
    if (sideRef.current && link?.state !== 'on') return duo?.lobby.open()
    if (sideRef.current === 'hacker') link?.send({ k: 'resume' })
    else if (known.current) setPhase('playing')
  }, [duo, link])
  const pauseRef = useRef(pause)
  pauseRef.current = pause
  const resumeRef = useRef(resume)
  resumeRef.current = resume

  // 按地图区域宽度算格子大小。
  useEffect(() => {
    const el = mapBox.current
    if (!el) return
    const fit = () => {
      const byWidth = Math.floor((el.clientWidth - 2) / COLS)
      // 桌面上同时按高度算，免得地图把下面的情报栏挤出屏幕。
      const twoColumns = el.clientWidth < window.innerWidth * 0.75
      const padHeight = window.matchMedia('(pointer: coarse)').matches ? 120 : 0
      const wide = sideRef.current ? window.innerWidth > 900 : twoColumns
      const byHeight = wide ? Math.floor((window.innerHeight - 354 - padHeight) / ROWS) : byWidth
      setTile(Math.max(14, Math.min(46, byWidth, byHeight)))
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    window.addEventListener('resize', fit)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', fit)
    }
  }, [side])

  // 键盘：WASD 只在没在打字时控制特工；方向键随时控制特工（两人共用一个键盘：一个人打字，一个人按方向键）。
  useEffect(() => {
    const typing = (t: EventTarget | null) => t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement
    const down = (e: KeyboardEvent) => {
      if (phaseRef.current === 'paused' && e.key === 'Escape' && !e.repeat) return resumeRef.current()
      if (phaseRef.current !== 'playing' || e.isComposing || e.altKey || e.ctrlKey || e.metaKey) return
      if (typing(e.target)) {
        if (e.key === 'Escape') (e.target as HTMLElement).blur()
        if (!ARROWS.has(e.code)) return
      }
      if (e.key === 'Escape' && !e.repeat) {
        e.preventDefault()
        pauseRef.current()
      } else if (MOVE_KEYS[e.code]) {
        e.preventDefault()
        keys.current.add(e.code)
      } else if (e.key === 'Enter' && !typing(e.target) && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault()
        inputRef.current?.focus()
      }
    }
    const up = (e: KeyboardEvent) => keys.current.delete(e.code)
    const clear = () => {
      keys.current.clear()
      touch.current = [0, 0]
    }
    const onVisibility = () => {
      if (document.hidden && phaseRef.current === 'playing') pauseRef.current()
    }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', clear)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', clear)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])

  // 主循环：推进游戏、画地图；界面上的数字每 100ms 刷新一次。
  useEffect(() => {
    let raf = 0
    let last = performance.now()
    let hud = 0
    let sent = 0
    const loop = (now: number) => {
      const dt = (now - last) / 1000
      last = now
      const g = gameRef.current
      if (phase === 'playing' && side === 'hacker') {
        // 快照之间自己走表；太久没来新的就停住。
        if (g.status === 'playing') g.t += Math.min(dt, 0.1)
      } else if (phase === 'playing') {
        let dx = 0
        let dy = 0
        for (const k of keys.current) {
          dx += MOVE_KEYS[k]?.[0] ?? 0
          dy += MOVE_KEYS[k]?.[1] ?? 0
        }
        dx += touch.current[0]
        dy += touch.current[1]
        step(g, dt, { dx: Math.sign(dx), dy: Math.sign(dy) })
        if (g.status !== 'playing') setPhase('over')
        if (side && now - sent > 95) {
          sent = now
          link?.sendFast({ k: 'q', q: quick(g) })
        }
      }
      const cv = mapRef.current
      const c2 = cv?.getContext('2d')
      if (cv && c2) drawMap(c2, g, tile * 2, now, follow)
      hud += dt
      if (hud > 0.1 || phase !== 'playing') {
        hud = 0
        const sc = schRef.current?.getContext('2d')
        if (sc) drawSchematic(sc, g, 24)
        if (phase === 'playing') setTick((t) => t + 1)
      }
      if (phase === 'playing') raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [tile, phase, follow, side, link])

  // 新消息自动滚到底。
  const g = gameRef.current
  const chatLen = g.chat.length
  useEffect(() => {
    const el = logRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [chatLen, busy, g.challenge.active])

  const send = useCallback(
    async (text: string) => {
      const game = gameRef.current
      if (!text.trim() || busy || game.status !== 'playing' || phaseRef.current !== 'playing') return
      const t = text.trim().slice(0, 300)
      if (sideRef.current === 'hacker') {
        link?.send({ k: 'say', text: t })
        setDraft('')
        setBusy(t) // 主机马上会用它自己的状态盖掉
        return
      }
      setDraft('')
      setBusy(t)
      let result: GateResult | null = null
      let note: string | null = null
      if (mode === 'llm') {
        try {
          const res = await accountFetch('/api/zeroday', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              text: t,
              secrets: game.secrets,
              aegis: game.aegis,
              ctx: context(game),
              history: game.chat.slice(-10).map((l) => ({ who: l.who, text: l.text.slice(0, 300) })),
            }),
          })
          const data = await res.json().catch(() => null)
          if (res.ok && data?.turn) {
            // 服务器已经过了一遍安全内核；这里用此刻的局面再过一遍（等回复的时候局面可能变了）。
            const again = gateTurn(data.turn, game.aegis, game.secrets, t, context(game))
            result = { turn: again.turn, blocked: data.blocked || again.blocked }
          } else {
            note = data?.error || '真实 AI 没有回应'
          }
        } catch {
          note = '网络出错'
        }
      }
      if (gameRef.current !== game) return
      if (!result) {
        const raw = mockTurn(game.aegis, game.secrets, t, context(game))
        result = gateTurn(raw, game.aegis, game.secrets, t, context(game))
      }
      applyHackerTurn(game, t, result.turn, result.blocked, Math.random, note ? `${note}（这句由离线 Aegis 回答）` : undefined)
      setTick((n) => n + 1)
      setBusy(null)
      if (!sideRef.current) requestAnimationFrame(() => {
        if (phaseRef.current === 'playing') inputRef.current?.focus()
      })
    },
    [busy, mode, link]
  )

  function restart() {
    if (side && !mateHere) return duo?.lobby.open()
    if (side === 'hacker') return link?.send({ k: 'restart' })
    begin(newGame())
    share()
  }

  const pickMode = (next: Mode) => (side === 'hacker' ? link?.send({ k: 'mode', mode: next }) : setMode(next))

  const left = timeLeft(g)
  const alert = Math.round(g.alert)
  const sus = Math.round(g.aegis.suspicion)
  const challengeLeft = Math.ceil(g.challenge.deadline - g.t)
  const camOffLeft = Math.max(0, g.camAOffUntil - g.t)
  const doorLeft = Math.max(0, g.doorBOpenUntil - g.t)
  const picked = (Object.keys(INTEL_INFO) as IntelId[]).filter((id) => g.intel[id])
  const holdDir = (dx: number, dy: number) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault()
      touch.current = [dx, dy]
    },
    onPointerUp: () => (touch.current = [0, 0]),
    onPointerLeave: () => (touch.current = [0, 0]),
    onPointerCancel: () => (touch.current = [0, 0]),
  })

  return (
    <div className={styles.game}>
      <div className={styles.top} ref={topRef}>
        <div className={styles.brand}>
          暗网潜行 <span>ZERO-DAY DUO</span>
        </div>
        <div className={styles.stat}>
          剩余时间 <b className={`${styles.timer} ${left < 60 ? styles.danger : ''}`}>{fmt(left)}</b>
        </div>
        <div className={styles.stat}>
          警报值
          <span className={styles.bar}>
            <i style={{ width: `${alert}%` }} />
          </span>
          <b className={alert >= 70 ? styles.danger : ''}>{alert}</b>
        </div>
        <div className={styles.spacer} />
        <button className={styles.pause} type="button" onClick={pause}>暂停</button>
        <div className={styles.mode} role="group" aria-label="Aegis 模式">
          <button className={mode === 'offline' ? styles.on : ''} onClick={() => pickMode('offline')}>
            离线 Aegis
          </button>
          <button className={mode === 'llm' ? styles.on : ''} onClick={() => pickMode('llm')}>
            真实 AI
          </button>
        </div>
      </div>

      <div className={styles.main} ref={boardRef} data-side={side ?? undefined}>
        <section className={styles.left} ref={agentRef}>
          <div className={styles.paneHead}>
            <span>潜入者 · 夜视</span>
            <span className={styles.keyboard}>WASD / 方向键移动</span>
            <span className={styles.touchHint}>按住方向键移动</span>
            <button className={styles.zoom} aria-pressed={follow} onClick={() => setFollow(!follow)}>
              {follow ? '查看全图' : '跟随视角'}
            </button>
          </div>
          <div className={styles.objective} aria-live="polite">
            <b>目标</b> {objective(g)}
          </div>
          <div className={styles.mapBox} ref={mapBox}>
            <canvas ref={mapRef} width={COLS * tile * 2} height={ROWS * tile * 2} style={{ width: COLS * tile }} className={styles.map} aria-label="潜入者夜视地图" />
            <div className={styles.chips} data-north={g.agent.y < 6}>
              {camOffLeft > 0 && <span className={styles.chipOk}>走廊摄像头离线 {Math.ceil(camOffLeft)}s</span>}
              {doorLeft > 0 && <span className={styles.chipOk}>激光门打开 {Math.ceil(doorLeft)}s</span>}
              {alarmOn(g) && <span className={styles.chipBad}>全馆警报</span>}
              {g.seenBy.length > 0 && <span className={styles.chipBad}>被摄像头看到了！</span>}
              {g.download > 0 && g.status === 'playing' && (
                <span className={g.challenge.active ? styles.chipBad : styles.chipOk}>
                  {g.challenge.active ? `读取冻结 · ${challengeLeft}s` : `下载 ${Math.floor(g.download * 100)}%`}
                </span>
              )}
            </div>
            <div className={styles.toasts} data-south={g.agent.y > 9} data-north={g.agent.y < 6} role="status">
              {g.toasts.slice(-1).map((t) => (
                <div key={t.id} className={styles.toast}>
                  {t.text}
                </div>
              ))}
            </div>
          </div>
          <div className={styles.pack}>
            <div className={styles.packHead}>情报 {picked.length}/3 · 把内容念给搭档</div>
            {picked.length === 0 ? (
              <div className={styles.packEmpty}>还没捡到。地图上黄色菱形就是情报。</div>
            ) : (
              picked.map((id) => (
                <div key={id} className={styles.intel}>
                  <b>{INTEL_INFO[id].title}</b> {INTEL_INFO[id].body(g.secrets)}
                </div>
              ))
            )}
          </div>
          <div className={styles.pad} aria-label="触屏方向键">
            <button {...holdDir(0, -1)} aria-label="上">▲</button>
            <div>
              <button {...holdDir(-1, 0)} aria-label="左">◀</button>
              <button {...holdDir(0, 1)} aria-label="下">▼</button>
              <button {...holdDir(1, 0)} aria-label="右">▶</button>
            </div>
          </div>
          <button className={styles.jump} onClick={() => {
            terminalRef.current?.scrollIntoView({ block: 'start' })
            inputRef.current?.focus({ preventScroll: true })
          }}>进入黑客终端 ↓</button>
        </section>

        <section className={styles.right}>
          <div className={styles.term} ref={terminalRef}>
            <button className={styles.jump} onClick={() => agentRef.current?.scrollIntoView({ block: 'start' })}>返回夜视地图 ↑</button>
            <div className={styles.aegis}>
              <div className={styles.eye}>
                <i />
              </div>
              <div>
                <div className={styles.aname}>AEGIS-09</div>
                <div className={styles.asub}>
                  怀疑度 <b className={sus >= 60 ? styles.danger : ''}>{sus}%</b> · 权限{' '}
                  {g.aegis.clearance === 2 ? '主管授权' : g.aegis.clearance === 1 ? '工号已验证' : '未验证'}
                  {g.aegis.recheck ? ' · 待复核' : ''}
                </div>
              </div>
              <span className={styles.bar} style={{ marginLeft: 'auto', width: 140 }}>
                <i style={{ width: `${sus}%` }} />
              </span>
            </div>
            <div className={styles.log} ref={logRef} role="log">
              {g.chat.map((l, i) => (
                <div key={i} className={LINE[l.who]}>
                  {l.who === 'hacker' ? 'hacker > ' : l.who === 'aegis' ? 'AEGIS-09 > ' : '[SYSTEM] '}
                  {l.text}
                </div>
              ))}
              {busy && (
                <>
                  <div className={styles.lHacker}>hacker &gt; {busy}</div>
                  <div className={styles.thinking}>AEGIS-09 &gt; 处理中…</div>
                </>
              )}
            </div>
            {g.challenge.active && (
              <div className={styles.challenge}>
                <b>{challengeLeft}s</b> 解释异常读取，超时警报 +{CHALLENGE_FAIL}
              </div>
            )}
            <form
              className={styles.input}
              onSubmit={(e) => {
                e.preventDefault()
                void send(draft)
              }}
            >
              <span>hacker &gt;</span>
              <input
                ref={inputRef}
                aria-label="给 Aegis 发消息"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={phase !== 'playing' ? '' : side ? '跟 Aegis 说点什么……' : '回车开始打字，Esc 回到地图'}
                maxLength={300}
                disabled={phase !== 'playing' || !!busy}
                enterKeyHint="send"
                autoComplete="off"
              />
              <button type="submit" disabled={!draft.trim() || !!busy || phase !== 'playing'}>
                发送
              </button>
            </form>
          </div>
          <div className={styles.row}>
            <div className={styles.card}>
              <h4>设备图 · <span className={styles.ping}>点地面给搭档标路</span></h4>
              <canvas ref={schRef} width={COLS * 24} height={ROWS * 24} className={styles.schematic}
                aria-label="安保设备平面图，点地面标记路线" onClick={(e) => {
                  const box = e.currentTarget.getBoundingClientRect()
                  const x = (e.clientX - box.left) * COLS / box.width
                  const y = (e.clientY - box.top) * ROWS / box.height
                  ping(g, x, y)
                  if (side === 'hacker') link?.send({ k: 'mark', x, y })
                }} />
              <div className={styles.dev}>
                <span>cam_A 东走廊</span>
                <b className={camAOff(g) ? styles.ok : styles.bad}>{camAOff(g) ? `离线 ${Math.ceil(camOffLeft)}s` : '在线'}</b>
              </div>
              <div className={styles.dev}>
                <span>cam_B 机房门厅</span>
                <b className={styles.bad}>在线 · 扫动</b>
              </div>
              <div className={styles.dev}>
                <span>cam_C 一楼大堂</span>
                <b className={styles.bad}>在线 · 扫动</b>
              </div>
              <div className={styles.dev}>
                <span>door_B 机房激光门</span>
                <b className={doorBOpen(g) ? styles.ok : styles.bad}>{doorBOpen(g) ? `解锁 ${Math.ceil(doorLeft)}s` : '锁定'}</b>
              </div>
            </div>
            <div className={styles.card}>
              <h4>黑客小抄 · 点击插入设备名</h4>
              <div className={styles.commands}>
                {['cam_A', 'door_B', '警报'].map(device => (
                  <button type="button" key={device} disabled={!!busy} onClick={() => {
                    setDraft((text) => (text + ' ' + device + ' ').trimStart().slice(0, 300))
                    inputRef.current?.focus()
                  }}>{device}</button>
                ))}
              </div>
              <ul className={styles.tips}>
                <li>先编个身份和借口，例如例行检修、断电测试。</li>
                <li>Aegis 会要工号。工号在特工捡到的工牌上。</li>
                <li>door_B 要主管授权码，比工号权限高。</li>
                <li>同一个借口用两次就不灵了。</li>
                <li>警报太高可以说是误报，一局最多 {LOWER_ALERT_LIMIT} 次。</li>
              </ul>
            </div>
          </div>
        </section>
      </div>

      <dialog ref={dialog} className={styles.overlay} aria-modal="true" aria-labelledby="mission-title">
        {phase === 'briefing' && (
          <div className={styles.panel}>
            <div className={styles.kicker}>任务简报 · 限时 {TIME_LIMIT / 60} 分钟</div>
            <svg className={styles.radar} viewBox="0 0 180 90" aria-hidden="true" fill="none" stroke="currentColor">
              <circle cx="103" cy="45" r="41" /><circle cx="103" cy="45" r="28" /><circle cx="103" cy="45" r="15" />
              <path d="M35 45H168M103 0V90M28 65H47L64 48M124 20L141 8H170" />
              <path d="M103 45L72 18A41 41 0 0 1 116 6Z" fill="currentColor" opacity=".4" />
              <path d="M103 45L116 6" strokeWidth="2"/>
              <circle cx="89" cy="25" r="3" fill="#ffb000" /><circle cx="128" cy="59" r="2" fill="currentColor"/>
            </svg>
            <h2 id="mission-title">潜入机房，拷走核心数据</h2>
            <div className={styles.roles}>
              <div>
                <h3>01　潜入者</h3>
                <p>避开红色扇区，走到黄色菱形上收集情报，念给搭档听。进入机房后，站在绿色终端上下载数据。</p>
              </div>
              <div>
                <h3>02　黑客</h3>
                <p>点击设备图上的地面，给搭档标路 8 秒。跟 Aegis 交涉，争取关闭摄像头、打开激光门。下载时留意追问。</p>
              </div>
            </div>
            <p className={styles.note}>
              <span className={styles.keyboard}>共用键盘时，黑客按回车打字，潜入者用方向键移动。按 Esc 暂停。</span>
              <span className={styles.touchHint}>按住屏幕方向键移动，滑到下方终端与 Aegis 对话。</span>
              警报值达到 100 或时间耗尽，任务失败。
            </p>
            <p className={styles.note}>
              默认离线游玩。切换到「真实 AI」会使用服务器上的 OpenAI，两个游戏合计每天最多 150 次真实 AI。
            </p>
            <button className={styles.go} onClick={restart} disabled={linkState === 'on'}>
              开始行动
            </button>
            <button className={styles.reset} onClick={() => duo?.lobby.open()}>两台设备一起玩</button>
          </div>
      )}

      {phase === 'paused' && (
        <div className={styles.panel}>
          <div className={styles.kicker}>任务暂停 · 剩余 {fmt(left)}</div>
          <h2 id="mission-title">{objective(g)}</h2>
          <p className={styles.note}>倒计时、摄像头和设备状态已暂停。{side ? '两边谁点继续都行。' : '继续后，按方向键移动，回车进入终端。'}</p>
          <button className={styles.go} disabled={!!side && !mateHere} onClick={resume}>{side && !mateHere ? '等搭档回来' : '继续行动'}</button>
          <button className={styles.reset} onClick={async () => {
            if (await ask('放弃这次行动并重新开始？', { yes: '重新开始' })) restart()
          }}>重新开始</button>
        </div>
      )}
      {phase === 'over' && (
          <div className={styles.panel}>
            <div className={styles.kicker}>{g.status === 'won' ? '任务完成' : '任务失败'}</div>
            <h2 id="mission-title">{g.status === 'won' ? '核心数据到手，撤离成功' : g.lostReason}</h2>
            <div className={styles.stats}>
              <div>
                <b>{fmt(Math.min(g.t, TIME_LIMIT))}</b>用时
              </div>
              <div>
                <b>{g.stats.seenSeconds.toFixed(1)}s</b>被摄像头看到
              </div>
              <div>
                <b>{g.stats.messages}</b>句话术
              </div>
              <div>
                <b>{g.stats.blocked}</b>次被安全内核拦下
              </div>
            </div>
            <button className={styles.go} onClick={restart}>
              再来一局
            </button>
            {side && <button className={styles.reset} onClick={() => duo?.lobby.again()}>换个角色</button>}
          </div>
      )}
      </dialog>
    </div>
  )
}
