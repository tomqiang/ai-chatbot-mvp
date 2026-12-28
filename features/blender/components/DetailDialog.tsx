'use client'

import { ask } from '@/shared/ui/ask'
import dynamic from 'next/dynamic'
import { useRef, useState } from 'react'
import { change, coverUrl, download, type Reply } from '../lib/client'
import { ROLE_LABEL, TYPE_LABEL, assetSize, extension, formatSize, mapRole, previewable, splitTags, type Asset, type AssetFile } from '../lib/library'
import { pictureCover } from '../lib/preview'
import { Dialog } from './Dialog'
import { BinIcon, CloseIcon, CubeIcon, DownIcon, StarIcon } from './Icons'
import { TypePicker } from './UploadDialog'
import styles from './Blender.module.css'

const ModelViewer = dynamic(() => import('./ModelViewer').then((m) => m.ModelViewer), { ssr: false })

export function DetailDialog({
  asset,
  onChanged,
  onRemoved,
  onAddFiles,
  onClose,
}: {
  asset: Asset
  onChanged: (reply: Reply) => void
  onRemoved: (reply: Reply) => void
  onAddFiles: (files: File[]) => void
  onClose: () => void
}) {
  const [name, setName] = useState(asset.name)
  const [type, setType] = useState(asset.type)
  const [tags, setTags] = useState(asset.tags.join(' '))
  const [note, setNote] = useState(asset.note)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const pickCover = useRef<HTMLInputElement>(null)
  const pickFiles = useRef<HTMLInputElement>(null)
  const dirty = name.trim() !== asset.name || type !== asset.type || splitTags(tags).join(' ') !== asset.tags.join(' ') || note.trim() !== asset.note

  async function run(work: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await work()
    } catch (problem) {
      setError(problem instanceof Error && problem.message ? problem.message : '没有成功，请再试一次。')
    } finally {
      setBusy(false)
    }
  }
  const save = () =>
    run(async () => {
      if (!name.trim()) throw new Error('名字不能空着。')
      const reply = await change({ action: 'edit', id: asset.id, name: name.trim(), type, tags: splitTags(tags), note: note.trim() })
      onChanged(reply)
    })
  const setCover = (file?: File) =>
    file &&
    run(async () => {
      const cover = await pictureCover(file).catch(() => null)
      if (!cover) throw new Error('这张图片读不出来，换一张 JPG 或 PNG 试试。')
      onChanged(await change({ action: 'edit', id: asset.id, cover }))
    })
  const removeFile = async (file: AssetFile) => {
    if (await ask(`删掉文件「${file.name}」？删了找不回来。`, { yes: '删掉', danger: true })) run(async () => onChanged(await change({ action: 'removeFile', id: asset.id, fileId: file.id })))
  }
  const remove = async () => {
    if (await ask(`删掉「${asset.name}」和它的 ${asset.files.length} 个文件？删了找不回来。`, { yes: '删掉', danger: true })) run(async () => onRemoved(await change({ action: 'remove', id: asset.id })))
  }
  async function close() {
    if (dirty && !(await ask('有改动还没保存，要直接关掉吗？', { yes: '不保存', no: '接着改' }))) return
    onClose()
  }

  const cover = coverUrl(asset)
  const model = previewable(asset)
  const [turning, setTurning] = useState(false)
  return (
    <Dialog label={asset.name} onClose={close}>
      <header className={styles.sheetHead}>
        <h2>{asset.name}</h2>
        <button
          type="button"
          className={`${styles.round} ${asset.fav ? styles.starred : ''}`}
          disabled={busy}
          aria-pressed={asset.fav}
          aria-label="收藏"
          onClick={() => run(async () => onChanged(await change({ action: 'edit', id: asset.id, fav: !asset.fav })))}
        >
          <StarIcon on={asset.fav} />
        </button>
        <button type="button" className={styles.round} onClick={close} aria-label="关闭">
          <CloseIcon />
        </button>
      </header>
      <div className={styles.sheetBody}>
        {turning && model ? <ModelViewer asset={asset} file={model} /> : <div className={styles.preview}>
          {cover ? <img src={cover} alt={asset.name} /> : <span className={styles.blank}><CubeIcon /></span>}
          <button type="button" className={styles.ghost} disabled={busy} onClick={() => pickCover.current?.click()}>
            {cover ? '换封面' : '选封面图'}
          </button>
          <input ref={pickCover} type="file" accept="image/*" hidden onChange={(event) => (setCover(event.target.files?.[0]), (event.target.value = ''))} />
          {model && (
            <button type="button" className={`${styles.ghost} ${styles.turn}`} onClick={() => setTurning(true)}>
              转着看 · {formatSize(model.size)}
            </button>
          )}
        </div>}
        <p className={styles.meta}>
          {TYPE_LABEL[asset.type]} · {formatSize(assetSize(asset))} · {new Date(asset.createdAt).toLocaleDateString('zh-CN', { month: 'long', day: 'numeric' })}添加
        </p>
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
        <ul className={styles.files}>
          {asset.files.map((file) => {
            const role = mapRole(file.name)
            return (
              <li key={file.id}>
                <span>
                  {file.name}
                  <small>
                    {role && asset.files.length > 1 ? ROLE_LABEL[role] + ' · ' : ''}
                    {extension(file.name).toUpperCase()} · {formatSize(file.size)}
                  </small>
                </span>
                {asset.files.length > 1 && (
                  <button type="button" className={styles.round} disabled={busy} aria-label={`删掉 ${file.name}`} onClick={() => removeFile(file)}>
                    <BinIcon />
                  </button>
                )}
                <button type="button" className={styles.round} disabled={busy} aria-label={`下载 ${file.name}`} onClick={() => run(() => download(asset, file))}>
                  <DownIcon />
                </button>
              </li>
            )
          })}
        </ul>
        <button
          type="button"
          className={styles.add}
          disabled={busy || dirty}
          title={dirty ? '先保存改动' : undefined}
          onClick={() => pickFiles.current?.click()}
        >
          + 添加文件
        </button>
        <input
          ref={pickFiles}
          type="file"
          multiple
          hidden
          onChange={(event) => {
            const files = Array.from(event.target.files ?? [])
            event.target.value = ''
            if (files.length) onAddFiles(files)
          }}
        />
        <label className={styles.field}>
          名字
          <input value={name} maxLength={80} onChange={(event) => setName(event.target.value)} />
        </label>
        <TypePicker value={type} onChange={setType} />
        <label className={styles.field}>
          标签
          <input value={tags} placeholder="木头 室外" onChange={(event) => setTags(event.target.value)} />
        </label>
        <label className={styles.field}>
          笔记
          <textarea value={note} rows={4} maxLength={2000} placeholder="用在哪里、参数怎么调" onChange={(event) => setNote(event.target.value)} />
        </label>
      </div>
      <footer className={styles.sheetFoot}>
        <button type="button" className={styles.danger} disabled={busy} onClick={remove}>
          删掉这件素材
        </button>
        <button type="button" className={styles.primary} disabled={busy || !dirty} onClick={save}>
          保存改动
        </button>
      </footer>
    </Dialog>
  )
}
