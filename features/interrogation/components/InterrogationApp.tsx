'use client'

import { ask as sure } from '@/shared/ui/ask'
import { accountKey, accountFetch } from '@/shared/lib/accountClient'
import { useEffect, useRef, useState } from 'react'
import { keep, kept } from '@/shared/lib/localKeep'
import { cue, play } from '../lib/sounds'
import { useDuo, type Duo } from '@/shared/online/useDuo'
import {
  BREAK_POINT,
  EMOTION_NAME,
  EVIDENCE,
  MAX_TURNS,
  ROLE_NAME,
  TRUTH,
  addMemo,
  applyTurn,
  enforceTruthLock,
  findEvidence,
  hintFor,
  mockTurn,
  newGame,
  repeats,
  visibleEvidence,
  type Evidence,
  type GameState,
  type Question,
  type Role,
  type SuspectTurn,
} from '../lib/engine'
import { Butler } from './Butler'
import styles from './Interrogation.module.css'

type Mode = 'offline' | 'llm'
type Tab = 'public' | 'memo'

const SAVE_KEY = 'interrogation:v1'
const DUO_KEY = 'interrogation:duo:v1' // 两台设备那一局单独存，不动一台设备的存档
const ROLES: Role[] = ['A', 'B']

// 正在等老陈回答的那一问
interface Pending {
  role: Role
  text: string
}

// Drafts are editable and only use the evidence already on the table.
const PROMPTS: Record<string, string> = {
  ev_watch_photo: '陈叔，您还记得最后一次见到这块表是什么时候吗？',
  ev_mud: '后院这串脚印通向侧门。你怎么解释？',
  ev_brief: '沈先生遇害前，您去过书房吗？',
  ev_testimony: '你说九点后一直在厨房，真的没去过书房吗？',
  clue_watch: '我理解您的难处。您打算怎么还债？',
  clue_mud: '出了后门以后，你究竟去了哪里？',
}

interface Saved {
  game: GameState
  mode: Mode
}

// 两台设备一起玩：座位 0 那台说了算（算回合、问 AI），另一台只发「我要问」「我要记」，收整局的样子。
interface Shared {
  game: GameState
  mode: Mode
  pending: Pending | null
  notice: string
}

function validGame(g: unknown): g is GameState {
  const x = g as GameState | null
  return !!x && Array.isArray(x.log) && Array.isArray(x.memo) && Array.isArray(x.unlocked) && typeof x.turn === 'number'
}

function loadDuo(code: string): Saved | null {
  try {
    const saved = JSON.parse(localStorage.getItem(accountKey(DUO_KEY)) ?? 'null')
    return saved?.code === code && validGame(saved.game) ? saved : null
  } catch {
    return null
  }
}

function load(): Saved | null {
  try {
    const raw = localStorage.getItem(accountKey(SAVE_KEY))
    if (!raw) return null
    const saved = JSON.parse(raw) as Saved
    if (!saved?.game || !Array.isArray(saved.game.log)) return null
    return saved
  } catch {
    return null
  }
}

// 真实大模型模式：问服务器，回答在服务器和这里各过一遍真相锁。
async function askModel(state: GameState, q: Question): Promise<SuspectTurn> {
  const res = await accountFetch('/api/interrogation', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      question: { role: q.role, text: q.text, evidenceId: q.evidenceId ?? null },
      state: {
        turn: state.turn,
        stress: state.stress,
        unlocked: state.unlocked,
        lastRole: state.lastRole,
        log: state.log.slice(-12).map(({ id, who, text, evidenceId, emotion }) => ({ id, who, text, evidenceId: evidenceId ?? null, emotion })),
      },
    }),
  })
  const data = await res.json().catch(() => null)
  if (!res.ok || !data?.turn) throw new Error(data?.error || '大模型暂时没有回应。')
  return enforceTruthLock(data.turn, state, q)
}

export function InterrogationApp() {
  const [game, setGame] = useState<GameState>(newGame)
  const [mode, setMode] = useState<Mode>('offline')
  const [tab, setTab] = useState<Tab>('public')
  const [draft, setDraft] = useState('')
  const [memoDraft, setMemoDraft] = useState('')
  const [attached, setAttached] = useState<string | null>(null)
  const [pending, setPending] = useState<Pending | null>(null)
  const [online, setOnline] = useState<{ role: Role; host: boolean; code: string } | null>(null)
  const [sent, setSent] = useState<string | null>(null) // 发给主机、还没轮到的那一问
  const [typing, setTyping] = useState(0) // 搭档上次打字的时间
  const [notice, setNotice] = useState('')
  const [loaded, setLoaded] = useState(false)
  const [showEvidence, setShowEvidence] = useState(false)
  const [sound, setSound] = useState(true)
  useEffect(() => setSound(kept(accountKey('interrogation-sound')) !== false), [])
  const heard = useRef<GameState>()
  useEffect(() => {
    const name = loaded && heard.current && cue(heard.current, game)
    heard.current = loaded ? game : undefined
    if (name && sound) play(name)
  }, [game, loaded, sound])
  const questionRef = useRef<HTMLTextAreaElement>(null)
  const logRef = useRef<HTMLDivElement>(null)
  const memoRef = useRef<HTMLDivElement>(null)
  const solo = useRef<Saved | null>(null) // 一台设备的那一局，退出联机后接着玩
  const round = useRef(0)
  const live = useRef(false) // 联机局开着
  const ready = useRef(false) // 主机：手上这局是真的，可以发给搭档
  const thinking = !!pending || sent !== null

  const { duo, state: linkState } = useDuo({
    game: 'interrogation',
    title: '双人审讯室',
    roles: [ROLE_NAME.A, ROLE_NAME.B],
    hint: '两个人都能提问，各自的私密证物只在自己屏幕上。',
    accent: '#f2b45a',
    onStart(role, fresh, { link }) {
      const host = link.seat === 0
      live.current = true
      round.current++
      if (!online) solo.current = { game, mode }
      const kept = fresh ? null : loadDuo(link.code)
      ready.current = host && (fresh || !!kept)
      setOnline({ role: ROLES[role], host, code: link.code })
      adopt({ game: kept?.game ?? newGame(), mode: kept?.mode ?? mode, pending: null, notice: '' })
      setDraft('')
      setMemoDraft('')
      setAttached(null)
      setSent(null)
    },
    onMessage: hear,
    onLeave() {
      live.current = false
      ready.current = false
      round.current++
      setOnline(null)
      setSent(null)
      setPending(null)
      setNotice('')
      setGame(solo.current?.game ?? newGame())
      setMode(solo.current?.mode ?? 'offline')
      setAttached(null)
    },
  })
  const mateHere = linkState === 'on'

  useEffect(() => {
    const saved = load()
    if (saved) {
      setGame(saved.game)
      setMode(saved.mode === 'llm' ? 'llm' : 'offline')
    }
    setLoaded(true)
  }, [])

  useEffect(() => {
    if (!loaded) return
    try {
      if (online) localStorage.setItem(accountKey(DUO_KEY), JSON.stringify({ code: online.code, game, mode }))
      else localStorage.setItem(accountKey(SAVE_KEY), JSON.stringify({ game, mode } satisfies Saved))
    } catch {
      // 存不了就只在这一页里玩
    }
  }, [game, mode, loaded, online])

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: 'smooth' })
  }, [game.log.length, thinking, tab])
  useEffect(() => {
    memoRef.current?.scrollTo({ top: memoRef.current.scrollHeight, behavior: 'smooth' })
  }, [game.memo.length, tab])

  // 主机：局面一变就把整局发过去。
  useEffect(() => {
    if (online?.host && ready.current) duo?.link.send({ k: 'state', game, mode, pending, notice })
  }, [online, duo, game, mode, pending, notice])

  // 告诉搭档「我在打字」。
  useEffect(() => {
    if (online && draft.trim()) duo?.link.sendFast({ k: 'typing' })
  }, [online, duo, draft])
  useEffect(() => {
    if (!typing) return
    const t = setTimeout(() => setTyping(0), 2500)
    return () => clearTimeout(t)
  }, [typing])

  function adopt(s: Shared) {
    setGame(s.game)
    setMode(s.mode)
    setPending(s.pending)
    setNotice(s.notice)
  }

  function hear(m: { k: string } & Record<string, unknown>, { link }: Duo) {
    if (!live.current) return
    const host = link.seat === 0
    if (m.k === '@mate') {
      if (m.fresh) setSent(null)
      // 主机把整局发给刚来的搭档；主机自己换了浏览器、手上没有这局，就等搭档发回来。
      if (host ? ready.current : !!online) link.send({ k: 'state', game, mode, pending: host ? pending : null, notice })
    } else if (m.k === 'state') {
      if (!validGame(m.game) || (host && ready.current)) return
      const s: Shared = {
        game: m.game,
        mode: m.mode === 'llm' ? 'llm' : 'offline',
        pending: host ? null : ((m.pending as Pending | null) ?? null),
        notice: typeof m.notice === 'string' ? m.notice : '',
      }
      ready.current = host
      adopt(s)
      if (!host && sent !== null) {
        const mine = s.pending?.role === online?.role && s.pending?.text === sent
        if (mine || s.game.log.some((e) => e.who === online?.role && e.text === sent && e.id >= game.nextId)) {
          setDraft((cur) => (cur.trim() === sent ? '' : cur))
          setAttached(null)
          setSent(null)
        }
      }
    } else if (m.k === 'typing') setTyping(Date.now())
    else if (m.k === 'no') {
      setSent(null)
      setNotice('搭档先问了一步，你的问题还在，等老陈答完再问。')
    } else if (host && online) {
      const mate: Role = online.role === 'A' ? 'B' : 'A'
      if (m.k === 'ask' && typeof m.text === 'string') {
        const evidenceId = typeof m.evidenceId === 'string' && visibleEvidence(game, mate).some((e) => e.id === m.evidenceId) ? m.evidenceId : null
        const text = m.text.trim().slice(0, 200)
        if (!text || pending || game.status !== 'playing') link.send({ k: 'no' })
        else void answer({ role: mate, text, evidenceId })
      } else if (m.k === 'memo' && typeof m.text === 'string') setGame((g) => addMemo(g, mate, m.text as string))
      else if (m.k === 'mode' && !pending) setMode(m.mode === 'llm' ? 'llm' : 'offline')
      else if (m.k === 'restart' && !pending) fresh()
    }
  }

  const role = online?.role ?? game.speaker
  const mine = visibleEvidence(game, role)
  const partner: Role = role === 'A' ? 'B' : 'A'
  const left = MAX_TURNS - game.turn
  const over = game.status !== 'playing'
  const clues = game.unlocked.length
  const contradiction = game.unlocked.includes('clue_mud')
  const repeated = !!draft.trim() && repeats(game, { role, text: draft, evidenceId: attached }) > 0
  const guidance = hintFor(game)

  function switchRole(next: Role) {
    setGame((g) => ({ ...g, speaker: next }))
    if (attached && !visibleEvidence(game, next).some((e) => e.id === attached)) setAttached(null)
  }

  function toggleEvidence(e: Evidence) {
    if (over || thinking) return
    setAttached((cur) => (cur === e.id ? null : e.id))
    setShowEvidence(false)
    setTab('public')
    requestAnimationFrame(() => questionRef.current?.focus())
  }

  async function ask() {
    const text = draft.trim()
    if (!text || thinking || over || (online && !mateHere)) return
    if (online && !online.host) {
      setSent(text)
      setNotice('')
      duo?.link.send({ k: 'ask', text, evidenceId: attached })
      return
    }
    await answer({ role, text, evidenceId: attached })
    setDraft((cur) => (cur.trim() === text ? '' : cur))
    setAttached(null)
  }

  // 让老陈回答一问。联机时只有主机会走到这里，所以真实 AI 一个回合只调一次。
  async function answer(q: Question) {
    const before = game
    const seq = ++round.current
    setPending({ role: q.role, text: q.text })
    setNotice('')
    let turn: SuspectTurn
    if (mode === 'llm' && !(repeats(before, q) > 0)) {
      try {
        turn = await askModel(before, q)
      } catch (err) {
        turn = mockTurn(before, q)
        setNotice(`${err instanceof Error ? err.message : '大模型暂时没有回应。'} 这一回合用了离线回答。`)
      }
    } else {
      await new Promise((r) => setTimeout(r, 550))
      turn = mockTurn(before, q)
    }
    if (round.current !== seq) return // 等的时候换了一局（退出房间、重新开始）
    // The partner can write notes while waiting. Keep those notes and their IDs.
    setGame((current) => applyTurn(current, q, turn))
    setPending(null)
  }

  function saveMemo() {
    if (!memoDraft.trim()) return
    if (online && !mateHere) return
    if (online && !online.host) duo?.link.send({ k: 'memo', text: memoDraft.trim() })
    else setGame((g) => addMemo(g, role, memoDraft))
    setMemoDraft('')
  }

  async function restart() {
    if (thinking || (online && !mateHere)) return
    if (!over && (game.turn || game.memo.length || draft || memoDraft) &&
      !(await sure('重新开始会清空本局对话、线索和备忘。确定重新开始吗？', { yes: '重新开始' }))) return
    setShowEvidence(false)
    setDraft('')
    setMemoDraft('')
    setAttached(null)
    setTab('public')
    if (online && !online.host) duo?.link.send({ k: 'restart' })
    else fresh()
  }

  function fresh() {
    round.current++
    setPending(null)
    setNotice('')
    setGame(newGame())
  }

  function toggleMode() {
    const next = mode === 'llm' ? 'offline' : 'llm'
    if (online && !online.host) duo?.link.send({ k: 'mode', mode: next })
    else setMode(next)
  }

  const attachedCard = findEvidence(attached)
  const prompt = attached === 'ev_testimony' && contradiction
    ? '你刚承认出过后门，为什么又说一直在厨房？'
    : attachedCard && PROMPTS[attachedCard.id]

  return (
    <div className={styles.game}>
      <div className={styles.top}>
        <div className={styles.brand}>
          <strong>双人审讯室</strong>
          <span>失落的怀表</span>
        </div>
        <div className={styles.roles} role="group" aria-label={online ? '你的角色' : '现在谁发言'}>
          {(online ? [online.role] : ROLES).map((r) => (
            <button
              key={r}
              type="button"
              className={`${styles.roleBtn} ${r === role ? styles[`on${r}`] : ''}`}
              aria-pressed={r === role}
              disabled={thinking || !!online}
              onClick={() => switchRole(r)}
            >
              {online ? `你是${ROLE_NAME[r]}` : ROLE_NAME[r]}
            </button>
          ))}
        </div>
        <div className={styles.tools}>
          {!online && (
            <button type="button" className={styles.ghost} disabled={thinking} onClick={() => duo?.lobby.open()}>
              两台设备
            </button>
          )}
          <button
            type="button"
            className={styles.mode}
            aria-pressed={mode === 'llm'}
            disabled={thinking}
            onClick={toggleMode}
            title="离线模式不用 API Key；真实 AI 用服务器上的 OpenAI Key"
          >
            <i className={mode === 'llm' ? styles.dotLive : styles.dot} />
            {mode === 'llm' ? '真实 AI' : '离线模式'}
          </button>
          <button
            type="button"
            className={styles.ghost}
            aria-pressed={sound}
            onClick={() => {
              setSound(!sound)
              keep(accountKey('interrogation-sound'), !sound)
            }}
          >
            {sound ? '声音开' : '声音关'}
          </button>
          <button type="button" className={styles.ghost} disabled={thinking} onClick={restart}>
            重新开始
          </button>
        </div>
      </div>

      <div className={styles.layout}>
        {/* 左：证物与线索 */}
        <section id="case-evidence" className={`${styles.panel} ${styles.evidence}`} data-open={showEvidence} aria-label="证物与线索">
          <button type="button" className={styles.mobileEvidence} onClick={() => setShowEvidence(false)}>返回审讯</button>
          <h2>证物与线索</h2>
          <p className={styles.hint}>点一张证物，提问时就会一起出示。</p>
          <h3>{ROLE_NAME[role]} 的私密证物</h3>
          {mine
            .filter((e) => e.owner === role)
            .map((e) => (
              <Card key={e.id} e={e} tag={`仅 ${role} 可见`} tone={role} on={attached === e.id} onPick={toggleEvidence} />
            ))}
          <h3>{ROLE_NAME[partner]} 的私密证物</h3>
          <div className={styles.hidden}>{online ? '只有搭档看得到，去备忘里问问 TA' : `切到${ROLE_NAME[partner]}才能看到，可以在备忘里跟搭档商量`}</div>
          <h3>公共线索</h3>
          {game.unlocked.map((id) => {
            const e = mine.find((x) => x.id === id)!
            return <Card key={id} e={e} tag="新解锁" tone="new" on={attached === id} onPick={toggleEvidence} />
          })}
          {EVIDENCE.filter((e) => e.owner === 'public').map((e) => (
            <Card key={e.id} e={e} tag={contradiction && e.id === 'ev_testimony' ? '与新口供矛盾' : '公共'} tone="pub" on={attached === e.id} onPick={toggleEvidence} />
          ))}
        </section>

        {/* 中：审讯室 */}
        <section className={`${styles.panel} ${styles.stage}`} aria-label="审讯室">
          <div className={styles.room}>
            <div className={styles.recording} aria-hidden="true">REC　{String(game.turn).padStart(2, '0')}</div>
            <div className={styles.lamp} aria-hidden="true">
              <i />
            </div>
            <Butler emotion={game.emotion} className={`${styles.butler} ${thinking ? styles.thinking : ''}`} />
            <span className={`${styles.mood} ${styles[game.emotion]}`}>情绪：{EMOTION_NAME[game.emotion]}</span>
          </div>
          <div className={styles.meters}>
            <div className={styles.row}>
              <span>心理压力</span>
              <b>{game.stress} / 100</b>
            </div>
            <div
              className={styles.bar}
              role="meter"
              aria-label="心理压力"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={game.stress}
            >
              <i style={{ width: `${game.stress}%` }} />
              <em style={{ left: `${BREAK_POINT}%` }} />
            </div>
            <div className={styles.breakLabel} style={{ left: `${BREAK_POINT}%` }}>
              破防线 {BREAK_POINT}
            </div>
            <div className={styles.row}>
              <span>剩余回合</span>
              <b className={styles.amber}>{left} 回合</b>
            </div>
            <div className={styles.turns} aria-hidden="true">
              {Array.from({ length: MAX_TURNS }, (_, i) => (
                <i key={i} className={i < game.turn ? styles.used : ''} />
              ))}
            </div>
            <div className={styles.says} aria-live="polite">
              <span>招供条件</span>
              <b data-done={clues === 2}>{clues === 2 && '✓ '}线索 {clues}/2</b>
              <b data-done={game.stress >= BREAK_POINT}>{game.stress >= BREAK_POINT && '✓ '}压力 ≥ {BREAK_POINT}</b>
              <p>{guidance}</p>
            </div>
          </div>
        </section>

        {/* 右：对话与操作 */}
        <section className={`${styles.panel} ${styles.talk}`} data-hidden={showEvidence} aria-label="对话">
          <div className={styles.tabs} role="tablist">
            <button type="button" role="tab" aria-selected={tab === 'public'} onClick={() => setTab('public')}>
              公共审讯（老陈听得到）
            </button>
            <button type="button" role="tab" aria-selected={tab === 'memo'} onClick={() => setTab('memo')}>
              私密备忘（AI 看不见）
              {game.memo.length > 0 && <small>{game.memo.length}</small>}
            </button>
          </div>

          {tab === 'public' ? (
            <>
              <div className={styles.log} ref={logRef} role="log">
                <div className={styles.brief}><strong>案情简报</strong>{TRUTH.case}</div>
                {game.log.map((e) => {
                  const ev = findEvidence(e.evidenceId)
                  const clue = e.unlocked ? findEvidence(e.unlocked) : null
                  return (
                    <div key={e.id} className={`${styles.bubble} ${e.who === 'suspect' ? styles.them : styles[`me${e.who}`]}`}>
                      <span className={styles.who}>{e.who === 'suspect' ? '管家老陈' : ROLE_NAME[e.who]}</span>
                      {ev && <span className={styles.shown}>出示：{ev.name}</span>}
                      <p>{e.text}</p>
                      {clue && <span className={styles.unlock}>新线索 ▸ {clue.name}</span>}
                      {e.who === 'suspect' && typeof e.delta === 'number' && e.delta !== 0 && (
                        <span className={styles.delta}>压力 {e.delta > 0 ? `+${e.delta}` : e.delta}</span>
                      )}
                    </div>
                  )
                })}
                {online && pending && <div className={`${styles.bubble} ${styles[`me${pending.role}`]}`}>
                  <span className={styles.who}>{ROLE_NAME[pending.role]}</span>
                  <p>{pending.text}</p>
                </div>}
                {thinking && <div className={`${styles.bubble} ${styles.them} ${styles.typing}`}>老陈在想……</div>}
              </div>

              {notice && <p className={styles.notice}>{notice}</p>}

              {over ? (
                <Ending won={game.status === 'confession'} onRestart={restart} />
              ) : (
                <form
                  className={styles.ask}
                  onSubmit={(e) => {
                    e.preventDefault()
                    ask()
                  }}
                >
                  <div className={styles.attach}>
                    <button type="button" className={styles.mobileEvidence} disabled={thinking}
                      aria-controls="case-evidence" onClick={() => setShowEvidence(true)}>证物夹</button>
                    {attachedCard && <>
                      <button type="button" disabled={thinking} className={`${styles.chip} ${styles[`chip${role}`]}`} onClick={() => setAttached(null)}>
                        {attachedCard.name} ✕
                      </button>
                      {!draft && !thinking && <button type="button" className={styles.prompt} onClick={() => {
                        setDraft(prompt ?? '')
                        questionRef.current?.focus()
                      }}>试写一问</button>}
                    </>}
                  </div>
                  <textarea
                    ref={questionRef}
                    readOnly={thinking}
                    id="interrogation-question"
                    value={draft}
                    maxLength={200}
                    rows={2}
                    placeholder={prompt || `以${ROLE_NAME[role]}的身份提问……`}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                        e.preventDefault()
                        ask()
                      }
                    }}
                  />
                  <div className={styles.askRow}>
                    {repeated ? <span className={styles.amber}>已经问过，换个问法或证物</span> :
                      <span>{online && typing && !thinking ? '搭档正在打字……' : role === 'A' ? '好警察：温和、共情' : '坏警察：施压、质问'}</span>}
                    <button type="submit" className={styles.send} disabled={!draft.trim() || thinking}>
                      {thinking ? '等老陈回答' : '提问'}
                    </button>
                  </div>
                </form>
              )}
            </>
          ) : (
            <>
              <div className={styles.memoList} ref={memoRef}>
                <p className={styles.hint}>这里只有你们两个人能看到，不会发给老陈，也不会发给 AI。</p>
                {game.memo.length === 0 && <p className={styles.empty}>还没有备忘。商量一下下一步谁出示什么证物吧。</p>}
                {game.memo.map((m) => (
                  <div key={m.id} className={`${styles.memo} ${styles[`memo${m.who}`]}`}>
                    <b>{m.who}</b>
                    <p>{m.text}</p>
                  </div>
                ))}
              </div>
              <form
                className={styles.ask}
                onSubmit={(e) => {
                  e.preventDefault()
                  saveMemo()
                }}
              >
                <textarea
                  id="interrogation-memo"
                  value={memoDraft}
                  maxLength={200}
                  rows={2}
                  placeholder={`以${ROLE_NAME[role]}的身份写给搭档……`}
                  onChange={(e) => setMemoDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault()
                      saveMemo()
                    }
                  }}
                />
                <div className={styles.askRow}>
                  <span>AI 看不见这里</span>
                  <button type="submit" className={styles.send} disabled={!memoDraft.trim()}>
                    写进备忘
                  </button>
                </div>
              </form>
            </>
          )}
        </section>
      </div>
    </div>
  )
}

function Card({
  e,
  tag,
  tone,
  on,
  onPick,
}: {
  e: Evidence
  tag: string
  tone: 'A' | 'B' | 'pub' | 'new'
  on: boolean
  onPick: (e: Evidence) => void
}) {
  return (
    <button type="button" className={`${styles.card} ${styles[`tone${tone}`]} ${on ? styles.picked : ''}`} aria-pressed={on} onClick={() => onPick(e)}>
      <span className={styles.tag}>
        {tag}
        {on && <em>已附带</em>}
      </span>
      <svg aria-hidden="true" className={styles.exhibit} viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {e.id === 'ev_watch_photo' ? <>
          <circle cx="24" cy="28" r="16" /><circle cx="24" cy="28" r="13" strokeWidth="1" />
          <circle cx="24" cy="6" r="4" /><path d="M20 11h8M24 19v9l6 3M24 38v1M13 28h1M34 28h1"/>
        </> : e.id === 'ev_mud' ? <>
          <path d="M8 27C0 6 18 4 18 20L17 25ZM10 31L18 29L19 36Q12 40 10 31ZM30 21C27 4 48 0 40 23ZM30 25L39 27Q38 38 29 33Z"/>
        </> : e.id === 'ev_testimony' ? (
          <path d="M7 9H41V33H25L14 41V33H7ZM15 18H32M15 24H26"/>
        ) : (
          <path d="M10 5H29L38 14V43H10ZM29 5V14H38M17 21H31M17 27H31M17 33H25"/>
        )}
      </svg>
      <strong>{e.name}</strong>
      <small>{e.note}</small>
    </button>
  )
}

function Ending({ won, onRestart }: { won: boolean; onRestart: () => void }) {
  return (
    <div className={`${styles.ending} ${won ? styles.win : styles.lose}`}>
      <h3>{won ? '结案：老陈说出了真相' : '审讯失败：回合用完了'}</h3>
      {won ? <p>{TRUTH.ending}</p> : (
        <details>
          <summary>查看真相（含剧透）</summary>
          <p>{TRUTH.hidden_truth.what_happened}</p>
        </details>
      )}
      <button type="button" className={styles.send} onClick={onRestart}>
        再审一次
      </button>
    </div>
  )
}
