'use client'

import { useEffect, useState } from 'react'
import {
  advance,
  available,
  buildSession,
  cards,
  course,
  dueKeys,
  dueTime,
  extraReview,
  level,
  memoryLabels,
  optionsFor,
  spell,
  type Deck,
  type Exercise,
  type Kind,
  type Session,
  type Study,
} from '../lib/journey'
import { accountKey } from '@/shared/lib/accountClient'
import { keep } from '@/shared/lib/localKeep'
import { isDue, type Card } from '../lib/srs'
import { words } from '../lib/words'
import { ROWS, kanaText, type Kana, type Script } from '../lib/kana'
import { useListening, type Speech } from './useSpeech'
import { ListenFirst, type ListeningProps } from './ListenFirst'
import { ListenButtons } from './StudioBar'
import ui from './japanese.module.css'
import s from './journey.module.css'

const titles: Record<Kind, string> = { review: '到期复习', learn: '认识新假名', read: '看字回忆', listen: '听音选字', retry: '错题再练' }
const scriptName = (key: string) => (key.startsWith('h:') ? '平假名' : '片假名')
const glyph = (key: string) => cards.get(key)!.glyph
const hints: Record<string, string> = {
  a: '把「あ」和「爱」的开头连起来。',
  i: '两笔并排，像两个小写 i。',
  u: '注意上面的一小点，发音时嘴唇放松。',
  e: '看下面的折线，试着读出「いえ」的第二拍。',
  o: '右上有一点。和「あ」放在一起看。',
  ka: '想想卡卡西的第一拍。',
  ki: '上面两横，想象钥匙 key 的齿。',
  ku: '像张开的嘴，只有一个折角。',
  ke: '注意左边的竖和右边向下的弯钩。',
  ko: '上下两笔，试着把它和「く」分开记。',
  shi: '一笔向下再弯起，和「つ」的方向不同。',
  tsu: '横着弯过去，和竖着的「し」对比。',
  wo: '写作 wo，通常和「お」读音相同。',
  n: '单独占一拍的鼻音。',
  di: '通常和「じ」读音相同。',
  du: '通常和「ず」读音相同。',
}

const sounds: Record<string, string> = {
  shi: 'し 常写成 shi。舌面靠近硬腭，试着从中文「西」的声母出发，别卷舌。',
  chi: 'ち 读 chi，接近汉语拼音 qi 的起音，送气轻一点。',
  tsu: 'つ 读 tsu。把 t 和 s 连起来，接上短短的う，合成一拍。',
  fu: 'ふ 写成 fu。双唇靠近轻轻吹气，上牙不要咬下唇。',
  ha: '单个「は」读 ha。在句中作提示主题的助词时读 wa。',
  he: '单个「へ」读 he。表示方向的助词「へ」读 e。',
}
function Pattern({ k, script, audio, disabled = false }: { k: Kana; script: Script; audio: Speech; disabled?: boolean }) {
  const row = ROWS.find((r) => r.cells.includes(k))!
  const column = row.cells.indexOf(k)
  const vowel = 'aiueo'[column]
  const note = sounds[k.id] ?? (row.id === 'r' ? 'ら行的 r 用舌尖轻碰上齿龈一次。' : null)
  return (
    <>
      <div className={s.pattern}>
        {row.cells.map((x, i) =>
          x ? (
            <button
              type="button"
              key={x.id}
              disabled={disabled}
              aria-pressed={audio.position ? audio.position.text === x.hira : k === x}
              onClick={() => audio.speak(x.hira)}
            >
              <span lang="ja">{kanaText(x, script)}</span>
              <small>{x.id === 'wo' ? 'o' : x.id === 'di' ? 'ji' : x.id === 'du' ? 'zu' : x.romaji}</small>
            </button>
          ) : (
            <span key={i} />
          ),
        )}
      </div>
      {k.id !== 'n' && (
        <p>
          {row.id === 'a'
            ? '五个元音 · 每个读一拍'
            : row.group === 'combo'
              ? '小写的 ゃ、ゅ、ょ 跟前一个字合读一拍'
              : k.id === 'wo' || k.id === 'di' || k.id === 'du'
                ? hints[k.id]
                : row.name + ' · ' + vowel + ' 列　' + k.romaji.slice(0, -1) + ' + ' + vowel + ' → ' + k.romaji}
        </p>
      )}
      {note && <p>{note}</p>}
    </>
  )
}
function Guide({ audio }: { audio: Speech }) {
  return (
    <details className={s.guide}>
      <summary>五十音怎么读？从 5 个元音开始</summary>
      <p>日语假名可以直接记录声音。点下面两行，竖着比较同一列。</p>
      <Pattern k={cards.get('h:a')!.k} audio={audio} script="hira" />
      <Pattern k={cards.get('h:ka')!.k} audio={audio} script="hira" />
      <p>
        <b>か・お → 顔（脸）</b>，两拍。か 和 カ 都读 ka。罗马字用两个字母来标音，日语用一个假名就能写出这一拍。
      </p>
      <p>特别留意 し shi、ち chi、つ tsu、ふ fu。ん 单独占一拍。きゃ 两个符号合成一拍，区别于两拍的 き・や。</p>
      <p>音节中遇到小 っ，先留一拍再发下一个辅音。片假名里的 ー 把前面的元音延长一拍。</p>
      <button className={ui.tool} onClick={() => audio.run([{ text: 'か' }, { text: 'お' }, { text: 'かお' }])}>
        ▶ 听拆分和整词
      </button>
    </details>
  )
}

function Landscape() {
  return (
    <svg viewBox="0 0 260 150" className={s.landscape} aria-hidden="true">
      <circle cx="176" cy="66" r="53" fill="#ff9085" />
      <path fill="#d76c87" d="M36 120L106 84L123 88L149 70L184 93L204 85L260 101V150H0Z" />
      <path fill="#775480" d="M22 140L79 107L102 109L165 53L221 106L244 101L260 108V150H0Z" />
      <path fill="#ffe2dc" d="M127 87L165 53L198 84L176 73L179 81L164 69L151 84L154 75Z" />
      <path fill="#463555" d="M0 142L70 115L108 121L156 97L189 114L260 77V150H0Z" />
      <path fill="#292139" d="M0 150L57 132L113 141L195 117L236 121L260 113V150Z" />
      <path fill="none" stroke="#ffe2dc" strokeWidth="2" strokeLinecap="round" d="M85 52q6-2 10 3q2-6 9-7m-37 17q4-1 7 2q1-4 5-5" />
    </svg>
  )
}

function Vocabulary({ deck, previous, audio }: { deck: Deck; previous: string[]; audio: Speech }) {
  const [shown, setShown] = useState<string[]>([])
  const unlocked = available(deck)
  const fresh = unlocked.filter((w) => !previous.includes(w[0]))
  const [all, setAll] = useState(false)
  const list = all || !fresh.length ? unlocked : fresh
  const next = words.find((w) => !unlocked.includes(w))
  const missing = next ? Array.from(new Set(spell(next[1]).filter((key) => !deck[key]?.seen && !deck[key]?.score))) : []
  return (
    <section className={s.collection}>
      <div className={s.line}>
        <strong>动漫词库</strong>
        <span>
          {unlocked.length} / {words.length} 词
        </span>
      </div>
      {!!unlocked.length && <p>先读出来，再点词听整词发音、看意思。</p>}
      {fresh.length > 0 && fresh.length < unlocked.length && (
        <button className={s.link} onClick={() => setAll(!all)}>
          {all ? '只看新词' : '查看全部已解锁词汇'}
        </button>
      )}
      <div className={s.wordGrid}>
        {list.map(([id, text, gloss, source]) => (
          <button
            key={id}
            onClick={() => {
              if (!shown.includes(id)) setShown([...shown, id])
              void audio.speak(text)
            }}
            aria-pressed={audio.position?.text === text}
          >
            <b lang="ja">{text}</b>
            <span>{shown.includes(id) ? gloss + ' · ' + source : '▶  听发音'}</span>
          </button>
        ))}
      </div>
      {next && (
        <p className={s.teaser}>
          再答对 <b lang="ja">{missing.map(glyph).join(' · ')}</b>，就能解锁「{next[2]}」。
        </p>
      )}
    </section>
  )
}

function MemoryMap({ deck, audio }: { deck: Deck; audio: Speech }) {
  const [key, select] = useState('')
  const [script, setScript] = useState<'hira' | 'kata'>('hira')
  const current = course.filter((c) => c.script === script)
  const memory = deck[key]
  return (
    <details className={s.memory}>
      <summary>
        记忆进度 · {course.filter((c) => level(deck[c.key]) >= 3).length} / {course.length} 已掌握
      </summary>
      <div className={s.switches}>
        {(['hira', 'kata'] as const).map((v) => (
          <button
            key={v}
            className={script === v ? ui.toolOn : ui.tool}
            onClick={() => {
              setScript(v)
              select('')
            }}
          >
            {v === 'hira' ? '平假名' : '片假名'}
          </button>
        ))}
      </div>
      <div className={s.legend}>
        {memoryLabels.map((label, i) => (
          <span key={label} data-level={i}>
            {label} {current.filter((c) => level(deck[c.key]) === i).length}
          </span>
        ))}
      </div>
      <p role="status">
        {key
          ? glyph(key) +
            ' · ' +
            memoryLabels[level(memory)] +
            (memory ? ' · ' + (dueTime(memory) <= Date.now() ? '已到复习时间' : '下次复习 ' + dateText(dueTime(memory))) : '')
          : '点字试听，查看下次复习时间。'}
      </p>
      <div className={s.grid}>
        {current.map((c) => (
          <button
            key={c.key}
            data-level={level(deck[c.key])}
            aria-label={c.glyph + ' ' + memoryLabels[level(deck[c.key])]}
            onClick={() => {
              select(c.key)
              void audio.speak(c.k.hira)
            }}
            lang="ja"
          >
            {c.glyph}
          </button>
        ))}
      </div>
    </details>
  )
}
function dateText(t: number) {
  return new Date(t).toLocaleString('zh-CN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })
}

type Props = ListeningProps & {
  audio: Speech
  progress: Study
  save: (p: Study) => void
  onPractice: () => void
  onVocab: () => void
  vocab?: Record<string, Card>
}
export function Journey({ audio, progress, save, onPractice, onVocab, vocab, ...listen }: Props) {
  const [listenOnly, setListenOnly] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  // 从首页「继续上次」进来，直接回到没做完的那一题
  const [active, setActive] = useState(() => {
    if (location.hash !== '#go') return false
    const last = progress.journey
    return !!last && last === buildSession(progress, Date.now()) && last.cursor < last.steps.length
  })
  useEffect(() => {
    if (location.hash === '#go') history.replaceState(history.state, '', location.pathname)
  }, [])
  useEffect(() => {
    const j = progress.journey
    keep(accountKey('jp-today'), j && j.cursor > 0 && j.cursor < j.steps.length ? { day: j.day, cursor: j.cursor, total: j.steps.length } : undefined)
  }, [progress.journey])
  const [feedback, setFeedback] = useState<{ step: Exercise; choice: Kana } | null>(null)
  const { stop } = audio
  useEffect(() => {
    const tick = () => setNow(Date.now())
    const id = setInterval(tick, 15000)
    window.addEventListener('focus', tick)
    return () => {
      clearInterval(id)
      window.removeEventListener('focus', tick)
      stop()
    }
  }, [stop])
  const reviewCount = Object.values(vocab ?? {}).filter((card) => !card.known && isDue(card, now)).length
  const deck = progress.kana
  const session = active && progress.journey ? progress.journey : buildSession(progress, now)
  const { steps, cursor, previous } = session
  const done = cursor === steps.length
  const complete = done && steps.length > 0
  const due = dueKeys(deck, now)
  const shaky = course.filter((c) => level(deck[c.key]) === 1)
  const repeat = done && due.length > 0
  const next = Math.min(...Object.values(deck).map(dueTime))
  const fresh = steps.filter((q) => q.kind === 'learn').map((q) => q.key)
  const unlocked = available(deck).filter((w) => !previous.includes(w[0]))
  const task = steps[cursor]
  const first = fresh[0]
  const title = complete
    ? '今天的练习完成了'
    : first
      ? scriptName(first) + ' · ' + glyph(first) + ' 到 ' + glyph(fresh[fresh.length - 1])
      : done
        ? '暂时没有到期的字'
        : '复习学过的假名'
  const percent = steps.length ? Math.round((cursor / steps.length) * 100) : 100
  const firstTask = steps[0]
  function exit() {
    stop()
    setFeedback(null)
    setActive(false)
    setNow(Date.now())
    window.scrollTo(0, 0)
  }
  function open() {
    const plan = repeat ? extraReview(session, deck, now) : session
    stop()
    if (plan !== progress.journey) save({ ...progress, journey: plan })
    setActive(true)
    window.scrollTo(0, 0)
  }
  function submit(choice?: Kana) {
    if (!task || feedback) return
    const correct = !choice || cards.get(task.key)!.k.id === choice.id
    save(advance(progress, session, correct, Date.now()))
    if (choice) setFeedback({ step: task, choice })
  }
  if (listenOnly)
    return (
      <ListenFirst
        {...listen}
        audio={audio}
        exit={() => {
          stop()
          setListenOnly(false)
          window.scrollTo(0, 0)
        }}
      />
    )
  const current = feedback?.step ?? task
  if (active && current) {
    return (
      <section className={s.practice}>
        <div className={s.line}>
          <button className={ui.back} onClick={exit}>
            ← 今日学习
          </button>
          <span>
            第 {session.number} 天 · {Math.min(cursor + (feedback ? 0 : 1), steps.length)} / {steps.length}
          </span>
        </div>
        <progress aria-label="练习进度" max={steps.length} value={cursor} />
        <ExerciseCard
          key={session.day + '-' + (cursor - Number(!!feedback))}
          item={current}
          session={session}
          audio={audio}
          deck={deck}
          answer={feedback?.choice}
          submit={submit}
          next={() => {
            stop()
            setFeedback(null)
            if (done) exit()
          }}
        />
      </section>
    )
  }
  return (
    <div className={s.journey}>
      <section className={s.hero}>
        <Landscape />
        <span>
          第 {session.number} 天　·　{complete ? '今日收获' : cursor ? '继续练习' : '今日计划'}
        </span>
        <h1>{title}</h1>
        <p>
          {complete
            ? '答对 ' + session.right + ' 题　+' + session.earned + ' XP'
            : fresh.length
              ? '新学 ' + fresh.length + ' 个字，每组最多 5 个'
              : '按记忆进度安排复习'}
        </p>
        <div className={s.line}>
          <progress aria-label="今日进度" max={100} value={percent} />
          <b>{percent}%</b>
        </div>
      </section>
      {(!done || repeat) && (
        <button className={ui.startBtn} onClick={open}>
          {repeat ? '复习到期的 ' + Math.min(12, due.length) + ' 个字' : cursor ? '继续学习 · ' + titles[task.kind] : '开始今日学习'}
        </button>
      )}
      <dl className={s.glance}>
        <div>
          <dt>假名要复习</dt>
          <dd>{due.length} 个</dd>
        </div>
        <div>
          <dt>单词要复习</dt>
          <dd>{vocab ? `${reviewCount} 个` : '没读出来'}</dd>
        </div>
        <div>
          <dt>还没记牢的假名</dt>
          <dd>{shaky.length} 个</dd>
        </div>
      </dl>
      {shaky.length > 0 && (
        <div className={s.shaky} role="group" aria-label="还没记牢的假名，点一下听">
          {shaky.slice(0, 12).map((c) => (
            <button key={c.key} type="button" lang="ja" onClick={() => void audio.speak(c.k.hira)}>
              {c.glyph}
            </button>
          ))}
        </div>
      )}
      {done && (
        <p className={s.note}>
          {repeat
            ? '已经到了下一轮复习时间。'
            : Number.isFinite(next)
              ? '下次复习 · ' + dateText(next) + '。新内容明天更新。'
              : '明天再来练习。'}{' '}
          <button className={s.link} onClick={onPractice}>
            自由练习 →
          </button>
        </p>
      )}
      <button
        type="button"
        className={s.listenOnly}
        onClick={() => {
          stop()
          setListenOnly(true)
          window.scrollTo(0, 0)
        }}
      >
        <b>▶</b>
        <span>
          先听动漫<small>听 5 句选中文意思 · 不考假名</small>
        </span>
        <span>›</span>
      </button>
      <button type="button" className={s.listenOnly} onClick={onVocab}>
        <b aria-hidden="true">あ</b>
        <span>
          听词练习<small>{reviewCount ? '有 ' + reviewCount + ' 个词等你复习' : '听单词和例句 · 可选动漫话题'}</small>
        </span>
        <span>›</span>
      </button>
      {firstTask && (
        <section className={s.road}>
          {(['review', 'learn', 'read', 'listen', 'retry'] as Kind[]).map((kind, i) => {
            const items = steps.filter((q) => q.kind === kind)
            if (!items.length && kind === 'retry') return null
            const n = steps.slice(0, cursor).filter((q) => q.kind === kind).length
            const isNext = task?.kind === kind
            const label =
              kind === 'learn'
                ? fresh.map(glyph).join(' ')
                : kind === 'review'
                  ? items.length
                    ? '上次学过、现在该复习的字'
                    : '第一次来，直接从新字开始'
                  : kind === 'read'
                    ? '先想读音，再看选项'
                    : kind === 'listen'
                      ? '听完整个音，选出对应的字'
                      : '把刚才出错的字再认一次'
            return (
              <div key={kind} className={s.stage} data-next={isNext}>
                <b>{!items.length ? '–' : items.length === n ? '✓' : i + 1}</b>
                <div>
                  <strong>{titles[kind]}</strong>
                  <p>{label || '本轮专注复习'}</p>
                </div>
                <span>{items.length ? n + ' / ' + items.length : '跳过'}</span>
              </div>
            )
          })}
        </section>
      )}
      {complete && unlocked.length > 0 && <h2>新解锁 {unlocked.length} 个词</h2>}
      <Guide audio={audio} />
      <Vocabulary deck={deck} previous={previous} audio={audio} />
      <MemoryMap deck={deck} audio={audio} />
    </div>
  )
}

function ExerciseCard({
  item,
  session,
  audio,
  deck,
  answer,
  submit,
  next,
}: {
  item: Exercise
  session: Session
  audio: Speech
  deck: Deck
  answer?: Kana
  submit: (choice?: Kana) => void
  next: () => void
}) {
  const { k, glyph: char, script } = cards.get(item.key)!
  const intro = item.kind === 'learn'
  const listening = item.kind === 'listen'
  const [visible, reveal] = useState(listening)
  const [choices] = useState(() => optionsFor(item, deck, session))
  const { ready, replay } = useListening(audio, intro || listening ? k.hira : undefined, session.cursor - Number(!!answer))
  const correct = answer?.id === k.id
  const locked = !!answer || (listening && !ready)
  const cue = hints[k.id] ?? (k.hira.length > 1 ? '两个符号合成一拍，后面的小字要轻快地带过。' : '听一遍，跟读一遍，然后试着闭上眼睛回想字形。')
  return (
    <>
      <div className={s.prompt}>
        <p>
          {titles[item.kind]}　·　{scriptName(item.key)}
        </p>
        {(!listening || answer) && <h1 lang="ja">{char}</h1>}
        {(intro || answer) && (
          <strong>
            {k.romaji}　·　{script === 'hira' ? k.kata : k.hira}
          </strong>
        )}
        {intro && <Pattern k={k} script={script} audio={audio} disabled={!ready} />}
        {intro && <p>{script === 'kata' ? '它和「' + k.hira + '」发音相同。' : cue}</p>}
        {listening && !answer && (
          <button className={ui.bigPlay} onClick={() => replay()} aria-label="播放题目">
            ▶
          </button>
        )}
        {(intro || listening) && <ListenButtons replay={replay} />}
        {!intro && !listening && !answer && <p>试着大声读出来。</p>}
        {(intro || listening) && !ready && !answer && <p role="status">{audio.position ? '正在播放…' : '请点「再听一遍」，听完后继续。'}</p>}
      </div>
      {intro ? (
        <button disabled={!ready || !!audio.position} className={ui.startBtn} onClick={() => submit()}>
          听过了，继续
        </button>
      ) : !visible ? (
        <button className={ui.startBtn} onClick={() => reveal(true)}>
          显示选项
        </button>
      ) : (
        <div className={ui.options}>
          {choices.map((c) => (
            <button
              key={c.id}
              disabled={locked}
              className={[ui.option, answer ? (c === k ? ui.optRight : c === answer ? ui.optWrong : ui.optDim) : ''].join(' ')}
              onClick={() => {
                submit(c)
                if (!listening || c !== k) void audio.speak(k.hira)
              }}
            >
              {listening ? (
                <span lang="ja" className={ui.optKana}>
                  {kanaText(c, script)}
                </span>
              ) : (
                <span className={ui.optRomaji}>{c.romaji}</span>
              )}
            </button>
          ))}
        </div>
      )}
      {answer && (
        <div className={s.result}>
          <p role="status">
            {correct ? '答对了！' : item.kind === 'retry' ? '这个音稍后还会复习。' : '这次记住它，最后再试一次。'}　{char} · {k.romaji}
          </p>
          <button className={ui.tool} onClick={() => audio.speak(k.hira)}>
            听正确发音
          </button>
          {!correct && (
            <button className={ui.tool} onClick={() => audio.run([{ text: answer.hira }, { text: k.hira }])}>
              对比 {answer.romaji} → {k.romaji}
            </button>
          )}
          <button className={ui.startBtn} onClick={next}>
            {session.cursor === session.steps.length ? '查看今日收获' : '下一题'}
          </button>
        </div>
      )}
    </>
  )
}
