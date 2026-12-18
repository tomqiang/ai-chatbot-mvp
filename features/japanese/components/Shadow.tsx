'use client'

import { useEffect, useRef, useState } from 'react'
import type { Phrase } from '../lib/phrases'
import type { Speech } from './useSpeech'
import styles from './japanese.module.css'

export function Shadow({ phrase: p, audio, close, onComplete }: { phrase: Phrase; audio: Speech; close: () => void; onComplete: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [recording, setRecording] = useState<string>()
  const [state, setState] = useState<'idle' | 'requesting' | 'recording'>('idle')
  const [message, setMessage] = useState('')
  const recorder = useRef<MediaRecorder | null>(null)
  const live = useRef(false)
  const timer = useRef<number>()
  const { stop, position } = audio
  const busy = state !== 'idle'

  useEffect(() => {
    live.current = true
    const el = dialog.current!
    el.showModal()
    function hide() {
      if (document.hidden && recorder.current?.state === 'recording') recorder.current.stop()
    }
    document.addEventListener('visibilitychange', hide)
    return () => {
      live.current = false
      document.removeEventListener('visibilitychange', hide)
      window.clearTimeout(timer.current)
      const rec = recorder.current
      if (rec?.state === 'recording') rec.stop()
      rec?.stream.getTracks().forEach((t) => t.stop())
      el.close()
      stop()
    }
  }, [stop])
  useEffect(
    () => () => {
      if (recording) URL.revokeObjectURL(recording)
    },
    [recording],
  )

  async function record() {
    stop()
    setMessage('')
    setState('requesting')
    let stream: MediaStream | undefined
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') throw new Error()
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (!live.current || document.hidden) {
        stream.getTracks().forEach((t) => t.stop())
        if (live.current) setState('idle')
        return
      }
      const rec = new MediaRecorder(stream)
      recorder.current = rec
      const parts: Blob[] = []
      rec.ondataavailable = (e) => {
        if (e.data.size) parts.push(e.data)
      }
      rec.onstop = () => {
        window.clearTimeout(timer.current)
        rec.stream.getTracks().forEach((t) => t.stop())
        if (!live.current) return
        setState('idle')
        if (parts.length) setRecording(URL.createObjectURL(new Blob(parts, { type: rec.mimeType })))
        else setMessage('没有录到声音，可以再试一次。')
      }
      rec.start()
      setState('recording')
      timer.current = window.setTimeout(() => {
        if (rec.state === 'recording') rec.stop()
      }, 10000)
    } catch {
      stream?.getTracks().forEach((t) => t.stop())
      if (live.current) {
        setState('idle')
        setMessage('麦克风不可用。请检查浏览器权限，或直接跟读。')
      }
    }
  }
  async function practice() {
    setMessage('')
    const ok = await audio.run(
      [
        { text: p.jp, rate: 1, label: '原速示范', gap: 450 },
        { text: p.jp, rate: 0.75, label: '慢速示范', gap: 3000, gapLabel: '轮到你了 · 跟读 3 秒' },
        { text: p.jp, rate: 1, label: '再听原速' },
      ],
      'shadow',
    )
    if (ok && live.current) {
      setMessage('跟读完成，再来一遍？')
      onComplete()
    }
  }
  return (
    <dialog
      ref={dialog}
      className={styles.shadow}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      aria-label="跟读练习"
    >
      <div className={styles.between}>
        <strong>跟读练习</strong>
        <button className={styles.tool} onClick={close}>
          完成
        </button>
      </div>
      <h2 lang="ja">{p.jp}</h2>
      <p className={styles.kana} lang="ja">
        {p.kana}
      </p>
      <p className={styles.zh}>{p.zh}</p>
      <div role="status" className={styles.cue}>
        {message ||
          audio.error ||
          (busy ? (state === 'recording' ? '正在录音 · 最长 10 秒' : '等待麦克风权限…') : position?.label || '原速 → 慢速 → 跟读 3 秒 → 原速')}
      </div>
      <button className={styles.startBtn} disabled={busy} onClick={position ? stop : practice}>
        {position ? '停止播放' : '开始跟读'}
      </button>
      <div className={styles.cardTools}>
        <button
          className={styles.tool}
          disabled={busy}
          onClick={() => {
            setMessage('')
            void audio.run([{ text: p.jp, label: '示范' }])
          }}
        >
          听示范
        </button>
        <button
          className={state === 'recording' ? styles.toolOn : styles.tool}
          disabled={state === 'requesting'}
          onClick={() => {
            if (state === 'recording') recorder.current?.stop()
            else void record()
          }}
        >
          {state === 'recording' ? '结束录音' : recording ? '重新录音' : '录下自己'}
        </button>
        {recording && (
          <>
            <button
              className={styles.tool}
              disabled={busy}
              onClick={() => {
                setMessage('')
                void audio.run(
                  [
                    { text: p.jp, label: '示范' },
                    { text: recording, rate: 1, label: '我的录音' },
                  ],
                  'compare',
                )
              }}
            >
              对比试听
            </button>
            <button
              className={styles.tool}
              disabled={busy}
              onClick={() => {
                stop()
                setRecording(undefined)
              }}
            >
              删除录音
            </button>
          </>
        )}
      </div>
      <small>只有点「录下自己」才会使用麦克风。录音留在本页，关闭练习即删除。</small>
    </dialog>
  )
}
