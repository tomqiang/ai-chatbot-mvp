'use client'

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

interface Saved {
  game: GameState
  mode: Mode
}

function load(): Saved | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY)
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
  const res = await fetch('/api/interrogation', {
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
      localStorage.setItem(SAVE_KEY, JSON.stringify({ game, mode } satisfies Saved))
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
  const lastSuspect = [...game.log].reverse().find((e) => e.who === 'suspect')
  const left = MAX_TURNS - game.turn
  const over = game.status !== 'playing'

  function switchRole(next: Role) {
    setGame((g) => ({ ...g, speaker: next }))
    if (attached && !visibleEvidence(game, next).some((e) => e.id === attached)) setAttached(null)
  }

  function toggleEvidence(e: Evidence) {
    if (over) return
    setAttached((cur) => (cur === e.id ? null : e.id))
    setTab('public')
  }

  async function ask() {
    const text = draft.trim()
    if (!text || thinking || over) return
    const q: Question = { role, text, evidenceId: attached }
    const before = game
    setThinking(true)
    setNotice('')
    let turn: SuspectTurn
    if (mode === 'llm') {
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
    setGame(applyTurn(before, q, turn))
    setDraft('')
    setAttached(null)
    setThinking(false)
  }

  function saveMemo() {
    if (!memoDraft.trim()) return
    setGame((g) => addMemo(g, role, memoDraft))
    setMemoDraft('')
  }

  function restart() {
    setGame(newGame())
    setDraft('')
    setMemoDraft('')
    setAttached(null)
    setNotice('')
    setTab('public')
  }

  const attachedCard = findEvidence(attached)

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
            onClick={() => setMode((m) => (m === 'llm' ? 'offline' : 'llm'))}
            title="离线模式不用 API Key；真实 AI 用服务器上的 OpenAI Key"
          >
            <i className={mode === 'llm' ? styles.dotLive : styles.dot} />
            {mode === 'llm' ? '真实 AI' : '离线模式'}
          </button>
          <button type="button" className={styles.ghost} onClick={restart}>
            重新开始
          </button>
        </div>
      </div>

      <div className={styles.layout}>
        {/* 左：证物与线索 */}
        <section className={`${styles.panel} ${styles.evidence}`} aria-label="证物与线索">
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
          {EVIDENCE.filter((e) => e.owner === 'public').map((e) => (
            <Card key={e.id} e={e} tag="公共" tone="pub" on={attached === e.id} onPick={toggleEvidence} />
          ))}
          {game.unlocked.map((id) => {
            const e = mine.find((x) => x.id === id)!
            return <Card key={id} e={e} tag="新解锁" tone="new" on={attached === id} onPick={toggleEvidence} />
          })}
          {game.unlocked.length < 2 && (
            <div className={styles.locked}>还有 {2 - game.unlocked.length} 条线索没问出来</div>
          )}
        </section>

        {/* 中：审讯室 */}
        <section className={`${styles.panel} ${styles.stage}`} aria-label="审讯室">
          <div className={styles.room}>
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
            <div className={styles.says}>
              <span>老陈刚才说</span>
              <p>{thinking ? '（老陈低着头，半天没出声……）' : `“${lastSuspect?.text ?? TRUTH.public_story}”`}</p>
            </div>
          </div>
        </section>

        {/* 右：对话与操作 */}
        <section className={`${styles.panel} ${styles.talk}`} aria-label="对话">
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
              <div className={styles.log} ref={logRef}>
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
                  {attachedCard && (
                    <button type="button" className={`${styles.chip} ${styles[`chip${role}`]}`} onClick={() => setAttached(null)}>
                      附带：{attachedCard.name} ✕
                    </button>
                  )}
                  <textarea
                    id="interrogation-question"
                    value={draft}
                    maxLength={200}
                    rows={2}
                    placeholder={`以${ROLE_NAME[role]}的身份提问……`}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                        e.preventDefault()
                        ask()
                      }
                    }}
                  />
                  <div className={styles.askRow}>
                    <span>{role === 'A' ? '好警察：温和、共情' : '坏警察：施压、质问'}</span>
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
      <strong>{e.name}</strong>
      <small>{e.note}</small>
    </button>
  )
}

function Ending({ won, onRestart }: { won: boolean; onRestart: () => void }) {
  return (
    <div className={`${styles.ending} ${won ? styles.win : styles.lose}`}>
      <h3>{won ? '结案：老陈说出了真相' : '审讯失败：回合用完了'}</h3>
      <p>{won ? TRUTH.ending : `老陈没有松口。真相是：${TRUTH.hidden_truth.what_happened}`}</p>
      <button type="button" className={styles.send} onClick={onRestart}>
        再审一次
      </button>
    </div>
  )
}
