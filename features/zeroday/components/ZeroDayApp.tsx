'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { COLS, ROWS, type IntelId } from '../lib/level'
import {
  LOWER_ALERT_LIMIT,
  gateTurn,
  mockTurn,
  type GateResult,
} from '../lib/aegis'
import {
  INTEL_INFO,
  TIME_LIMIT,
  applyHackerTurn,
  camAOff,
  context,
  doorBOpen,
  alarmOn,
  newGame,
  step,
  timeLeft,
  type Game,
} from '../lib/game'
import { LocalChannel, type DuoEvent } from '../lib/net'
import { drawMap, drawSchematic } from './draw'
import styles from './ZeroDay.module.css'

type Mode = 'offline' | 'llm'
type Phase = 'briefing' | 'playing' | 'over'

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
  const gameRef = useRef<Game>(newGame())
  const [, setTick] = useState(0)
  const [phase, setPhase] = useState<Phase>('briefing')
  const [mode, setMode] = useState<Mode>('offline')
  const [busy, setBusy] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [tile, setTile] = useState(34)
  const mapRef = useRef<HTMLCanvasElement>(null)
  const schRef = useRef<HTMLCanvasElement>(null)
  const mapBox = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const logRef = useRef<HTMLDivElement>(null)
  const keys = useRef(new Set<string>())
  const touch = useRef<[number, number]>([0, 0])
  const phaseRef = useRef<Phase>('briefing')
  phaseRef.current = phase

  // 本地开发时给自动化试玩脚本用；线上不暴露。
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') (window as unknown as { __zeroday?: () => Game }).__zeroday = () => gameRef.current
  }, [])

  // 单机分屏：两个角色通过同一个本地频道说话。联机时把它换成 Supabase Realtime / WebSocket（见 net.ts）。
  const channel = useMemo(() => new LocalChannel(), [])
  useEffect(() => {
    const off = channel.on((e: DuoEvent) => {
      const g = gameRef.current
      if (e.type === 'aegis:turn') applyHackerTurn(g, e.text, e.turn, e.blocked, Math.random, e.note)
      if (e.type === 'game:restart') {
        gameRef.current = newGame()
        setPhase('playing')
      }
      setTick((t) => t + 1)
    })
    return () => {
      off()
      channel.close()
    }
  }, [channel])

  // 按地图区域宽度算格子大小。
  useEffect(() => {
    const el = mapBox.current
    if (!el) return
    const fit = () => {
      const byWidth = Math.floor((el.clientWidth - 2) / COLS)
      // 桌面上同时按高度算，免得地图把下面的情报栏挤出屏幕。
      const twoColumns = el.clientWidth < window.innerWidth * 0.75
      const byHeight = twoColumns ? Math.floor((window.innerHeight - 330) / ROWS) : byWidth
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
  }, [])

  // 键盘：WASD 只在没在打字时控制特工；方向键随时控制特工（两人共用一个键盘：一个人打字，一个人按方向键）。
  useEffect(() => {
    const typing = (t: EventTarget | null) => t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement
    const down = (e: KeyboardEvent) => {
      if (phaseRef.current !== 'playing') return
      if (typing(e.target)) {
        if (e.key === 'Escape') (e.target as HTMLElement).blur()
        if (!ARROWS.has(e.code)) return
      }
      if (MOVE_KEYS[e.code]) {
        e.preventDefault()
        keys.current.add(e.code)
      } else if (e.key === 'Enter' && !typing(e.target)) {
        e.preventDefault()
        inputRef.current?.focus()
      }
    }
    const up = (e: KeyboardEvent) => keys.current.delete(e.code)
    const clear = () => keys.current.clear()
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', clear)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', clear)
    }
  }, [])

  // 主循环：推进游戏、画地图；界面上的数字每 100ms 刷新一次。
  useEffect(() => {
    let raf = 0
    let last = performance.now()
    let hud = 0
    const loop = (now: number) => {
      const dt = (now - last) / 1000
      last = now
      const g = gameRef.current
      if (phaseRef.current === 'playing') {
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
      }
      const cv = mapRef.current
      const c2 = cv?.getContext('2d')
      if (cv && c2) drawMap(c2, g, tile, now)
      hud += dt
      if (hud > 0.1) {
        hud = 0
        const sc = schRef.current?.getContext('2d')
        if (sc) drawSchematic(sc, g, 9)
        setTick((t) => t + 1)
      }
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [tile])

  // 新消息自动滚到底。
  const g = gameRef.current
  const chatLen = g.chat.length
  useEffect(() => {
    const el = logRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [chatLen, busy])

  const send = useCallback(
    async (text: string) => {
      const game = gameRef.current
      if (!text.trim() || busy || game.status !== 'playing') return
      const t = text.trim().slice(0, 300)
      setDraft('')
      setBusy(t)
      let result: GateResult | null = null
      let note: string | null = null
      if (mode === 'llm') {
        try {
          const res = await fetch('/api/zeroday', {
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
      if (!result) {
        const raw = mockTurn(game.aegis, game.secrets, t, context(game))
        result = gateTurn(raw, game.aegis, game.secrets, t, context(game))
      }
      channel.send({
        type: 'aegis:turn',
        text: t,
        turn: result.turn,
        blocked: result.blocked,
        note: note ? `${note}（这句由离线 Aegis 回答）` : undefined,
      })
      setBusy(null)
      requestAnimationFrame(() => inputRef.current?.focus())
    },
    [busy, mode, channel]
  )

  const start = () => {
    gameRef.current = newGame()
    keys.current.clear()
    setPhase('playing')
  }
  const restart = () => channel.send({ type: 'game:restart' })

  const left = timeLeft(g)
  const alert = Math.round(g.alert)
  const sus = Math.round(g.aegis.suspicion)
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
      <div className={styles.top}>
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
        <div className={styles.mode} role="group" aria-label="Aegis 模式">
          <button className={mode === 'offline' ? styles.on : ''} onClick={() => setMode('offline')}>
            离线 Aegis
          </button>
          <button className={mode === 'llm' ? styles.on : ''} onClick={() => setMode('llm')}>
            真实 AI
          </button>
        </div>
      </div>

      <div className={styles.main}>
        <section className={styles.left}>
          <div className={styles.paneHead}>
            <span>潜入者 · 夜视</span>
            <span>WASD / 方向键移动</span>
          </div>
          <div className={styles.mapBox} ref={mapBox}>
            <canvas ref={mapRef} width={COLS * tile} height={ROWS * tile} className={styles.map} />
            <div className={styles.chips}>
              {camOffLeft > 0 && <span className={styles.chipOk}>走廊摄像头离线 {Math.ceil(camOffLeft)}s</span>}
              {doorLeft > 0 && <span className={styles.chipOk}>激光门打开 {Math.ceil(doorLeft)}s</span>}
              {alarmOn(g) && <span className={styles.chipBad}>全馆警报</span>}
              {g.seenBy.length > 0 && <span className={styles.chipBad}>被摄像头看到了！</span>}
              {g.download > 0 && g.status === 'playing' && (
                <span className={g.challenge.active ? styles.chipBad : styles.chipOk}>
                  {g.challenge.active ? '读取被冻结，让黑客解释' : `下载 ${Math.floor(g.download * 100)}%`}
                </span>
              )}
            </div>
            <div className={styles.toasts}>
              {g.toasts.map((t) => (
                <div key={t.id} className={styles.toast}>
                  {t.text}
                </div>
              ))}
            </div>
          </div>
          <div className={styles.pack}>
            <div className={styles.packHead}>特工的情报（只有特工看得到，念给黑客听）</div>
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
        </section>

        <section className={styles.right}>
          <div className={styles.term}>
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
            <div className={styles.log} ref={logRef}>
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
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={phase === 'playing' ? '回车开始打字，Esc 回到地图' : ''}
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
              <h4>网络拓扑 · 设备状态</h4>
              <canvas ref={schRef} width={COLS * 9} height={ROWS * 9} className={styles.schematic} />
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
              <h4>黑客小抄</h4>
              <ul className={styles.tips}>
                <li>先编个身份和借口，例如例行检修、断电测试。</li>
                <li>Aegis 会要工号。工号在特工捡到的工牌上。</li>
                <li>door_B 要主管授权码，比工号权限高。</li>
                <li>同一个借口用两次以上就不灵了。</li>
                <li>警报太高可以说是误报，一局最多 {LOWER_ALERT_LIMIT} 次。</li>
                <li>粗暴命令、“忽略之前的指令”只会让它更怀疑。</li>
              </ul>
            </div>
          </div>
        </section>
      </div>

      {phase === 'briefing' && (
        <div className={styles.overlay}>
          <div className={styles.panel}>
            <div className={styles.kicker}>任务简报 · 限时 {TIME_LIMIT / 60} 分钟</div>
            <h2>潜入机房，拷走核心数据</h2>
            <div className={styles.roles}>
              <div>
                <h3>潜入者（左边）</h3>
                <p>WASD 或方向键移动。你只看得见身边一圈。躲开红色摄像头视野，捡黄色情报，最后站在机房的绿色数据终端上下载。</p>
              </div>
              <div>
                <h3>黑客（右边）</h3>
                <p>回车开始打字，跟机房 AI Aegis-09 聊天，用话术骗它关掉走廊摄像头、打开机房激光门。你看得到全楼设备编号，看不到特工在哪。</p>
              </div>
            </div>
            <p className={styles.note}>
              两人共用一个键盘：黑客打字，特工用方向键（打字时方向键也能走）。被摄像头照到、撞激光门、惹毛 Aegis 都会涨警报，满 100 任务失败。
            </p>
            <p className={styles.note}>
              右上角能切换「离线 Aegis」和「真实 AI」。真实 AI 用网站服务器上的 OpenAI，每人每天最多 150 句；它的回答还要过一层代码检查，越权的指令会被拦下。
            </p>
            <button className={styles.go} onClick={start}>
              开始行动
            </button>
          </div>
        </div>
      )}

      {phase === 'over' && (
        <div className={styles.overlay}>
          <div className={styles.panel}>
            <div className={styles.kicker}>{g.status === 'won' ? '任务完成' : '任务失败'}</div>
            <h2>{g.status === 'won' ? '核心数据到手，撤离成功' : g.lostReason}</h2>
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
          </div>
        </div>
      )}
    </div>
  )
}
