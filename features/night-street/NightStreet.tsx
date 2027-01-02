'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSpeech, type Step } from '@/features/japanese/components/useSpeech'
import { review, type Card as MemoryCard } from '@/features/japanese/lib/srs'
import { accountFetch, accountKey, quietFetch } from '@/shared/lib/accountClient'
import { keep, kept } from '@/shared/lib/localKeep'
import { Trouble } from '@/shared/ui/States'
import { pickTargets, ROUND } from './lib/walk'
import type { Game } from './lib/game'
import type { StreetWord } from './words'
import styles from './night-street.module.css'

interface Saved {
  heard: string[]
  rounds: number
}

// 点到的词：先只有声音，听完才显示字和意思
interface Shown {
  word: StreetWord
  open: boolean
  sentence: boolean
  note?: string
  silent?: boolean
}

interface Hunt {
  targets: string[]
  index: number
  hint: 0 | 1 | 2 // 1 猫带路，2 连意思也看
  done: boolean
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const wordStep = (w: StreetWord): Step => ({ text: w.say, clip: w.clip ? `/audio/japanese/vocab/${w.id}.mp3` : undefined })
const sentenceStep = (w: StreetWord): Step => ({ text: w.exSay, clip: w.clip ? `/audio/japanese/vocab/${w.id}-ex.mp3` : undefined })

function Speaker({ off = false }: { off?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5Z" fill="currentColor" />
      {off ? <path d="m16 9.5 5 5m0-5-5 5" /> : <path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.3a8 8 0 0 1 0 11.4" />}
    </svg>
  )
}

export function NightStreet({ words }: { words: StreetWord[] }) {
  const byId = useMemo(() => new Map(words.map((w) => [w.id, w])), [words])
  const speech = useSpeech()
  const canvas = useRef<HTMLCanvasElement>(null)
  const notebook = useRef<HTMLDialogElement>(null)
  const game = useRef<Game | null>(null)
  const turn = useRef(0) // 每点一次加一，旧的那次说到一半也不再改画面
  const lastRound = useRef<string[]>([])
  const [state, setState] = useState<'loading' | 'ready' | 'in' | 'failed' | 'lost'>('loading')
  const [attempt, setAttempt] = useState(0)
  const [heard, setHeard] = useState<ReadonlySet<string>>(new Set())
  const [shown, setShown] = useState<Shown | null>(null)
  const [hunt, setHunt] = useState<Hunt | null>(null)
  const [sound, setSound] = useState(true)
  const [inVocab, setInVocab] = useState<ReadonlySet<string> | null>(null) // 听词里已经有的词；null 是还不知道
  const [adding, setAdding] = useState<'' | 'busy' | 'failed'>('')
  const rounds = useRef(0)

  // ---------- 开门 ----------

  useEffect(() => {
    let gone = false
    let made: Game | null = null
    setState('loading')
    import('./lib/game')
      .then(async ({ Game }) => {
        if (gone || !canvas.current) return
        made = new Game(canvas.current, {
          tap: (word) => handlers.current.tap(word),
          close: () => handlers.current.close(),
          lost: () => setState('lost'),
        })
        game.current = made
        await made.load()
        if (gone) return
        const saved = kept<Saved>(accountKey('night-street'))
        rounds.current = saved?.rounds ?? 0
        setHeard(new Set(saved?.heard ?? []))
        const on = kept<boolean>(accountKey('night-street-sound')) ?? true
        setSound(on)
        made.sound.setOn(on)
        setState('ready')
      })
      .catch((e) => {
        console.error('night-street', e)
        if (!gone) setState('failed')
      })
    return () => {
      gone = true
      made?.dispose()
      game.current = null
    }
  }, [attempt])

  // 听词里有哪些词，只读一次；读不到就不显示那个按钮
  useEffect(() => {
    quietFetch('/api/japanese/vocab')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: { cards?: Record<string, unknown> }) => setInVocab(new Set(Object.keys(d.cards ?? {}))))
      .catch(() => {})
  }, [])

  useEffect(() => {
    if (state === 'ready' || state === 'in') game.current?.world.markHeard(heard)
  }, [heard, state])

  const speaking = speech.position !== null
  useEffect(() => {
    game.current?.sound.hush(speaking)
  }, [speaking])

  const remember = useCallback((id: string) => {
    setHeard((old) => {
      if (old.has(id)) return old
      const next = new Set(old).add(id)
      keep(accountKey('night-street'), { heard: Array.from(next), rounds: rounds.current } satisfies Saved)
      return next
    })
  }, [])

  // ---------- 点到东西 ----------

  async function hear(word: StreetWord, note?: string) {
    const me = ++turn.current
    setAdding('')
    setShown({ word, open: !!note, sentence: false, note })
    const ok = await speech.run([wordStep(word)])
    if (turn.current !== me) return false
    setShown((s) => s && { ...s, open: true, silent: !ok })
    remember(word.id)
    return true
  }

  async function ask(h: Hunt) {
    const me = ++turn.current
    setShown(null)
    await speech.run([wordStep(byId.get(h.targets[h.index])!)])
    return turn.current === me
  }

  async function tap(id: string) {
    const word = byId.get(id)
    if (!word || state !== 'in') return
    if (!hunt || hunt.done) {
      await hear(word)
      return
    }
    const g = game.current
    if (id !== hunt.targets[hunt.index]) {
      g?.sound.miss()
      if (!(await hear(word, '不是这个，再听听要找的'))) return
      const me = turn.current
      await wait(1100)
      if (turn.current === me) await ask(hunt)
      return
    }
    g?.sound.found()
    g?.endLead()
    const last = hunt.index === hunt.targets.length - 1
    if (!(await hear(word, '找到了！'))) return
    const me = turn.current
    await wait(1300)
    if (turn.current !== me && !last) return
    if (!last) {
      const next: Hunt = { ...hunt, index: hunt.index + 1, hint: 0 }
      setHunt(next)
      await ask(next)
      return
    }
    setShown(null)
    setHunt({ ...hunt, done: true })
    lastRound.current = hunt.targets
    rounds.current += 1
    keep(accountKey('night-street'), { heard: Array.from(new Set(heard).add(id)), rounds: rounds.current } satisfies Saved)
    g?.setRaining(false)
  }

  function close() {
    if (hunt && !hunt.done) return
    turn.current++
    speech.stop()
    setShown(null)
  }

  const handlers = useRef({ tap: (_: string) => {}, close: () => {} })
  handlers.current = { tap: (id) => void tap(id), close }

  function enter() {
    game.current?.sound.start()
    setState('in')
  }

  function startHunt() {
    const g = game.current
    if (!g) return
    g.sound.start()
    g.setRaining(true)
    const targets = pickTargets(g.world.street.spots.map((s) => s.word).filter((w) => byId.has(w)), heard, lastRound.current)
    const h: Hunt = { targets, index: 0, hint: 0, done: false }
    setHunt(h)
    void ask(h)
  }

  function quitHunt() {
    turn.current++
    speech.stop()
    game.current?.endLead()
    setHunt(null)
    setShown(null)
  }

  function hint() {
    if (!hunt) return
    if (hunt.hint === 0) game.current?.lead(hunt.targets[hunt.index])
    const next: Hunt = { ...hunt, hint: hunt.hint === 0 ? 1 : 2 }
    setHunt(next)
    void ask(next)
  }

  async function playSentence() {
    if (!shown) return
    const me = ++turn.current
    const ok = await speech.run([sentenceStep(shown.word)])
    if (turn.current === me) setShown((s) => s && { ...s, sentence: true, silent: !ok })
  }

  // 放进动漫日语的听词：当成今天新学、还没记住的词，今天的复习里就会出现
  async function addToVocab(word: StreetWord) {
    setAdding('busy')
    const at = Date.now()
    const card: MemoryCard = review(undefined, 1, at)
    try {
      const res = await accountFetch('/api/japanese/vocab', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id: word.id, card, rating: 1, at }),
      })
      if (!res.ok) throw new Error(String(res.status))
      setInVocab((old) => new Set(old).add(word.id))
      setAdding('')
    } catch {
      setAdding('failed')
    }
  }

  function toggleSound() {
    const on = !sound
    setSound(on)
    keep(accountKey('night-street-sound'), on)
    game.current?.sound.start()
    game.current?.sound.setOn(on)
  }

  const target = hunt && !hunt.done ? byId.get(hunt.targets[hunt.index])! : null
  const inside = state === 'in'

  return (
    <div className={styles.street}>
      <canvas ref={canvas} key={attempt} className={styles.view} aria-label="夜里的日本小街，三维画面。拖动看四周，点招牌和东西听日语。" />

      {state === 'loading' && <p className={styles.middle} role="status">街灯正在一盏盏亮起来…</p>}
      {(state === 'failed' || state === 'lost') && (
        <div className={styles.middle}>
          <Trouble onRetry={() => setAttempt((n) => n + 1)}>{state === 'lost' ? '画面断了，可能是开着的东西太多。' : '小街没打开，可能是网络断了，或者这台设备画不了 3D。'}</Trouble>
        </div>
      )}

      {state === 'ready' && (
        <div className={styles.door}>
          <h1>夜里的日本小街</h1>
          <p>拖一拖看四周，点地面走过去。看到小光点就点一下，先听日语，再看意思。</p>
          <button type="button" className={styles.primary} onClick={enter} autoFocus>走进去</button>
        </div>
      )}

      {inside && (
        <>
          <div className={styles.top}>
            <button type="button" className={styles.chip} onClick={() => notebook.current?.showModal()}>
              听过 <b>{heard.size}</b> / {words.length}
            </button>
            <button type="button" className={styles.chip} onClick={toggleSound} aria-pressed={sound} aria-label={sound ? '关掉雨声' : '打开雨声'}>
              <Speaker off={!sound} />
            </button>
          </div>

          <Stick onMove={(x, y) => game.current?.setStick(x, y)} />

          {!hunt && (
            <button type="button" className={styles.play} onClick={startHunt}>听声找</button>
          )}

          <div className={styles.cards}>
            {target && (
              <section className={styles.hunt} aria-label="听声找">
                <button type="button" className={styles.speak} data-on={speaking && !shown} onClick={() => void ask(hunt!)} aria-label="再听一遍要找的词"><Speaker /></button>
                <div className={styles.huntText}>
                  <b>{hunt!.index === 0 && hunt!.hint === 0 ? '听到什么，就去街上找到它' : `第 ${hunt!.index + 1} 个，共 ${ROUND} 个`}</b>
                  <span role="status">{hunt!.hint === 2 ? `${target.kana}，${target.zh}` : hunt!.hint === 1 ? '猫往那边去了，跟上它' : '点喇叭可以再听'}</span>
                </div>
                {hunt!.hint < 2 && <button type="button" className={styles.soft} onClick={hint}>{hunt!.hint ? '看意思' : '提示'}</button>}
                <button type="button" className={styles.soft} onClick={quitHunt}>不找了</button>
              </section>
            )}

            {hunt?.done && !shown && (
              <section className={styles.hunt} aria-label="都找到了">
                <div className={styles.huntText} role="status">
                  <b>五个都找到了，雨停了</b>
                  <span>抬头看看，月亮出来了</span>
                </div>
                <button type="button" className={styles.soft} onClick={() => setHunt(null)}>接着逛</button>
                <button type="button" className={styles.primary} onClick={startHunt}>再来一局</button>
              </section>
            )}

            {shown && (
              <section className={styles.card} aria-label="听到的词">
                <button type="button" className={styles.speak} data-on={speaking} onClick={() => void hear(shown.word, shown.note)} aria-label="再听一遍"><Speaker /></button>
                <div className={styles.words}>
                  {shown.note && <em>{shown.note}</em>}
                  {shown.open ? (
                    <p className={styles.word}>
                      <b lang="ja">{shown.word.kana}</b>
                      {shown.word.kanji && <i lang="ja">{shown.word.kanji}</i>}
                      <span>{shown.word.zh}</span>
                    </p>
                  ) : (
                    <p className={styles.listen}>先听…</p>
                  )}
                  {shown.sentence && (
                    <p className={styles.sentence}>
                      <span lang="ja">{shown.word.ex}</span> {shown.word.exZh}
                    </p>
                  )}
                  {shown.silent && <p className={styles.sentence} role="alert">声音没放出来，点喇叭再试一次。</p>}
                  {shown.open && !target && (
                    <div className={styles.row}>
                      <button type="button" className={styles.soft} onClick={() => void playSentence()}>{shown.sentence ? '再听句子' : '听句子'}</button>
                      {inVocab &&
                        (inVocab.has(shown.word.id) ? (
                          <small>听词里已经有了</small>
                        ) : (
                          <button type="button" className={styles.soft} disabled={adding === 'busy'} onClick={() => void addToVocab(shown.word)}>
                            {adding === 'failed' ? '没存上，再点一次' : '放进听词复习'}
                          </button>
                        ))}
                    </div>
                  )}
                </div>
                {!target && (
                  <button type="button" className={styles.shut} onClick={close} aria-label="关掉">
                    <svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
                  </button>
                )}
              </section>
            )}
          </div>
        </>
      )}

      <dialog ref={notebook} className={styles.book} onClose={() => speech.stop()} onClick={(e) => e.target === e.currentTarget && notebook.current?.close()}>
        <div>
          <header>
            <h2>这条街上听过的</h2>
            <button type="button" className={styles.soft} onClick={() => notebook.current?.close()}>关上</button>
          </header>
          {heard.size === 0 && <p>还没有。回街上点一个带小光点的东西。</p>}
          <ul>
            {words.filter((w) => heard.has(w.id)).map((w) => (
              <li key={w.id}>
                <button type="button" onClick={() => void speech.run([wordStep(w)])}>
                  <b lang="ja">{w.kana}</b>
                  <span>{w.zh}</span>
                </button>
              </li>
            ))}
          </ul>
          <p className={styles.credit}>读音来自 VOICEVOX:玄野武宏</p>
        </div>
      </dialog>
    </div>
  )
}

// 触屏左下角的摇杆，推着走
function Stick({ onMove }: { onMove: (x: number, y: number) => void }) {
  const knob = useRef<HTMLSpanElement>(null)
  const held = useRef<number | null>(null)

  function move(e: React.PointerEvent<HTMLDivElement>) {
    if (held.current !== e.pointerId) return
    const r = e.currentTarget.getBoundingClientRect()
    const max = r.width * 0.34
    let x = e.clientX - r.left - r.width / 2
    let y = e.clientY - r.top - r.height / 2
    const d = Math.hypot(x, y)
    if (d > max) {
      x *= max / d
      y *= max / d
    }
    if (knob.current) knob.current.style.transform = `translate(${x}px, ${y}px)`
    onMove(x / max, y / max)
  }
  function end(e: React.PointerEvent<HTMLDivElement>) {
    if (held.current !== e.pointerId) return
    held.current = null
    if (knob.current) knob.current.style.transform = ''
    onMove(0, 0)
  }
  return (
    <div
      className={styles.stick}
      aria-hidden="true"
      onPointerDown={(e) => {
        if (held.current !== null) return
        held.current = e.pointerId
        e.currentTarget.setPointerCapture(e.pointerId)
        move(e)
      }}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
    >
      <span ref={knob} />
    </div>
  )
}
