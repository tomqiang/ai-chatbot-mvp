'use client'

import { useEffect, useReducer, useRef, useState } from 'react'
import { accountKey } from '@/shared/lib/accountClient'
import { OnlineLink } from '@/shared/online/link'
import { Lobby } from '@/shared/online/lobby'
import { BELL, CARDS, LAYOUTS, left, WINS, type CardId, type Side } from '../lib/game'
import { Session, type AimMsg } from '../lib/session'
import type { Level } from '../lib/bot'
import { sounds } from '../lib/sounds'
import { FlickView } from '../lib/view'
import styles from '@/features/desk-clay/ui.module.css'

const LEVELS: { id: Level; name: string }[] = [
  { id: 'easy', name: '手抖的' },
  { id: 'normal', name: '普通' },
  { id: 'hard', name: '课间之王' },
]
const FULL = 160 // 往后拉这么远就是满力
const LEAST = 0.12

interface Engine {
  s: Session
  view: FlickView
  lobby: Lobby
  setHop(on: boolean): void
}

const cardName = (id: CardId) => CARDS.find((c) => c.id === id)!

export function EraserFlick() {
  const host = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const engine = useRef<Engine | null>(null)
  const [, redraw] = useReducer((n: number) => n + 1, 0)
  const [hop, setHop] = useState(false)
  const [level, setLevel] = useState<Level>('normal')
  const [quiet, setQuiet] = useState(false)
  const [help, setHelp] = useState(false)
  const [note, setNote] = useState('')
  const [broken, setBroken] = useState(false)
  const [seconds, setSeconds] = useState(0)

  useEffect(() => {
    const box = host.current
    const cv = canvas.current
    if (!box || !cv) return
    let view: FlickView
    try {
      view = new FlickView(cv)
    } catch (error) {
      console.error('弹橡皮画面打不开:', error)
      setBroken(true)
      return
    }
    try {
      sounds.on = localStorage.getItem(accountKey('desk-duo:quiet')) !== '1'
      setQuiet(!sounds.on)
    } catch {
      // 读不到就开着声音
    }

    const link = new OnlineLink({ game: 'eraser-flick', name: '弹橡皮' })
    let aim: AimMsg | null = null
    let hopOn = false
    let pointer = -1
    let noteTimer: ReturnType<typeof setTimeout> | null = null
    const say = (text: string) => {
      setNote(text)
      if (noteTimer) clearTimeout(noteTimer)
      noteTimer = setTimeout(() => setNote(''), 2600)
    }
    const setHopOn = (on: boolean) => {
      hopOn = on && s.game.hops[s.actor] > 0
      setHop(hopOn)
      if (aim) aim = { ...aim, hop: hopOn }
    }

    let phase = ''
    const s = new Session(link, {
      before: () => view.before(),
      event(ev) {
        view.events(ev)
        for (const h of ev.hits) sounds.hit(Math.min(1, h.power / 1100))
        if (ev.lands.length) sounds.hit(0.5)
        for (const o of ev.outs) o.how === 'covered' ? sounds.cover() : sounds.fall()
      },
      acted(a, side) {
        if (a.t === 'flick') {
          sounds.flick(Math.min(1, Math.sqrt(a.dx * a.dx + a.dy * a.dy) / 1000))
          navigator.vibrate?.(12)
          if (s.game.flicks === BELL) {
            sounds.bell()
            say('打铃了！桌子开始一圈圈往里缩')
          }
        } else if (a.t === 'pick') {
          sounds.tap()
          const who = s.mode === 'pass' ? (side === 0 ? '红方' : '蓝方') : side === s.me ? '你' : '对方'
          say(`${who}拿到「${cardName(a.card).name}」`)
        } else if (a.t === 'skip') say('时间到，这一手没弹')
      },
      changed() {
        const g = s.game
        aim = null
        pointer = -1
        hopOn = false
        setHop(false)
        view.sync(g)
        const now = `${s.mode}:${s.match}:${g.round}:${g.phase}`
        if (now !== phase) {
          phase = now
          if (s.mode !== 'menu') {
            if (g.phase === 'over') (s.mode === 'pass' || g.loser !== s.me ? sounds.win : sounds.lose).call(sounds)
            else if (g.phase === 'aim' && g.flicks === 0 && g.round > 1) say(LAYOUTS.find((l) => l.id === g.layout)!.name)
            if (g.phase === 'over' && s.mode !== 'pass' && s.counts) keepScore(s.mode, g.loser !== s.me)
          }
        } else if (g.phase === 'aim' && s.mode === 'online' && s.mine) sounds.turn()
        lobby?.hush(s.mode === 'bot' || s.mode === 'pass')
        size()
        redraw()
      },
    })

    const size = () => {
      const W = box.clientWidth
      const H = box.clientHeight
      if (!W || !H) return
      const low = H < 480 && W > H
      view.resize(W, H, s.mode === 'pass' ? 0 : s.me, low ? { l: 96, r: 96, t: 58, b: 14 } : { l: W < 640 ? 14 : 52, r: W < 640 ? 14 : 52, t: W < 640 ? 118 : 104, b: 92 })
    }

    const lobby = new Lobby({
      link,
      title: '弹橡皮',
      accent: '#ffb35c',
      hint: '轮流弹，先赢 3 局',
      onStart: (_role, fresh) => {
        s.startOnline(fresh)
        view.sync(s.game)
      },
      onLeave: () => {
        s.quit()
        say('已退出两台设备的对局')
      },
    })

    engine.current = { s, view, lobby, setHop: setHopOn }

    // ---- 手指 ----
    const spot = (e: PointerEvent) => {
      const r = cv.getBoundingClientRect()
      return view.toDesk(e.clientX - r.left, e.clientY - r.top)
    }
    const can = () => s.mode !== 'menu' && s.mode !== 'bot' ? s.game.phase === 'aim' && s.mine && !s.paused : s.mode === 'bot' && s.game.phase === 'aim' && s.mine
    const down = (e: PointerEvent) => {
      sounds.unlock()
      if (!can() || pointer >= 0 || (e.pointerType === 'mouse' && e.button !== 0)) return
      const p = spot(e)
      let best = 78 // 手指离橡皮多远还算按住了它
      let id = -1
      for (const b of s.game.world.bodies) {
        if (b.side !== s.actor || b.out) continue
        const d = Math.sqrt((b.x - p.x) ** 2 + (b.y - p.y) ** 2)
        if (d < best) {
          best = d
          id = b.id
        }
      }
      if (id < 0) return
      pointer = e.pointerId
      cv.setPointerCapture(e.pointerId)
      aim = { id, dx: 0, dy: 0, hop: hopOn }
      sounds.tap()
      e.preventDefault()
    }
    const move = (e: PointerEvent) => {
      if (e.pointerId !== pointer || !aim) return
      const b = s.game.world.bodies.find((x) => x.id === aim!.id)
      if (!b) return
      const p = spot(e)
      let dx = (b.x - p.x) / FULL
      let dy = (b.y - p.y) / FULL
      const len = Math.sqrt(dx * dx + dy * dy)
      if (len < LEAST) dx = dy = 0
      else if (len > 1) {
        dx /= len
        dy /= len
      }
      aim = { ...aim, dx: Math.trunc(dx * 1000), dy: Math.trunc(dy * 1000), hop: hopOn }
    }
    const up = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return
      pointer = -1
      const a = aim
      aim = null
      if (e.type === 'pointerup' && a && (a.dx || a.dy)) s.do({ t: 'flick', ...a })
      else s.showAim(null)
    }
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && aim) {
        aim = null
        pointer = -1
        s.showAim(null)
      } else if (e.key === ' ' && can() && !(e.target instanceof HTMLButtonElement)) {
        setHopOn(!hopOn)
        e.preventDefault()
      }
    }
    cv.addEventListener('pointerdown', down)
    cv.addEventListener('pointermove', move)
    cv.addEventListener('pointerup', up)
    cv.addEventListener('pointercancel', up)
    window.addEventListener('keydown', key)
    const watch = new ResizeObserver(size)
    watch.observe(box)
    size()
    view.sync(s.game)

    // ---- 每一帧 ----
    let raf = 0
    let last = performance.now()
    let shown = -1
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop)
      const dt = Math.min(0.1, Math.max(0, (t - last) / 1000))
      last = t
      s.update(dt)
      if (aim && s.mine) s.showAim(aim)
      const hot = can() && !aim ? s.game.world.bodies.filter((b) => b.side === s.actor && !b.out).map((b) => b.id) : []
      view.draw(s.game, s.alpha, dt, aim ?? s.mateAim, hot)
      const sec = Math.ceil(s.clock)
      if (sec !== shown) {
        shown = sec
        setSeconds(sec)
      }
    }
    raf = requestAnimationFrame(loop)

    if (process.env.NODE_ENV !== 'production') (window as unknown as { __flick?: Engine }).__flick = engine.current

    return () => {
      cancelAnimationFrame(raf)
      watch.disconnect()
      window.removeEventListener('keydown', key)
      cv.removeEventListener('pointerdown', down)
      cv.removeEventListener('pointermove', move)
      cv.removeEventListener('pointerup', up)
      cv.removeEventListener('pointercancel', up)
      if (noteTimer) clearTimeout(noteTimer)
      lobby.destroy()
      link.dispose()
      view.dispose()
      engine.current = null
    }
  }, [])

  const e = engine.current
  const s = e?.s
  const g = s?.game
  const playing = !!s && !!g && s.mode !== 'menu'
  const me: Side = !s || s.mode === 'pass' ? 0 : s.me
  const foe = (1 - me) as Side
  const names: [string, string] = s?.mode === 'pass' ? ['红方', '蓝方'] : ['你', s?.mode === 'bot' ? '电脑' : '对方']
  const nameOf = (side: Side) => (side === me ? names[0] : names[1])
  const mute = () => {
    sounds.on = quiet
    setQuiet(!quiet)
    try {
      localStorage.setItem(accountKey('desk-duo:quiet'), quiet ? '0' : '1')
    } catch {
      // 只管这一次也行
    }
  }

  const plate = (side: Side, right: boolean) => {
    if (!g) return null
    const all = g.world.bodies.filter((b) => b.side === side).length
    return (
      <div className={`${styles.plate} ${right ? styles.right : ''} ${side === 0 ? styles.red : styles.blue} ${g.turn === side && g.phase === 'aim' ? styles.now : ''}`}>
        <span className={styles.head} aria-hidden="true">
          <i />
        </span>
        <div className={styles.info}>
          <div className={styles.line}>
            <b>{nameOf(side)}</b>
            <span className={styles.stars} role="img" aria-label={`赢了 ${g.wins[side]} 局`}>
              {Array.from({ length: WINS }, (_, i) => (
                <i key={i} className={i < g.wins[side] ? styles.won : ''}>★</i>
              ))}
            </span>
          </div>
          <div className={styles.rubbers} role="img" aria-label={`还剩 ${left(g, side)} 块橡皮`}>
            {Array.from({ length: all }, (_, i) => (
              <i key={i} className={i < left(g, side) ? '' : styles.lost} />
            ))}
          </div>
        </div>
      </div>
    )
  }

  let title = ''
  if (playing) {
    if (s.paused) title = '等搭档回来'
    else if (g.phase === 'aim') title = s.mode === 'pass' ? `${names[g.turn]}弹` : s.mine ? (g.more > 0 ? '你可以连弹两下' : '轮到你了') : `${names[1]}在瞄准`
    else if (g.phase === 'pick') title = s.mode !== 'pass' && !s.mine ? `${names[1]}在挑文具卡` : ''
    else if (g.phase === 'draw') title = '一起掉光了，重来'
  }

  return (
    <div ref={host} className={styles.stage}>
      <canvas ref={canvas} className={styles.canvas} aria-label="课桌：按住自己的橡皮往后拉，松手弹出去" />

      {playing && (
        <>
          <div className={styles.top}>
            {plate(me, false)}
            <div className={styles.mid} role="status">
              <span className={styles.title}>{title}</span>
              {s.mode === 'online' && g.phase === 'aim' && !s.paused && seconds <= 10 && <span className={styles.clock}>{seconds}</span>}
            </div>
            {plate(foe, true)}
          </div>
          {g.phase === 'aim' && s.mine && !s.paused && (
            <div className={styles.kinds} role="group" aria-label="怎么弹">
              <button className={hop ? '' : styles.on} aria-pressed={!hop} onClick={() => e!.setHop(false)}>平弹</button>
              <button className={`${styles.hop} ${hop ? styles.on : ''}`} aria-pressed={hop} disabled={g.hops[s.actor] < 1} onClick={() => e!.setHop(true)}>
                挑弹 <small>剩 {g.hops[s.actor]}</small>
              </button>
            </div>
          )}
          <div className={styles.tools}>
            <button onClick={() => setHelp(true)} aria-label="怎么玩">?</button>
            <button onClick={mute} aria-label={quiet ? '打开声音' : '关掉声音'} aria-pressed={quiet}>{quiet ? '静' : '♪'}</button>
            {s.mode !== 'online' && <button onClick={() => s.quit()} aria-label="回到菜单">×</button>}
          </div>
        </>
      )}

      {note && <div className={styles.note} role="status">{note}</div>}

      {s?.mode === 'menu' && !help && (
        <div className={styles.veil}>
          <div className={styles.card}>
            <h1>弹橡皮</h1>
            <p>把对方的橡皮弹下桌，或者跳起来压住它。先赢 {WINS} 局。</p>
            <button className={styles.big} onClick={() => { sounds.unlock(); e!.lobby.open() }}>两台设备对战</button>
            <button className={styles.plain} onClick={() => { sounds.unlock(); s.startPass() }}>同一块屏，轮流弹</button>
            <div className={styles.solo}>
              <button className={styles.plain} onClick={() => { sounds.unlock(); s.startBot(level) }}>和电脑练手</button>
              <div role="group" aria-label="电脑多厉害" className={styles.levels}>
                {LEVELS.map((l) => (
                  <button key={l.id} aria-pressed={level === l.id} className={level === l.id ? styles.on : ''} onClick={() => setLevel(l.id)}>{l.name}</button>
                ))}
              </div>
            </div>
            <button className={styles.link} onClick={() => setHelp(true)}>怎么玩</button>
            <Record />
          </div>
        </div>
      )}

      {playing && g.phase === 'pick' && (s.mode === 'pass' || s.mine) && !s.paused && (
        <div className={`${styles.veil} ${styles.light}`}>
          <div className={styles.pick}>
            <h2>{s.mode === 'pass' ? `${names[g.loser!]}输了这局，` : '这局输了，'}挑一张文具卡翻盘</h2>
            <p>这一盘后面每局都有效，下一局{s.mode === 'pass' ? '也' : '你'}先弹。</p>
            <div className={styles.offers}>
              {g.offer.map((id) => (
                <button key={id} onClick={() => s.do({ t: 'pick', card: id })}>
                  <Icon id={id} />
                  <b>{cardName(id).name}</b>
                  <span>{cardName(id).text}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {playing && g.phase === 'over' && (
        <div className={`${styles.veil} ${styles.light}`}>
          <div className={styles.card}>
            <h1>{s.mode === 'pass' ? `${names[1 - g.loser!]}赢了` : g.loser === me ? '这盘输了' : '你赢了'}</h1>
            <p className={styles.score}>{g.wins[me]} : {g.wins[foe]}</p>
            <button className={styles.big} disabled={s.paused} onClick={() => s.do({ t: 'again' })}>再来一盘</button>
            {s.mode !== 'online' && <button className={styles.plain} onClick={() => s.quit()}>回到菜单</button>}
          </div>
        </div>
      )}

      {help && (
        <div className={styles.veil} role="dialog" aria-modal="true" aria-label="怎么玩">
          <div className={styles.card}>
            <h2>怎么玩</h2>
            <ol className={styles.rules}>
              <li><b>弹：</b>按住自己的橡皮往后拉，松手就弹出去。拉得越远越用力，太猛自己也会掉下桌。</li>
              <li><b>挑弹：</b>每局一次，橡皮会跳起来，落在对方身上就直接压掉它。</li>
              <li><b>文具卡：</b>输的人挑一张，这一盘一直有效，下一局还先弹。</li>
              <li><b>打铃：</b>弹满 {BELL} 下以后，桌子一圈圈往里缩，红线外面的会掉。</li>
            </ol>
            <button className={styles.big} onClick={() => setHelp(false)}>知道了</button>
          </div>
        </div>
      )}

      {broken && (
        <div className={styles.veil}>
          <div className={styles.card}>
            <h2>这个浏览器画不出 3D</h2>
            <p>换 Safari 或 Chrome 的新版本再打开试试。</p>
          </div>
        </div>
      )}
    </div>
  )
}

// ---- 战绩，记在这台设备上 ----

type Tally = Record<string, [number, number]>
const tallyKey = () => accountKey('eraser-flick:tally')

function readTally(): Tally {
  try {
    return JSON.parse(localStorage.getItem(tallyKey()) ?? '{}') as Tally
  } catch {
    return {}
  }
}

function keepScore(mode: string, won: boolean) {
  try {
    const t = readTally()
    const [a, b] = t[mode] ?? [0, 0]
    t[mode] = won ? [a + 1, b] : [a, b + 1]
    localStorage.setItem(tallyKey(), JSON.stringify(t))
  } catch {
    // 记不住就算了
  }
}

function Record() {
  const [t, set] = useState<Tally>({})
  useEffect(() => set(readTally()), [])
  if (!t.online && !t.bot) return null
  return (
    <p className={styles.tally}>
      {t.online && <span>对搭档 {t.online[0]} 胜 {t.online[1]} 负</span>}
      {t.bot && <span>对电脑 {t.bot[0]} 胜 {t.bot[1]} 负</span>}
    </p>
  )
}

function Icon({ id }: { id: CardId }) {
  const rubber = (x: number, y: number, w: number, h: number, key?: number) => (
    <g key={key}>
      <rect x={x} y={y} width={w} height={h} rx={h * 0.26} fill="#fff6e8" />
      <rect x={x} y={y - 0.5} width={w * 0.62} height={h + 1} rx={3} fill="#ff7455" />
      <rect x={x + w * 0.1} y={y} width={2.4} height={h} fill="#fff6e8" />
    </g>
  )
  return (
    <svg viewBox="0 0 72 56" aria-hidden="true">
      {id === 'giant' && <>{rubber(5, 11, 62, 34)}</>}
      {id === 'glue' && <>{rubber(14, 12, 44, 24)}<path d="M12 40h48M16 46h40" stroke="#a184db" strokeWidth="5" strokeLinecap="round" /></>}
      {id === 'extra' && <>{[0, 1, 2, 3].map((i) => rubber(8 + (i % 2) * 30, 9 + Math.floor(i / 2) * 21, 26, 15, i))}</>}
      {id === 'hops' && <>{rubber(40, 32, 28, 16)}<path d="M8 40C14 4 44 4 52 26" fill="none" stroke="#a184db" strokeWidth="4.5" strokeLinecap="round" strokeDasharray="1 8" /></>}
      {id === 'wall' && <><rect x="8" y="6" width="13" height="44" rx="3" fill="#8fdcb8" /><path d="M9 14h5M9 21h7M9 28h5M9 35h7M9 42h5" stroke="#4a332b" strokeWidth="1.8" />{rubber(30, 19, 34, 19)}</>}
      {id === 'double' && <>{rubber(8, 8, 28, 16)}{rubber(8, 32, 28, 16)}<path d="M42 16h20m-7-6 7 6-7 6M42 40h20m-7-6 7 6-7 6" fill="none" stroke="#a184db" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" /></>}
    </svg>
  )
}
