'use client'

import Link from 'next/link'
import { useState } from 'react'
import { SPORTS, sportName, type Sport } from '../lib/constants'
import { localDay, relativeDayName } from '../lib/dates'
import type { dashboard } from '../lib/training'
import { Sheet, useView } from './Tools'
import { PickDetails, useTodayPick } from './TodayPick'
import type { Entry } from '../lib/schema'
import { call } from './client'
import s from './tools.module.css'

type Message = { role: 'user' | 'assistant'; text: string }

export function Coach({ close }: { close: () => void }) {
  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [facts, setFacts] = useState('')
  async function ask(question: string) {
    if (busy || !question.trim()) return
    setBusy(true)
    setError('')
    setFacts('')
    try {
      const answer = await call<{ facts?: string; text: string }>('/api/workout/coach', {
        method: 'POST',
        body: JSON.stringify({
          today: localDay(),
          question,
          history: messages.slice(-6),
        }),
      })
      setFacts(answer.facts ?? '')
      setMessages([...messages, { role: 'user', text: question }, { role: 'assistant', text: answer.text }])
      setInput('')
    } catch (e) {
      setError((e as Error).message)
      setInput(question)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Sheet title="AI 教练" close={close}>
      <p className={s.dim}>按本周和前三周的训练摘要回答。提问时会把摘要、目标和近期对话发给 AI。关闭后清空对话。</p>
      {!messages.length && (
        <div className={s.stack}>
          {['最近哪些动作有进步？', '高尔夫的平均距离有变化吗？', '抱石有什么值得留意的趋势？'].map((q) => (
            <button disabled={busy} key={q} onClick={() => ask(q)}>
              {q}
            </button>
          ))}
        </div>
      )}
      {messages.map((m, i) => (
        <div className={s.chat} key={i}>
          <strong className={m.role === 'user' ? s.dim : s.good}>{m.role === 'user' ? '你' : '教练'}</strong>
          <p>{m.text}</p>
        </div>
      ))}
      {error && (
        <p role="alert" className={s.error}>
          {error}
        </p>
      )}
      {facts && (
        <details>
          <summary>查看本次训练摘要</summary>
          <div className={s.chat + ' ' + s.dim}>{facts}</div>
        </details>
      )}
      <form
        className={s.row}
        onSubmit={(e) => {
          e.preventDefault()
          void ask(input)
        }}
      >
        <input
          aria-label="问教练"
          maxLength={500}
          placeholder={messages.length ? '继续追问…' : '想了解什么？'}
          value={input}
          disabled={busy}
          onChange={(e) => setInput(e.target.value)}
        />
        <button className={s.primary} disabled={busy || !input.trim()}>
          {busy ? '分析中…' : '发送'}
        </button>
      </form>
    </Sheet>
  )
}

export function Today({ revision, manual, active, today, entries }: {
  revision: number
  manual: (sport: Sport) => void
  active: boolean
  today: string
  entries: Entry[] | null
}) {
  const { pick, start, error } = useTodayPick({ today, todayEntries: entries, active })
  const { data } = useView<ReturnType<typeof dashboard>>('dashboard', revision)
  const [view, setView] = useState<'manual' | null>(null)
  const last = data?.latest
  return (
    <div className={s.strip}>
      {last && (
        <div>
          <small>
            {data.target ? data.target.split('，')[0] + '　' : ''}上次记录　{relativeDayName(last.date, localDay())}{' '}
            {sportName(last.sport)}
          </small>
          {!pick && !active && data.suggestion && <b>下次健身 · {data.suggestion}</b>}
        </div>
      )}
      {pick && <PickDetails pick={pick} />}
      <div className={s.row} style={{ gap: 20, justifyContent: 'flex-start' }}>
        {pick ? (
          <>
            <button className={s.cta} onClick={start}>按推荐练</button>
            <Link href="/apps/workout/live">自定义</Link>
          </>
        ) : !active && (
          <Link className={s.cta} href="/apps/workout/live">
            开始训练
          </Link>
        )}
        <button onClick={() => setView('manual')}>手动记录</button>
      </div>

      {error && <p role="alert">{error}</p>}
      {view === 'manual' && (
        <Sheet title="手动记录" close={() => setView(null)}>
          {SPORTS.map((sp) => (
            <button
              key={sp.id}
              onClick={() => {
                setView(null)
                manual(sp.id)
              }}
            >
              {sp.name}
            </button>
          ))}
        </Sheet>
      )}
    </div>
  )
}
