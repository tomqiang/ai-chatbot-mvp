'use client'

import { ask } from '@/shared/ui/ask'
import Link from 'next/link'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { SPORTS, MAX_IMAGES, MAX_INPUT_CHARS, MAX_TOTAL_IMAGE_CHARS, type Sport } from '../lib/constants'
import { formatDay, localDay, relativeDayName, workoutDate } from '../lib/dates'
import { loadPending, storePending, type Pending } from '../lib/pendingCard'
import type { RecordMap } from '../lib/records'
import type { Entry } from '../lib/schema'
import { ApiError, api, cached, draftBody, shrinkForStorage, shrinkImage } from './client'
import { DraftEditor, countEmpty, draftProblems, emptyDraft } from './DraftEditor'
import { SessionList } from './SessionList'
import { Today } from './Today'
import { saveWorkout } from './Offline'
import { readLiveSession } from './LivePage'
import { GoalHits } from './GoalsCard'
import { useSettings } from './SettingsContext'
import { skiOfDay } from '../lib/ski'
import { SkiClash } from './SkiEditor'
import { ThisWeekMuscles } from './ThisWeekMuscles'
import { saveTypedMeasures } from './Body'
import { readMeasureText } from '../lib/measureText'
import { WeeklySummaryCard } from './WeeklySummaryCard'
import { CameraIcon, SendIcon } from './icons'
import s from './workout.module.css'

const totalChars = (list: string[]) => list.reduce((n, x) => n + x.length, 0)

// Route photos to keep: each climbing card that was read from a picture gets
// that picture, smaller. One picture goes with one card only.
async function photosToKeep(pending: Pending): Promise<{ entry: number; image: string }[]> {
  const seen = new Set<number>()
  const picks: { entry: number; at: number }[] = []
  pending.drafts.forEach((d, i) => {
    const at = d.imageIndex
    if (d.sport !== 'climb' || at === null || at === undefined || !pending.images[at] || seen.has(at)) return
    seen.add(at)
    picks.push({ entry: i, at })
  })
  const shrink = async (maxSide: number, quality: number) =>
    (await Promise.all(picks.map(async (p) => ({ entry: p.entry, image: await shrinkForStorage(pending.images[p.at], maxSide, quality).catch(() => '') })))).filter((p) => p.image)
  let photos = await shrink(1200, 0.8)
  if (totalChars(photos.map((p) => p.image)) > MAX_TOTAL_IMAGE_CHARS) photos = await shrink(900, 0.7)
  return photos
}

function countKept(pending: Pending): number {
  return new Set(pending.drafts.filter((d) => d.sport === 'climb' && d.imageIndex != null && pending.images[d.imageIndex]).map((d) => d.imageIndex)).size
}

// top：运动教练那一块，由页面传进来（健身记录不依赖教练）
export function LogPage({ top }: { top?: ReactNode }) {
  const { settings, owner } = useSettings()
  const [revision,bump] = useState(0)
  const [today, setToday] = useState(() => localDay())
  const [entries, setEntries] = useState<Entry[] | null>(() => cached.list(today, today)?.entries ?? null)
  const [records, setRecords] = useState<RecordMap>(() => cached.list(today, today)?.records ?? {})
  // a 训练中 session still open in this browser
  const [liveSets, setLiveSets] = useState<number | null>(null)
  const [goalHits, setGoalHits] = useState<string[]>([])
  useEffect(() => {
    const live = readLiveSession(owner)
    setLiveSets(live ? live.exercises.reduce((n, e) => n + e.sets.length, 0) : null)
  }, [owner])
  const [loadError, setLoadError] = useState<string | null>(null)
  const [text, setText] = useState('')
  const [images, setImages] = useState<string[]>([])
  const [reading, setReading] = useState(false)
  const [parsing, setParsing] = useState(false)
  // cards from before a refresh; this page is only drawn in the browser, after the owner is known
  const [restored] = useState(() => loadPending(owner))
  const [pending, setPending] = useState<Pending | null>(restored?.pending ?? null)
  useEffect(() => storePending(owner, pending), [owner, pending])
  const [error, setError] = useState<{ message: string; manual: boolean } | null>(null)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState<string | null>(restored ? `上次没保存的卡片还在。${restored.lostImages ? '照片没能留住，要的话保存后再补。' : ''}` : null)
  const [savedDay, setSavedDay] = useState<string | null>(null)
  const receiptRef = useRef<HTMLParagraphElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const pendingRef = useRef<HTMLDivElement>(null)

  const load = useCallback(async () => {
    const day = localDay()
    setToday(day)
    try {
      const res = await api.list(day, day)
      setEntries(res.entries)
      setRecords(res.records ?? {})
      setLoadError(null)
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : String(e))
      setEntries((old) => old ?? [])
    }
  }, [])

  useEffect(() => {
    void load()
    const refresh = ()=>{ void load();bump(v=>v+1) }
    window.addEventListener('workout-synced',refresh)
    return ()=>window.removeEventListener('workout-synced',refresh)
  }, [load])

  // grow the text box with its content, up to a few lines
  useEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`
  }, [text])

  // 今天的记录变了，教练那一块也要重新算
  useEffect(() => {
    if (revision > 0) window.dispatchEvent(new Event('workout-changed'))
  }, [revision])

  const editing = !!pending
  useEffect(() => {
    if (editing) pendingRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [editing])

  useEffect(() => {
    if (savedDay) receiptRef.current?.scrollIntoView({ block: 'nearest' })
  }, [savedDay])

  const submit = async () => {
    if (parsing || reading || (!text.trim() && images.length === 0)) return
    setParsing(true)
    setError(null)
    setNotice(null)
    setSavedDay(null)
    const raw = text.trim()
    const submittedOn = localDay()
    try {
      // body weight and other measurements are read here, without the AI
      const measure = images.length === 0 ? readMeasureText(raw, settings.weightUnit) : null
      if (measure) {
        setNotice(await saveTypedMeasures(measure, settings.weightUnit))
        setText('')
        bump((v) => v + 1)
        return
      }
      const res = await api.parse(raw, images)
      if (res.drafts.length === 0) {
        setError({ message: res.unparsed ? `没看出是哪项运动：“${res.unparsed.slice(0, 60)}”。换个说法，或者手动填。` : '没看出记录了什么，可以换个说法，或者手动填。', manual: true })
      } else {
        setPending({
          id: crypto.randomUUID(),
          typed: text,
          touched: false,
          drafts: res.drafts,
          date: workoutDate(raw, submittedOn, res.dayOffset),
          raw: raw || (images.length > 1 ? `[${images.length} 张图]` : '[截图]'),
          source: images.length ? 'image' : 'text',
          unparsed: res.unparsed,
          images,
        })
        setText('')
        setImages([])
      }
    } catch (e) {
      setError({ message: e instanceof Error ? e.message : String(e), manual: e instanceof ApiError ? e.manual : false })
    } finally {
      setParsing(false)
    }
  }

  const addManual = (sport: Sport) => {
    setError(null)
    setSavedDay(null)
    setPending((p) =>
      p
        ? { ...p, id: crypto.randomUUID(), drafts: [...p.drafts, emptyDraft(sport, settings)] }
        : { id: crypto.randomUUID(), typed: text, touched: false, drafts: [emptyDraft(sport, settings)], date: workoutDate(text, localDay(), 0), raw: text.trim(), source: 'manual', unparsed: null, images: [] }
    )
  }

  // 这天已经记过的滑雪。有的话先问是改掉还是加上去；读不到（没网）就按「改掉」存，不会加两遍。
  const skiDate = pending?.drafts.some((d) => d.sport === 'ski') ? pending.date : null
  const [otherDay, setOtherDay] = useState<{ date: string; ski: Entry | null } | null>(null)
  useEffect(() => {
    if (!skiDate || skiDate === today) return
    let stopped = false
    api
      .list(skiDate, skiDate)
      .then((res) => !stopped && setOtherDay({ date: skiDate, ski: skiOfDay(res.entries) }))
      .catch(() => {})
    return () => {
      stopped = true
    }
  }, [skiDate, today, revision])
  const had = !skiDate ? null : skiDate === today ? skiOfDay(entries ?? []) : otherDay?.date === skiDate ? otherDay.ski : null
  const haveSki = had?.sport === 'ski' ? had : null

  // A changed card is a new save: a new id, so it is never taken for an earlier copy.
  const edit = (change: Partial<Pending>) => {
    if (pending) setPending({ ...pending, ...change, id: crypto.randomUUID(), touched: true })
  }

  const discard = async () => {
    if (!pending) return
    const back = pending.typed.trim() || pending.images.length > 0
    const question = back ? '放弃这些卡片？你写的文字和照片会放回输入框。' : '放弃这些卡片？填的内容不会保存。'
    if ((pending.source !== 'manual' || pending.touched) && !(await ask(question, { yes: '放弃', no: '留着' }))) return
    setText(pending.typed)
    if (pending.images.length) setImages(pending.images)
    setNotice(null)
    setPending(null)
  }

  const saveAll = async () => {
    if (!pending || saving) return
    setSaving(true)
    setError(null)
    try {
      const newExercises: string[] = []
      const aliases: { alias: string; to: string }[] = []
      for (const d of pending.drafts) {
        if (d.sport !== 'gym') continue
        if (d.unknownExercise && typeof d.resolution === 'object') aliases.push({ alias: d.unknownExercise, to: d.resolution.aliasOf })
        else newExercises.push(d.gym.exercise.trim())
      }
      const photos = await photosToKeep(pending)
      const result = await saveWorkout({
        date: pending.date,
        raw: pending.raw,
        source: pending.source,
        entries: pending.drafts.map(draftBody),
        newExercises,
        aliases,
        photos,
        ski: pending.drafts.find((d) => d.sport === 'ski')?.skiMode ?? 'update',
      },owner,pending.id)
      setPending(null)
      setNotice(null)
      if (!result) {
        setText('')
        return
      }
      const { entries: saved, records: hits, photoError, goalHits: reached } = result
      setText('')
      bump(v=>v+1)
      if (photoError) setError({ message: photoError, manual: false })
      setGoalHits(reached ?? [])
      if (pending.date === today) {
        // 滑雪一天一条：改的是已经列着的那条
        setEntries((old) => [...(old ?? []).filter((x) => !saved.some((y) => y.id === x.id)), ...saved])
        setRecords((old) => ({ ...old, ...(hits ?? {}) }))
      } else if (saved.length) {
        setSavedDay(saved[0].date)
      }
    } catch (e) {
      setError({ message: e instanceof Error ? e.message : String(e), manual: false })
    } finally {
      setSaving(false)
    }
  }

  const problems = pending ? pending.drafts.flatMap(draftProblems) : []
  if (pending && haveSki && pending.drafts.some((d) => d.sport === 'ski' && !d.skiMode)) problems.push('选一下滑雪是改掉还是加上去')
  const empties = pending ? pending.drafts.reduce((n, d) => n + countEmpty(d), 0) : 0

  return (
    <div className={s.logPage}>
      <div className={s.pageHead}>
        <h1 className={s.h1}>今天</h1>
        <p className={s.sub}>
          {formatDay(today)}
          {entries && entries.length > 0 ? ` · ${entries.length} 条记录` : ''}
        </p>
        {savedDay && (
          <p className={`${s.noticeOk} ${s.receipt}`} role="status" ref={receiptRef}>
            已保存到 {formatDay(savedDay)}
            <Link href={`/apps/workout/history?date=${savedDay}`}>查看当天记录 →</Link>
          </p>
        )}
      </div>

      {liveSets !== null && !pending && (
        <Link href="/apps/workout/live" className={s.liveBanner}>
          <span>训练进行中{liveSets > 0 ? `，已记 ${liveSets} 组` : ''}</span>
          <b>继续 →</b>
        </Link>
      )}

      <GoalHits titles={goalHits} onClose={() => setGoalHits([])} />

      {!pending && (
        <aside className={s.dailyAside}>
          {top}
          <Today key={today + ':' + revision} today={today} entries={entries} revision={revision} manual={addManual} active={liveSets !== null} />
          <div className={s.weekStrips} key={revision}>
            <ThisWeekMuscles today={today} todayEntries={entries} />
            <WeeklySummaryCard today={today} />
          </div>
        </aside>
      )}

      {loadError && <p className={s.err}>今天的记录没读出来：{loadError}</p>}

      <div className={s.list} hidden={!!pending}>
        {entries === null && <div className={s.skeleton} />}
        {entries?.length === 0 && !pending && (
          <div className={s.empty}>
            <p>今天还没有记录。</p>
            <p className={s.muted}>
              在下面直接打字，比如“深蹲 3 组 185 磅 每组 8 个”“7 铁打了 20 球”“抱石 V4 完成 两条 V5 没上去”“滑雪 3 小时，6 次绿道，2 次蓝道”，或者传一张测距仪截图、抱石路线照片。
            </p>
          </div>
        )}
        {entries && entries.length > 0 && (
          <SessionList
            entries={entries}
            settings={settings}
            records={records}
            onSaved={(saved, hits) => {
              bump(v=>v+1)
              setEntries((old) => (old ?? []).flatMap((x) => (x.id === saved.id ? (saved.date === today ? [saved] : []) : [x])))
              setRecords((old) => ({ ...old, [saved.id]: hits }))
            }}
            onDeleted={(id) => { bump(v=>v+1);setEntries((old) => (old ?? []).filter((x) => x.id !== id)) }}
          />
        )}
      </div>

      {pending && (
        <fieldset disabled={saving} style={{margin:0,border:0,padding:0,minWidth:0}}><div ref={pendingRef} className={s.pending}>
          <div className={s.pendingHead}>
            <span className={s.aiNote}>{pending.source === 'manual' ? '手动填写' : 'AI 整理好了，确认一下'}</span>
            <label className={s.dateLabel}>
              记在
              <input
                type="date"
                className={s.date}
                value={pending.date}
                max={localDay()}
                onChange={(e) => e.target.value && edit({ date: e.target.value, drafts: pending.drafts.map((d) => ({ ...d, skiMode: null })) })}
              />
              <span className={s.muted}>{relativeDayName(pending.date, today)}</span>
            </label>
          </div>
          {pending.drafts.map((draft, i) => (
            <DraftEditor
              key={draft.key}
              draft={draft}
              settings={settings}
              footer={draft.sport === 'ski' && haveSki ? <SkiClash have={haveSki} draft={draft} onPick={(skiMode) => edit({ drafts: pending.drafts.map((d, j) => (j === i ? { ...d, skiMode } : d)) })} /> : undefined}
              onChange={(next) => edit({ drafts: pending.drafts.map((d, j) => (j === i ? next : d)) })}
              header={
                <button
                  type="button"
                  className={s.edit}
                  onClick={() => {
                    if (pending.drafts.length === 1) discard()
                    else edit({ drafts: pending.drafts.filter((_, j) => j !== i) })
                  }}
                >
                  去掉
                </button>
              }
            />
          ))}
          {pending.unparsed && <p className={s.hint}>没用上的部分：“{pending.unparsed}”</p>}
          {countKept(pending) > 0 && (
            <p className={s.hint}>{countKept(pending) > 1 ? `${countKept(pending)} 张路线照片会和对应的抱石记录一起保存。` : '这张照片会和抱石记录一起保存。'}</p>
          )}
          {problems.length > 0 && <p className={s.warn}>{problems.join('；')}</p>}
          {problems.length === 0 && empties > 0 && <p className={s.warn}>标黄的地方还空着，可以补上，也可以直接保存。</p>}
          <div className={s.actions}>
            <button type="button" className={s.primary} disabled={saving || problems.length > 0} onClick={saveAll}>
              {saving ? '保存中…' : pending.drafts.length > 1 ? `确认保存 ${pending.drafts.length} 条` : '确认保存'}
            </button>
            <button type="button" className={s.ghost} onClick={() => addManual('gym')} disabled={saving}>
              再加一条
            </button>
            <button type="button" className={s.ghost} onClick={discard} disabled={saving}>
              放弃
            </button>
          </div>
        </div></fieldset>
      )}

      {notice && (
        <p className={s.noticeOk} role="status">
          {notice}
        </p>
      )}

      {error && (
        <div className={s.errBox}>
          <p>{error.message}</p>
          {(error.manual || !pending) && (
            <div className={s.manualPick}>
              <span className={s.muted}>手动填：</span>
              {SPORTS.map((sp) => (
                <button key={sp.id} type="button" className={s.ghost} onClick={() => addManual(sp.id)}>
                  {sp.name}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* while a card waits to be confirmed, its buttons are the only thing to press */}
      <div className={s.composerSpacer} hidden={pending !== null} />
      <form
        hidden={pending !== null}
        className={s.composer}
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        {images.length > 0 && (
          <div className={s.previews}>
            {images.map((src, i) => (
              <div key={i} className={s.preview}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src} alt={`要上传的第 ${i + 1} 张图`} />
                <button type="button" onClick={() => setImages((old) => old.filter((_, j) => j !== i))} aria-label={`去掉第 ${i + 1} 张图`}>
                  ×
                </button>
              </div>
            ))}
          </div>
        )}
        {reading && <p className={s.parsing}>正在处理照片…</p>}
        <div className={s.composerRow}>
          <textarea
            ref={inputRef}
            className={s.input}
            rows={1}
            maxLength={MAX_INPUT_CHARS}
            placeholder={images.length > 1 ? '可以补一句，比如“第一条 3 次完成，第二条没上去”' : images.length ? '可以补一句，比如“7 号铁”或“3 次完成”' : '今天练了什么？'}
            value={text}
            disabled={parsing}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              const fine = typeof window !== 'undefined' && window.matchMedia('(pointer: fine)').matches
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && fine) {
                e.preventDefault()
                void submit()
              }
            }}
          />
          <button type="button" className={s.iconBtn} onClick={() => fileRef.current?.click()} disabled={parsing || reading || images.length >= MAX_IMAGES} aria-label="上传截图或照片">
            <CameraIcon />
          </button>
          <button type="submit" className={s.send} disabled={parsing || reading || (!text.trim() && images.length === 0)} aria-label="让 AI 整理">
            {parsing ? <span className={s.spinner} /> : <SendIcon />}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={async (e) => {
              const picked = Array.from(e.target.files ?? [])
              e.target.value = ''
              if (picked.length === 0) return
              const room = MAX_IMAGES - images.length
              const files = picked.slice(0, room)
              setError(picked.length > room ? { message: `一次最多 ${MAX_IMAGES} 张，多出来的没加上。`, manual: false } : null)
              if (files.length === 0) return
              setReading(true)
              try {
                // several pictures are made a bit smaller so they fit in one upload
                const many = images.length + files.length > 1
                let next = [...images, ...(await Promise.all(files.map((f) => (many ? shrinkImage(f, 1280, 0.8) : shrinkImage(f)))))]
                if (totalChars(next) > MAX_TOTAL_IMAGE_CHARS) next = await Promise.all(next.map((x) => shrinkForStorage(x, 1024, 0.7)))
                if (totalChars(next) > MAX_TOTAL_IMAGE_CHARS) {
                  setError({ message: '照片加起来太大了，少选几张试试。', manual: false })
                  return
                }
                setImages(next)
              } catch (err) {
                setError({ message: err instanceof Error ? err.message : String(err), manual: false })
              } finally {
                setReading(false)
              }
            }}
          />
        </div>
        {parsing && <p className={s.parsing}>AI 正在整理…</p>}
      </form>
    </div>
  )
}
