'use client'

import { useState } from 'react'
import { accountFetch } from '@/shared/lib/accountClient'
import styles from './overview.module.css'

const PARTS = [
  { part: 'all', label: '下载我的数据', name: '.zip' },
  { part: 'json', label: '只要 JSON', name: '.json' },
  { part: 'photos', label: '日记照片', name: '-photos.zip' },
] as const

// 把自己的东西带走：表格、日记和故事的文字、完整的 JSON。
export function DataPanel({ backup = '' }: { backup?: string }) {
  const [busy, setBusy] = useState('')
  const [note, setNote] = useState<{ text: string; bad?: boolean }>()

  const download = async (part: string, ending: string) => {
    if (busy) return
    setBusy(part)
    setNote(undefined)
    try {
      const response = await accountFetch('/api/overview/export?part=' + part)
      if (!response.ok) throw new Error((await response.json().catch(() => null))?.error || '暂时导不出来，过一会儿再试。')
      const file = await response.blob()
      const link = document.createElement('a')
      link.href = URL.createObjectURL(file)
      link.download = /filename="([^"]+)"/.exec(response.headers.get('content-disposition') ?? '')?.[1] ?? 'bubuqishi' + ending
      document.body.append(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
      setNote({ text: `导好了，${(file.size / 1024 / 1024).toFixed(file.size < 1024 * 1024 ? 2 : 1)} MB。` })
    } catch (error) {
      setNote({ text: error instanceof TypeError ? '没连上网，连上再点一次。' : (error as Error).message, bad: true })
    } finally {
      setBusy('')
    }
  }

  return (
    <section id="data" className={styles.data} aria-labelledby="data-title">
      <h2 id="data-title" className={styles.heading}>
        我的数据
      </h2>
      <p className={styles.intro}>
        各个应用里的记录打成一包：表格能用 Excel 打开，日记和故事是文字，还有一份完整的 JSON。只有你自己账号的，照片原件不在里面。
      </p>
      <div className={styles.dataRow}>
        {PARTS.map(({ part, label, name }) => (
          <button key={part} type="button" disabled={!!busy} onClick={() => void download(part, name)}>
            {busy === part ? '正在整理…' : label}
          </button>
        ))}
      </div>
      {note && (
        <p role={note.bad ? 'alert' : 'status'} className={note.bad ? styles.warn : styles.dataNote}>
          {note.text}
        </p>
      )}
      {backup && <p className={styles.dataNote}>{backup}</p>}
    </section>
  )
}
