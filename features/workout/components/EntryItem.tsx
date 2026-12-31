'use client'

import { useEffect, useRef, useState } from 'react'
import type { RecordHit } from '../lib/records'
import type { Draft, Entry, Settings } from '../lib/schema'
import { api, draftBody, entryToDraft } from './client'
import { DraftEditor, draftProblems } from './DraftEditor'
import { EntryView, SportChip } from './EntryView'
import { Sheet } from './Tools'
import s from './workout.module.css'

function timeOf(entry: Entry): string {
  const d = new Date(entry.createdAt)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })
}

// A saved entry: shown as a card, with 修改 turning it into the editor.
// Bare: one row inside a session card, which shows the sport and time instead.
export function EntryItem({
  entry,
  settings,
  records,
  bare = false,
  onSaved,
  onDeleted,
}: {
  entry: Entry
  settings: Settings
  records?: RecordHit[]
  bare?: boolean
  onSaved: (e: Entry, records: RecordHit[]) => void
  onDeleted: (id: string) => void
}) {
  const [editing, setEditing] = useState<Draft | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [date, setDate] = useState(entry.date)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [showRaw, setShowRaw] = useState(false)
  const [bigPhoto, setBigPhoto] = useState(false)
  const [analysis, setAnalysis] = useState<{ text: string; facts: string } | null>(null)
  const [analysisOpen, setAnalysisOpen] = useState(false)
  const [analysisBusy, setAnalysisBusy] = useState(false)
  const [analysisError, setAnalysisError] = useState<string | null>(null)
  const [showFacts, setShowFacts] = useState(false)
  const [menu, setMenu] = useState(false)
  // on a phone the ⋯ menu comes up from the bottom instead
  const [menuSheet, setMenuSheet] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  // the ⋯ menu closes on a tap anywhere else
  useEffect(() => {
    if (!menu) return
    const close = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenu(false)
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [menu])

  // An edited entry gets a fresh analysis.
  useEffect(() => {
    setAnalysis(null)
    setAnalysisOpen(false)
  }, [entry.updatedAt, entry.date])

  async function analyze(refresh: boolean) {
    setAnalysisOpen(true)
    setAnalysisBusy(true)
    setAnalysisError(null)
    try {
      const res = await api.analysis(entry.id, refresh)
      setAnalysis({ text: res.text, facts: res.facts })
    } catch (e) {
      setAnalysisError(e instanceof Error ? e.message : String(e))
    } finally {
      setAnalysisBusy(false)
    }
  }

  const problems = editing ? draftProblems(editing) : []
  const unsaved = !!editing && (date !== entry.date || JSON.stringify(editing) !== JSON.stringify(entryToDraft(entry)))
  // Editing happens in a sheet over the page, so the list stays where it was.
  const editorEl = confirmDelete ? (
    <Sheet key="delete" plain title="删除这条记录？" close={() => setConfirmDelete(false)}>
      <div className={s.card}>
        <div className={s.cardHead}>
          <SportChip sport={entry.sport} />
          <span className={s.meta}>{entry.date} · {timeOf(entry)}</span>
        </div>
        <EntryView entry={entry} settings={settings} />
        {entry.note && <p className={s.noteText}>{entry.note}</p>}
      </div>
      <p>删除后无法恢复。{entry.sport === 'ski' && entry.diary && '手表也记过的，或者在滑雪日记里另外写过东西的，那边会留着。'}</p>
      {error && <p role="alert" className={s.err}>{error}</p>}
      <div className={s.actions}>
        <button type="button" className={s.ghost} disabled={busy} onClick={() => setConfirmDelete(false)}>
          取消
        </button>
        <button type="button" className={s.danger} disabled={busy} onClick={async () => {
          setBusy(true)
          setError(null)
          try {
            await api.remove(entry.id)
            onDeleted(entry.id)
          } catch (e) {
            setError(e instanceof Error ? e.message : String(e))
            setBusy(false)
          }
        }}>
          {busy ? '删除中…' : '确认删除'}
        </button>
      </div>
    </Sheet>
  ) : editing && (
    <Sheet key="edit" plain title="修改记录" unsaved={unsaved} close={() => setEditing(null)}>
      <DraftEditor
        draft={editing}
        settings={settings}
        onChange={setEditing}
        header={
          <input type="date" className={s.date} aria-label="日期" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
        }
        footer={
          <>
            {(error || problems.length > 0) && <p className={s.err}>{error ?? problems.join('；')}</p>}
            <div className={s.actions}>
              <button
                type="button"
                className={s.primary}
                disabled={busy || problems.length > 0}
                onClick={async () => {
                  setBusy(true)
                  setError(null)
                  try {
                    const { entry: saved, records: hits } = await api.update(entry.id, date, draftBody(editing))
                    setEditing(null)
                    onSaved(saved, hits ?? [])
                  } catch (e) {
                    setError(e instanceof Error ? e.message : String(e))
                  } finally {
                    setBusy(false)
                  }
                }}
              >
                {busy ? '保存中…' : '保存修改'}
              </button>
              <button type="button" className={s.ghost} disabled={busy} onClick={() => setEditing(null)}>
                取消
              </button>
              <button
                type="button"
                className={s.danger}
                disabled={busy}
                onClick={() => {
                  setError(null)
                  setConfirmDelete(true)
                }}
              >
                删除
              </button>
            </div>
          </>
        }
      />
    </Sheet>
  )

  const actions = [
    {
      label: '修改',
      run: () => {
        setDate(entry.date)
        setError(null)
        setEditing(entryToDraft(entry))
      },
    },
    ...(entry.raw ? [{ label: showRaw ? '收起原文' : '看原文', run: () => setShowRaw(!showRaw) }] : []),
    ...(entry.sport === 'ski' && entry.diary ? [{ label: '打开滑雪日记', run: () => window.location.assign(`/apps/ski?day=${entry.date}`) }] : []),
    {
      label: 'AI 分析',
      run: () => {
        if (analysis) setAnalysisOpen(true)
        else void analyze(false)
      },
    },
  ]

  const menuEl = (
    <div className={s.menuWrap} ref={menuRef}>
      <button
        type="button"
        className={s.moreBtn}
        aria-label="更多"
        aria-haspopup="menu"
        aria-expanded={menu || menuSheet}
        onClick={() => {
          if (window.matchMedia('(max-width: 600px)').matches) setMenuSheet(true)
          else setMenu(!menu)
        }}
      >
        ⋯
      </button>
      {menu && (
        <div className={s.menu} role="menu">
          {actions.map((a) => (
            <button
              key={a.label}
              type="button"
              role="menuitem"
              onClick={() => {
                setMenu(false)
                a.run()
              }}
            >
              {a.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )

  return (
    <div className={bare ? s.sessionItem : s.card}>
      {bare ? (
        <div className={s.sessionItemMenu}>{menuEl}</div>
      ) : (
        <div className={s.cardHead}>
          <SportChip sport={entry.sport} />
          <div className={s.meta}>
            {timeOf(entry)}
            {entry.source === 'image' ? ' · 图片' : ''}
            {menuEl}
          </div>
        </div>
      )}
      <EntryView entry={entry} settings={settings} />
      {entry.photo && (
        <button type="button" className={`${s.photoBtn} ${bigPhoto ? s.photoBig : ''}`} onClick={() => setBigPhoto(!bigPhoto)} aria-label={bigPhoto ? '缩小照片' : '放大照片'}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/api/workout/photo/${encodeURIComponent(entry.id)}`} alt="路线照片" loading="lazy" />
        </button>
      )}
      {records && records.length > 0 && <RecordLine records={records} />}
      {entry.note && <p className={s.noteText}>{entry.note}</p>}
      {entry.raw && showRaw && <p className={s.rawText}>{entry.raw}</p>}
      {analysisOpen && (
        <div className={s.analysisBox}>
          <div className={s.summaryHead}>
            <span>AI 分析</span>
          </div>
          {analysisBusy && <p className={s.summaryText}>分析中…</p>}
          {!analysisBusy && analysisError && <p className={s.err}>{analysisError}</p>}
          {!analysisBusy && analysis && <p className={s.summaryText}>{analysis.text}</p>}
          {!analysisBusy && analysis && showFacts && <div className={s.analysisFacts}>{analysis.facts}</div>}
          <div className={s.summaryActions}>
            {analysis && !analysisBusy && (
              <button type="button" className={s.edit} onClick={() => setShowFacts(!showFacts)}>
                {showFacts ? '收起依据' : '看依据'}
              </button>
            )}
            <button type="button" className={s.edit} disabled={analysisBusy} onClick={() => analyze(true)}>
              重新分析
            </button>
            <button type="button" className={s.edit} onClick={() => setAnalysisOpen(false)}>
              收起
            </button>
          </div>
        </div>
      )}
      {menuSheet && (
        <Sheet plain title="这条记录" close={() => setMenuSheet(false)}>
          <div className={s.actionList}>
            {actions.map((a) => (
              <button
                key={a.label}
                type="button"
                onClick={() => {
                  setMenuSheet(false)
                  a.run()
                }}
              >
                {a.label}
              </button>
            ))}
            <button type="button" className={s.actionCancel} onClick={() => setMenuSheet(false)}>
              取消
            </button>
          </div>
        </Sheet>
      )}
      {editorEl}
    </div>
  )
}

// "新纪录" under a card: what went up, and the best before it.
export function RecordLine({ records }: { records: RecordHit[] }) {
  return (
    <div className={s.records}>
      {records.map((r) => (
        <div key={r.label} className={s.record}>
          <span className={s.recordBadge}>新纪录</span>
          <span>
            {r.label} <b>{r.value}</b>
            <span className={s.muted}>（之前 {r.previous}）</span>
          </span>
        </div>
      ))}
    </div>
  )
}
