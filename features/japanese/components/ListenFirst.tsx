'use client'
import { useState } from 'react'
import { shuffle } from '../lib/kana'
import { PHRASES, animeName, sceneOf, type Phrase } from '../lib/phrases'
import { useListening, type Speech } from './useSpeech'
import { ListenButtons } from './StudioBar'
import ui from './japanese.module.css'
import s from './journey.module.css'

type Marks = Record<string, { level: number; at: number }>
export interface ListeningProps {
  marks: Marks
  onMark: (id: string, level: number) => void
  onShadow: (p: Phrase) => void
}

function round(marks: Marks) {
  const pool = PHRASES.filter((p) => p.id !== 'dattebayo')
  const rank = (p: Phrase) => {
    const mark = marks[p.id]
    if (mark) return mark.level === 0 ? 0 : mark.level === 1 ? 2 : 4
    return p.anime.some((id) => ['naruto', 'opm', 'hxh'].includes(id)) ? 1 : 3
  }
  return shuffle(pool)
    .sort((a, b) => rank(a) - rank(b) || (marks[a.id]?.at ?? 0) - (marks[b.id]?.at ?? 0))
    .slice(0, 5)
    .map((p) => {
      // Different situations keep two near-synonymous translations out of the same question.
      const others = shuffle(pool.filter((item) => item.scene !== p.scene))
      const alt = others.find((item) => item.scene !== others[0].scene)!
      return { p, options: shuffle([p, others[0], alt]) }
    })
}

export function ListenFirst({ marks, onMark, onShadow, audio, exit }: ListeningProps & { audio: Speech; exit: () => void }) {
  const [questions] = useState(() => round(marks))
  const [index, setIndex] = useState(0)
  const [picked, pick] = useState<Phrase>()
  const [missed, setMissed] = useState<Phrase[]>([])
  const current = questions[index]
  const { ready, replay } = useListening(audio, current?.p.jp, index)
  if (!current)
    return (
      <section className={s.practice}>
        <div className={s.prompt}>
          <h2>
            听懂了 {questions.length - missed.length} / {questions.length} 句
          </h2>
          <p>{missed.length ? '再听一次刚才没听清的句子。下轮也会优先复习。' : '下次换一种声音，试试还能不能听出来。'}</p>
          {missed.map((p) => (
            <button className={s.relisten} key={p.id} onClick={() => audio.speak(p.jp)}>
              ▶ {p.zh}
            </button>
          ))}
        </div>
        <button className={ui.startBtn} onClick={exit}>
          回到今日学习
        </button>
      </section>
    )
  const { p, options } = current
  function choose(item: Phrase) {
    if (!ready || picked) return
    pick(item)
    if (item !== p) setMissed([...missed, p])
    onMark(p.id, item === p ? 2 : 0)
  }
  return (
    <section className={s.practice}>
      <div className={s.line}>
        <button className={ui.back} onClick={exit}>
          ← 今日学习
        </button>
        <span>
          听懂动漫 · {index + 1} / {questions.length}
        </span>
      </div>
      <progress max={questions.length} value={index + Number(!!picked)} aria-label="听力挑战进度" />
      <div className={s.prompt}>
        <p>听这句话，猜猜对方的意思。</p>
        <button className={ui.bigPlay} onClick={() => replay()} aria-label="播放台词">
          ▶
        </button>
        <ListenButtons replay={replay} />
        {!ready && !picked && <p role="status">{audio.position ? '正在播放…' : '点播放，听完再选'}</p>}
      </div>
      <div className={s.meanings}>
        {options.map((o) => (
          <button
            key={o.id}
            disabled={!!picked || !ready}
            onClick={() => choose(o)}
            className={picked ? (o === p ? ui.optRight : o === picked ? ui.optWrong : s.dim) : s.plain}
          >
            {o.zh}
          </button>
        ))}
      </div>
      {picked && (
        <div className={s.result}>
          <p role="status">{picked === p ? '听对了！' : '这句的意思是「' + p.zh + '」'}</p>
          <h2 lang="ja">{p.jp}</h2>
          <p>
            {p.anime.length ? p.anime.map(animeName).join('、') : sceneOf(p.scene).name}
            {p.note ? ' · ' + p.note : ''}
          </p>
          <button className={ui.tool} onClick={() => onShadow(p)}>
            跟读这句
          </button>
          <button
            className={ui.startBtn}
            onClick={() => {
              audio.stop()
              pick(undefined)
              setIndex(index + 1)
            }}
          >
            {index === questions.length - 1 ? '查看听力结果' : '下一句'}
          </button>
        </div>
      )}
    </section>
  )
}
