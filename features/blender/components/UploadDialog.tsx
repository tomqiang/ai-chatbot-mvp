'use client'

import { ask } from '@/shared/ui/ask'
import { useEffect, useMemo, useRef, useState } from 'react'
import { sendFiles, type Reply } from '../lib/client'
import { MAX_FILES, TYPES, TYPE_LABEL, formatSize, guessName, guessType, splitTags, uploadBlocked, type Asset, type AssetType, type Usage } from '../lib/library'
import { makeCover, pictureCover } from '../lib/preview'
import { Dialog } from './Dialog'
import { CloseIcon, CubeIcon } from './Icons'
import styles from './Blender.module.css'

export function UploadDialog({
  files,
  target,
  usage,
  same,
  onSaved,
  onClose,
}: {
  files: File[]
  target?: Asset // set when the files are added to an asset that exists
  usage: Usage
  same: Asset[] // 库里已经有同名同大小文件的素材
  onSaved: (reply: Reply) => void
  onClose: () => void
}) {
  const names = useMemo(() => files.map((file) => file.name), [files])
  const [firstSame] = useState(same) // 传到一半库会变，按打开时算
  const [apart, setApart] = useState(false)
  const [name, setName] = useState(() => guessName(names))
  const [type, setType] = useState<AssetType>(() => guessType(names))
  const [tags, setTags] = useState('')
  const [note, setNote] = useState('')
  const [cover, setCover] = useState<string | null>(null)
  const [drawing, setDrawing] = useState(!target)
  const ownCover = useRef(false)
  const [sent, setSent] = useState<number | null>(null) // bytes; null while nothing is going up
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(0) // how many separate assets are already in
  const stop = useRef<AbortController | null>(null)
  const pickCover = useRef<HTMLInputElement>(null)

  const total = files.reduce((sum, file) => sum + file.size, 0)
  const empty = files.find((file) => file.size === 0)
  const blocked = empty
    ? `「${empty.name}」是空文件，去掉它再传。`
    : !apart && files.length + (target?.files.length ?? 0) > MAX_FILES
      ? `一件素材最多放 ${MAX_FILES} 个文件。`
      : uploadBlocked(usage, files.map((file) => file.size))
  const busy = sent !== null

  useEffect(() => {
    if (target || ownCover.current) return
    let live = true
    setDrawing(true)
    makeCover(files, type).then((picture) => {
      if (!live || ownCover.current) return
      setCover(picture)
      setDrawing(false)
    })
    return () => {
      live = false
    }
  }, [files, type, target])

  useEffect(() => {
    if (!busy) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [busy])
  useEffect(() => () => stop.current?.abort(), [])

  async function chooseCover(file?: File) {
    if (!file) return
    try {
      const picture = await pictureCover(file)
      if (!picture) throw new Error()
      ownCover.current = true
      setCover(picture)
      setDrawing(false)
    } catch {
      setError('这张图片读不出来，换一张 JPG 或 PNG 试试。')
    }
  }

  async function save() {
    const control = new AbortController()
    stop.current = control
    setError('')
    const list = splitTags(tags)
    const jobs = apart ? files.slice(saved).map((file) => [file]) : [files]
    let before = apart ? files.slice(0, saved).reduce((sum, file) => sum + file.size, 0) : 0
    setSent(before)
    try {
      for (const job of jobs) {
        const jobType = apart ? guessType([job[0].name]) : type
        const picture = target ? null : apart ? await makeCover(job, jobType) : cover
        const reply = await sendFiles(
          { target: target?.id, name: apart ? guessName([job[0].name]) : name.trim() || guessName(names), type: jobType, tags: list, note: note.trim(), cover: picture ?? undefined },
          job,
          { signal: control.signal, onProgress: (bytes) => setSent(before + bytes) }
        )
        before += job.reduce((sum, file) => sum + file.size, 0)
        if (apart) setSaved((count) => count + 1)
        onSaved(reply)
      }
      onClose()
    } catch (problem) {
      if (!control.signal.aborted) setError(problem instanceof Error ? problem.message : '上传没有成功，请再试一次。')
      setSent(null)
    }
  }

  async function close() {
    if (busy && !(await ask('还在上传，要停下来吗？没传完的文件不会保存。', { yes: '停下来', no: '继续传' }))) return
    stop.current?.abort()
    onClose()
  }

  const percent = busy ? Math.min(100, Math.round(((sent ?? 0) / total) * 100)) : 0
  return (
    <Dialog label={target ? '添加文件' : '上传素材'} onClose={close}>
      <header className={styles.sheetHead}>
        <h2>{target ? `给「${target.name}」添加文件` : '上传素材'}</h2>
        <button type="button" className={styles.round} onClick={close} aria-label="关闭">
          <CloseIcon />
        </button>
      </header>
      <div className={styles.sheetBody}>
        {!target && !apart && (
          <div className={styles.preview}>
            {cover ? <img src={cover} alt="封面预览" /> : <span className={styles.blank}>{drawing ? '正在生成封面…' : <CubeIcon />}</span>}
            <button type="button" className={styles.ghost} disabled={busy} onClick={() => pickCover.current?.click()}>
              {cover ? '换封面' : '选封面图'}
            </button>
            <input ref={pickCover} type="file" accept="image/*" hidden onChange={(event) => (chooseCover(event.target.files?.[0]), (event.target.value = ''))} />
          </div>
        )}
        {files.length > 1 && !target && (
          <div className={styles.segments} role="group" aria-label="怎么保存">
            <button type="button" aria-pressed={!apart} disabled={busy || saved > 0} onClick={() => setApart(false)}>
              合成一件素材
            </button>
            <button type="button" aria-pressed={apart} disabled={busy} onClick={() => setApart(true)}>
              每个文件存一件
            </button>
          </div>
        )}
        <ul className={styles.files}>
          {files.map((file, index) => (
            <li key={index}>
              <span>{file.name}</span>
              <small>{apart && index < saved ? '已保存' : formatSize(file.size)}</small>
            </li>
          ))}
        </ul>
        {!target && !apart && (
          <>
            <label className={styles.field}>
              名字
              <input value={name} maxLength={80} disabled={busy} onChange={(event) => setName(event.target.value)} />
            </label>
            <TypePicker value={type} disabled={busy} onChange={setType} />
          </>
        )}
        {!target && (
          <label className={styles.field}>
            标签
            <input value={tags} disabled={busy} placeholder="木头 室外" onChange={(event) => setTags(event.target.value)} />
          </label>
        )}
        {!target && !apart && (
          <label className={styles.field}>
            笔记
            <textarea value={note} rows={3} maxLength={2000} disabled={busy} placeholder="用在哪里、参数怎么调" onChange={(event) => setNote(event.target.value)} />
          </label>
        )}
        {firstSame.length > 0 && !busy && (
          <p className={styles.meta} role="status">
            {firstSame.map((a) => `「${a.name}」`).join('、')}里已经有一模一样名字和大小的文件，可能传过了。
          </p>
        )}
        {(error || (!busy && !saved && blocked)) && (
          <p className={styles.error} role="alert">
            {error || blocked}
          </p>
        )}
      </div>
      <footer className={styles.sheetFoot}>
        {busy ? (
          <>
            <div className={styles.progress} role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label="上传进度">
              <i style={{ width: `${percent}%` }} />
            </div>
            <span className={styles.percent}>{percent}%</span>
            <button type="button" className={styles.ghost} onClick={() => stop.current?.abort()}>
              停止
            </button>
          </>
        ) : (
          <button type="button" className={styles.primary} disabled={(!saved && Boolean(blocked)) || (drawing && !apart)} onClick={save}>
            {error ? '再试一次' : '上传'} {formatSize(total)}
          </button>
        )}
      </footer>
    </Dialog>
  )
}

export function TypePicker({ value, disabled, onChange }: { value: AssetType; disabled?: boolean; onChange: (type: AssetType) => void }) {
  return (
    <div className={styles.field}>
      类型
      <div className={styles.segments} role="group" aria-label="类型">
        {TYPES.map((type) => (
          <button key={type} type="button" aria-pressed={value === type} disabled={disabled} onClick={() => onChange(type)}>
            {TYPE_LABEL[type]}
          </button>
        ))}
      </div>
    </div>
  )
}
