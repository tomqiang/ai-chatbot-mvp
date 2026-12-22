'use client'

import { accountKey, accountFetch } from '@/shared/lib/accountClient'
import { useEffect, useRef, useState } from 'react'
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
  const [thinking, setThinking] = useState(false)
  const [notice, setNotice] = useState('')
  const [loaded, setLoaded] = useState(false)
  const [showEvidence, setShowEvidence] = useState(false)
  const questionRef = useRef<HTMLTextAreaElement>(null)
  const logRef = useRef<HTMLDivElement>(null)
  const memoRef = useRef<HTMLDivElement>(null)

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
      localStorage.setItem(accountKey(SAVE_KEY), JSON.stringify({ game, mode } satisfies Saved))
    } catch {
      // 存不了就只在这一页里玩
    }
  }, [game, mode, loaded])

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: 'smooth' })
  }, [game.log.length, thinking, tab])
  useEffect(() => {
    memoRef.current?.scrollTo({ top: memoRef.current.scrollHeight, behavior: 'smooth' })
  }, [game.memo.length, tab])

  const role = game.speaker
  const mine = visibleEvidence(game, role)
  const partner: Role = role === 'A' ? 'B' : 'A'
  const left = MAX_TURNS - game.turn
  const over = game.status !== 'playing'
  const clues = game.unlocked.length
  const contradiction = game.unlocked.includes('clue_mud')
  const repeated = !!draft.trim() && repeats(game, { role, text: draft, evidenceId: attached }) > 0
  const guidance = over
    ? game.status === 'confession' ? '证词已记录，案件取得突破。' : '回合已用完，可以重新审讯。'
    : clues === 2
      ? '两条线索都到手了。对照他的证词，追问时间和地点。'
      : clues === 1
        ? '还有一处疑点。和搭档核对手上的证物。'
        : '两人轮流提问，找出证词里的破绽。出示证物能帮你打开话题。'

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
    if (!text || thinking || over) return
    const q: Question = { role, text, evidenceId: attached }
    const before = game
    setThinking(true)
    setNotice('')
    let turn: SuspectTurn
    if (mode === 'llm' && !repeated) {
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
    // The partner can write notes while waiting. Keep those notes and their IDs.
    setGame((current) => applyTurn(current, q, turn))
    setDraft((cur) => (cur.trim() === text ? '' : cur))
    setAttached(null)
    setThinking(false)
  }

  function saveMemo() {
    if (!memoDraft.trim()) return
    setGame((g) => addMemo(g, role, memoDraft))
    setMemoDraft('')
  }

  function restart() {
    if (thinking) return
    if (!over && (game.turn || game.memo.length || draft || memoDraft) &&
      !window.confirm('重新开始会清空本局对话、线索和备忘。确定重新开始吗？')) return
    setGame(newGame())
    setShowEvidence(false)
    setDraft('')
    setMemoDraft('')
    setAttached(null)
    setNotice('')
    setTab('public')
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
        <div className={styles.roles} role="group" aria-label="现在谁发言">
          {(['A', 'B'] as Role[]).map((r) => (
            <button
              key={r}
              type="button"
              className={`${styles.roleBtn} ${r === role ? styles[`on${r}`] : ''}`}
              aria-pressed={r === role}
              disabled={thinking}
              onClick={() => switchRole(r)}
            >
              {ROLE_NAME[r]}
            </button>
          ))}
        </div>
        <div className={styles.tools}>
          <button
            type="button"
            className={styles.mode}
            aria-pressed={mode === 'llm'}
            disabled={thinking}
            onClick={() => setMode((m) => (m === 'llm' ? 'offline' : 'llm'))}
            title="离线模式不用 API Key；真实 AI 用服务器上的 OpenAI Key"
          >
            <i className={mode === 'llm' ? styles.dotLive : styles.dot} />
            {mode === 'llm' ? '真实 AI' : '离线模式'}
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
          <div className={styles.hidden}>切到{ROLE_NAME[partner]}才能看到，可以在备忘里跟搭档商量</div>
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
                      <span>{role === 'A' ? '好警察：温和、共情' : '坏警察：施压、质问'}</span>}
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
