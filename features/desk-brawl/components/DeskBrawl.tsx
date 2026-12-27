'use client'

import { useEffect, useReducer, useRef, useState } from 'react'
import { accountKey } from '@/shared/lib/accountClient'
import { OnlineLink } from '@/shared/online/link'
import { Lobby } from '@/shared/online/lobby'
import ui from '@/features/desk-clay/ui.module.css'
import type { Level } from '../lib/bot'
import { AGAIN, BELL, CARDS, JUMP, LEFT, PICK, PUSH, RIGHT, STAGES, WINS, type CardId, type Side } from '../lib/game'
import { Input } from '../lib/input'
import { Session } from '../lib/session'
import { sounds } from '../lib/sounds'
import { BrawlView } from '../lib/view'
import styles from './DeskBrawl.module.css'

const LEVELS: { id: Level; name: string }[] = [
  { id: 'easy', name: '慢半拍' },
  { id: 'normal', name: '普通' },
  { id: 'hard', name: '小霸王' },
]
const NAMES = ['擦擦', '墨团']

interface Engine {
  s: Session
  view: BrawlView
  lobby: Lobby
  input: Input
  press(bits: number, side: Side): void
}

const card = (id: CardId) => CARDS.find((c) => c.id === id)!

export function DeskBrawl() {
  const host = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const pad = useRef<HTMLDivElement>(null)
  const engine = useRef<Engine | null>(null)
  const [, redraw] = useReducer((n: number) => n + 1, 0)
  const [level, setLevel] = useState<Level>('normal')
  const [quiet, setQuiet] = useState(false)
  const [help, setHelp] = useState(false)
  const [note, setNote] = useState('')
  const [broken, setBroken] = useState(false)
  const [touch, setTouch] = useState(false)
  const helpOpen = useRef(false)
  helpOpen.current = help

  useEffect(() => {
    const box = host.current
    const cv = canvas.current
    if (!box || !cv) return
    let view: BrawlView
    try {
      view = new BrawlView(cv)
    } catch (error) {
      console.error('课桌乱斗画面打不开:', error)
      setBroken(true)
      return
    }
    setTouch(matchMedia('(any-pointer: coarse)').matches)
    try {
      sounds.on = localStorage.getItem(accountKey('desk-duo:quiet')) !== '1'
      setQuiet(!sounds.on)
    } catch {
      // 读不到就开着声音
    }

    const link = new OnlineLink({ game: 'desk-brawl', name: '课桌乱斗' })
    const s = new Session(link)
    const input = new Input()
    let noteTimer: ReturnType<typeof setTimeout> | null = null
    const say = (text: string) => {
      setNote(text)
      if (noteTimer) clearTimeout(noteTimer)
      noteTimer = setTimeout(() => setNote(''), 2200)
    }
    // 界面上的按钮（挑卡、再来）也变成按键，按几帧就松开
    let pulse: { bits: number; side: Side; left: number } | null = null
    const press = (bits: number, side: Side) => {
      pulse = { bits, side, left: 6 }
      sounds.tap()
    }

    const size = () => {
      const W = box.clientWidth
      const H = box.clientHeight
      if (!W || !H) return
      const low = H < 480 && W > H
      view.resize(W, H, low ? { l: 8, r: 8, t: 54, b: 6 } : { l: 8, r: 8, t: 92, b: W < 640 ? 170 : 24 })
    }
    const lobby = new Lobby({
      link,
      title: '课桌乱斗',
      accent: '#ffb35c',
      hint: '先赢 4 局',
      onStart: (_role, fresh) => {
        s.startOnline(fresh)
        input.clear()
        redraw()
      },
      onLeave: () => {
        s.quit()
        say('已退出两台设备的对局')
        redraw()
      },
    })
    engine.current = { s, view, lobby, input, press }

    // ---- 触屏按钮：手指可以在左右键之间滑来滑去 ----
    const fingers = new Map<number, number>()
    const zone = pad.current
    const under = (x: number, y: number) => {
      let k = 0
      for (const el of zone?.querySelectorAll<HTMLElement>('[data-key]') ?? []) {
        const r = el.getBoundingClientRect()
        const slack = 14
        if (x >= r.left - slack && x <= r.right + slack && y >= r.top - slack && y <= r.bottom + slack) {
          const d = Math.abs(x - (r.left + r.right) / 2)
          const bit = Number(el.dataset.key)
          // 两个按钮都碰到时算近的那个
          if (!k || d < under.near) {
            k = bit
            under.near = d
          }
        }
      }
      return k
    }
    under.near = 0
    const spread = () => {
      let k = 0
      for (const v of fingers.values()) k |= v
      input.setTouch(k)
      for (const el of zone?.querySelectorAll<HTMLElement>('[data-key]') ?? []) el.classList.toggle(styles.held, !!(k & Number(el.dataset.key)))
    }
    const down = (e: PointerEvent) => {
      sounds.unlock()
      if (e.pointerType === 'touch') setTouch(true)
      const k = under(e.clientX, e.clientY)
      if (!k) return
      e.preventDefault()
      zone!.setPointerCapture(e.pointerId)
      fingers.set(e.pointerId, k)
      if (k & PUSH) navigator.vibrate?.(8)
      spread()
    }
    const move = (e: PointerEvent) => {
      if (!fingers.has(e.pointerId)) return
      const was = fingers.get(e.pointerId)!
      const k = under(e.clientX, e.clientY)
      // 方向键可以滑着换；跳和推按住就算，滑开也不松
      const next = was & (LEFT | RIGHT) ? (k & (LEFT | RIGHT)) || was : was
      if (next !== was) {
        fingers.set(e.pointerId, next)
        spread()
      }
    }
    const up = (e: PointerEvent) => {
      if (fingers.delete(e.pointerId)) spread()
    }
    zone?.addEventListener('pointerdown', down)
    zone?.addEventListener('pointermove', move)
    zone?.addEventListener('pointerup', up)
    zone?.addEventListener('pointercancel', up)

    const watch = new ResizeObserver(size)
    watch.observe(box)
    size()

    // ---- 每一帧 ----
    let raf = 0
    let last = performance.now()
    let shown = ''
    let counted = -1
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop)
      const dt = Math.min(0.1, Math.max(0, (t - last) / 1000))
      last = t
      const g0 = s.game
      input.apart = s.mode === 'pass'
      input.active = s.mode !== 'menu' && !helpOpen.current && (g0.phase === 'fight' || g0.phase === 'ready' || g0.phase === 'end')
      let [a, b] = input.read()
      if (pulse) {
        if (pulse.side === 1 && s.mode === 'pass') b = pulse.bits
        else a = pulse.bits
      }
      const tick = g0.tick
      const stop = helpOpen.current && s.mode !== 'online'
      const ev = stop ? [] : s.update(dt, a, b)
      const g = s.game
      if (g.tick !== tick) {
        input.used()
        if (pulse && (pulse.left -= Math.abs(g.tick - tick)) <= 0) pulse = null
      }
      for (const e of ev) {
        view.event(e, g)
        if (e.t === 'hit') {
          sounds.hit(e.power)
          navigator.vibrate?.(e.who === s.me ? 10 : 30)
        } else if (e.t === 'jump') sounds.jump(e.air)
        else if (e.t === 'land') sounds.land()
        else if (e.t === 'swing') sounds.swing(e.power)
        else if (e.t === 'clash') sounds.clash()
        else if (e.t === 'hang') sounds.hang()
        else if (e.t === 'crack') sounds.crack()
        else if (e.t === 'go') sounds.count(true)
        else if (e.t === 'bell') {
          sounds.bell()
          say('打铃了！台子要一块块掉了')
        } else if (e.t === 'out') sounds.out()
      }
      if (g.phase === 'ready' && s.mode !== 'menu') {
        const n = Math.floor(g.t / 33)
        if (n !== counted && g.t < 99) {
          counted = n
          sounds.count(false)
        }
      } else counted = -1
      view.draw(g, s.before, s.alpha, stop ? 0 : dt, [null, null])

      // 界面只在有变化时重画
      const key = [s.mode, g.phase, g.round, g.wins, g.offer, g.cards[0].length + g.cards[1].length, g.loser, Math.round(g.men[0].shaky), Math.round(g.men[1].shaky), Math.max(0, Math.ceil((BELL - g.clock) / 60)), g.phase === 'ready' ? Math.floor(g.t / 33) : g.phase === 'fight' && g.clock < 45, g.hold > 0, s.paused, s.stuck > 0.7].join('|')
      if (key !== shown) {
        const [was, phase] = shown.split('|')
        shown = key
        if (was === s.mode && phase !== g.phase && g.phase === 'over') {
          const won = g.loser !== s.me
          if (s.mode === 'pass' || won) sounds.win()
          else sounds.lose()
          if (s.mode !== 'pass' && s.counts) keepScore(s.mode, won)
        }
        if (was === s.mode && phase === 'pick' && g.phase === 'ready' && g.loser < 0) say(STAGES[g.stage].name)
        lobby.hush(s.mode === 'bot' || s.mode === 'pass')
        redraw()
      }
    }
    raf = requestAnimationFrame(loop)
    if (process.env.NODE_ENV !== 'production') (window as unknown as { __brawl?: Engine }).__brawl = engine.current

    return () => {
      cancelAnimationFrame(raf)
      watch.disconnect()
      input.dispose()
      zone?.removeEventListener('pointerdown', down)
      zone?.removeEventListener('pointermove', move)
      zone?.removeEventListener('pointerup', up)
      zone?.removeEventListener('pointercancel', up)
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
  const me: Side = s && s.mode !== 'pass' ? s.me : 0
  const who = (side: Side) => (s?.mode === 'pass' ? NAMES[side] : side === me ? '你' : s?.mode === 'bot' ? '电脑' : '对方')

  const mute = () => {
    sounds.on = quiet
    setQuiet(!quiet)
    try {
      localStorage.setItem(accountKey('desk-duo:quiet'), quiet ? '0' : '1')
    } catch {
      // 只管这一次也行
    }
  }

  // 擦擦总在左边，墨团总在右边，和场上出发的位置一样
  const plate = (side: Side) => {
    if (!g) return null
    const m = g.men[side]
    const k = Math.min(1, m.shaky / 130)
    return (
      <div className={`${ui.plate} ${side === 1 ? `${ui.right} ${ui.blue}` : ui.red} ${side === me && s?.mode !== 'pass' ? styles.mine : ''}`}>
        <span className={ui.head} aria-hidden="true">
          <i />
        </span>
        <div className={ui.info}>
          <div className={ui.line}>
            <b>{who(side)}</b>
            <span className={ui.stars} role="img" aria-label={`赢了 ${g.wins[side]} 局`}>
              {Array.from({ length: WINS }, (_, i) => (
                <i key={i} className={i < g.wins[side] ? ui.won : ''}>★</i>
              ))}
            </span>
          </div>
          <div className={styles.meter} role="img" aria-label={`晃的程度 ${Math.round(k * 100)}%`}>
            <i style={{ width: `${k * 100}%`, background: k > 0.6 ? '#ff5a3c' : k > 0.3 ? '#ff9d3c' : '#ffc94d' }} />
          </div>
        </div>
      </div>
    )
  }

  let big = ''
  if (playing) {
    if (s.paused || s.stuck > 0.7) big = '等搭档…'
    else if (g.hold > 0) big = '接着打…'
    else if (g.phase === 'ready') big = g.t < 33 ? '3' : g.t < 66 ? '2' : '1'
    else if (g.phase === 'fight' && g.clock < 45) big = '开打！'
    else if (g.phase === 'end') big = g.loser < 0 ? '一起掉了' : `${who((1 - g.loser) as Side)}赢了这局`
    else if (g.phase === 'pick' && s.mode !== 'pass' && g.loser !== s.me) big = `${who(g.loser as Side)}在挑文具卡`
  }
  const time = g ? Math.max(0, Math.ceil((BELL - g.clock) / 60)) : 0

  return (
    <div ref={host} className={`${ui.stage} ${styles.stage}`}>
      <canvas ref={canvas} className={ui.canvas} aria-label="教室里的课桌，两个小人在上面互相推" />

      {/* 触屏按钮一直在，不玩的时候藏起来 */}
      <div ref={pad} className={`${styles.pad} ${playing && touch && s.mode !== 'pass' && g.phase !== 'pick' && g.phase !== 'over' ? '' : styles.off}`}>
        <div className={styles.dirs}>
          <button type="button" tabIndex={-1} data-key={LEFT} aria-label="往左">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 4 6 12l10 8Z" fill="currentColor" /></svg>
          </button>
          <button type="button" tabIndex={-1} data-key={RIGHT} aria-label="往右">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 4 10 8-10 8Z" fill="currentColor" /></svg>
          </button>
        </div>
        <div className={styles.acts}>
          <button type="button" tabIndex={-1} data-key={JUMP} className={styles.jump}>跳</button>
          <button type="button" tabIndex={-1} data-key={PUSH} className={styles.push}>推</button>
        </div>
      </div>

      {playing && (
        <>
          <div className={ui.top}>
            {plate(0)}
            <div className={ui.mid}>
              <span className={`${styles.time} ${time <= 5 ? styles.late : ''}`} role="timer">{time > 0 ? time : '掉！'}</span>
            </div>
            {plate(1)}
          </div>
          {big && <div key={big} className={`${styles.bigword} ${big.length < 3 ? styles.huge : ''}`} role="status">{big}</div>}
          {g.round === 1 && <p className={styles.tip}>手机横过来，小人更大</p>}
          <div className={`${ui.tools} ${styles.tools}`}>
            <button onClick={() => setHelp(true)} aria-label="怎么玩">?</button>
            <button onClick={mute} aria-label={quiet ? '打开声音' : '关掉声音'} aria-pressed={quiet}>{quiet ? '静' : '♪'}</button>
            {s.mode !== 'online' && <button onClick={() => { s.quit(); redraw() }} aria-label="回到菜单">×</button>}
          </div>
        </>
      )}

      {note && <div className={ui.note} role="status">{note}</div>}

      {s?.mode === 'menu' && !help && (
        <div className={ui.veil}>
          <div className={ui.card}>
            <h1>课桌乱斗</h1>
            <p>在课桌上互相推，掉下去就输。先赢 {WINS} 局。</p>
            <button className={ui.big} onClick={() => { sounds.unlock(); e!.lobby.open() }}>两台设备对战</button>
            {!touch && <button className={ui.plain} onClick={() => { sounds.unlock(); s.startPass(); redraw() }}>同一台电脑，两个人</button>}
            <div className={ui.solo}>
              <button className={ui.plain} onClick={() => { sounds.unlock(); s.startBot(level); redraw() }}>和电脑练手</button>
              <div role="group" aria-label="电脑多厉害" className={ui.levels}>
                {LEVELS.map((l) => (
                  <button key={l.id} aria-pressed={level === l.id} className={level === l.id ? ui.on : ''} onClick={() => setLevel(l.id)}>{l.name}</button>
                ))}
              </div>
            </div>
            <button className={ui.link} onClick={() => setHelp(true)}>怎么玩</button>
            <Record />
          </div>
        </div>
      )}

      {playing && g.phase === 'pick' && (s.mode === 'pass' || g.loser === s.me) && !s.paused && (
        <div className={`${ui.veil} ${ui.light}`}>
          <div className={ui.pick}>
            <h2>{s.mode === 'pass' ? `${NAMES[g.loser]}掉下去了，` : '掉下去了，'}挑一张文具卡翻盘</h2>
            <p>这一盘后面每局都有效。</p>
            <div className={ui.offers}>
              {g.offer.map((id, i) => (
                <button key={id} onClick={() => e!.press(PICK * (i + 1), g.loser as Side)}>
                  <Icon id={id} />
                  <b>{card(id).name}</b>
                  <span>{card(id).text}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {playing && g.phase === 'over' && (
        <div className={`${ui.veil} ${ui.light}`}>
          <div className={ui.card}>
            <h1>{s.mode === 'pass' ? `${NAMES[1 - g.loser]}赢了` : g.loser === s.me ? '这盘输了' : '你赢了'}</h1>
            <p className={ui.score}>{g.wins[me]} : {g.wins[1 - me]}</p>
            <button className={ui.big} disabled={s.paused} onClick={() => e!.press(AGAIN, 0)}>再来一盘</button>
            {s.mode !== 'online' && <button className={ui.plain} onClick={() => { s.quit(); redraw() }}>回到菜单</button>}
          </div>
        </div>
      )}

      {help && (
        <div className={ui.veil} role="dialog" aria-modal="true" aria-label="怎么玩">
          <div className={ui.card}>
            <h2>怎么玩</h2>
            <ol className={ui.rules}>
              <li><b>推：</b>点一下快推，按住蓄力推得更狠。蓄力的时候走得慢，也容易挨推。</li>
              <li><b>晃：</b>每挨一下，名字下面的条就涨一截，越满飞得越远。</li>
              <li><b>跳：</b>空中还能再跳一次。快掉下去时贴着桌边会扒住，按跳就翻上来。</li>
              <li><b>打铃：</b>30 秒后台子一块块掉。输的人挑一张文具卡，后面一直有效。</li>
              {!touch && <li><b>键盘：</b>{s?.mode === 'pass' ? '擦擦用 A D 走、W 跳、F 推；墨团用方向键走和跳、回车推。' : '方向键或 A D 走，W、↑ 或空格跳，F、J 或回车推。手柄也行。'}</li>}
            </ol>
            <button className={ui.big} onClick={() => setHelp(false)}>知道了</button>
          </div>
        </div>
      )}

      {broken && (
        <div className={ui.veil}>
          <div className={ui.card}>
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
const tallyKey = () => accountKey('desk-brawl:tally')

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
    <p className={ui.tally}>
      {t.online && <span>对搭档 {t.online[0]} 胜 {t.online[1]} 负</span>}
      {t.bot && <span>对电脑 {t.bot[0]} 胜 {t.bot[1]} 负</span>}
    </p>
  )
}

function Icon({ id }: { id: CardId }) {
  const line = { fill: 'none', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }
  return (
    <svg viewBox="0 0 72 56" aria-hidden="true">
      {id === 'spring' && <><rect x="20" y="6" width="32" height="13" rx="6" fill="#ff7455" /><path d="M26 22h20L26 30h20L26 38h20L26 46h20" {...line} stroke="#a184db" strokeWidth="4.5" /></>}
      {id === 'heavy' && <><path d="M27 14c0-10 18-10 18 0" {...line} stroke="#4a332b" strokeWidth="4" /><rect x="15" y="13" width="42" height="37" rx="11" fill="#45a3e6" /><rect x="22" y="30" width="28" height="14" rx="5" fill="#ffc94d" /></>}
      {id === 'long' && <><rect x="4" y="20" width="64" height="16" rx="4" fill="#8fdcb8" /><path d="M11 20v6M19 20v9M27 20v6M35 20v9M43 20v6M51 20v9M59 20v6" {...line} stroke="#4a332b" strokeWidth="2" /></>}
      {id === 'quick' && <><circle cx="42" cy="28" r="19" fill="#ffc94d" /><path d="M42 17v11l8 5" {...line} stroke="#4a332b" strokeWidth="4" /><path d="M4 20h13M8 29h9M4 38h13" {...line} stroke="#ff7455" strokeWidth="4" /></>}
      {id === 'glue' && <><path d="M36 4 29 19h14Z" fill="#ff7455" /><rect x="24" y="18" width="24" height="33" rx="6" fill="#fff6e8" stroke="#ff7455" strokeWidth="3" /><text x="36" y="40" textAnchor="middle" fontSize="13" fill="#4a332b">502</text></>}
      {id === 'fist' && <><rect x="7" y="15" width="58" height="28" rx="8" fill="#a184db" /><path d="M7 27h58" stroke="#fff6e8" strokeWidth="3" /><rect x="30" y="22" width="12" height="11" rx="3" fill="#ffc94d" /></>}
      {id === 'light' && <><path d="M22 34c4-3 7-9 8-17h13c0 8 6 12 17 14 5 1 6 12 0 12H24c-6 0-6-6-2-9Z" fill="#ff7455" /><path d="M3 22h15M7 31h9M3 40h12" {...line} stroke="#45a3e6" strokeWidth="4" /></>}
    </svg>
  )
}
