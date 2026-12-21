'use client'

import { accountKey } from '@/shared/lib/accountClient'
import { useCallback, useEffect, useRef, useState } from 'react'
import { clipUrl, clips, delay, playClip, RATES, VOICES, type Voice } from '../lib/audio'

// 没有音频文件（比如新加的句子还没生成音频），或者音频放不出来时，退回浏览器自带的日语语音。
// 只用日语声音：电脑上没装日语语音就不读，免得用英文声音读错，听力题也不会因此算作听过。
const PREFERRED = ['Nanami', 'Google 日本語', 'Kyoko', 'O-Ren', 'Haruka', 'Ayumi', 'Sayaka', 'Keita', 'Ichiro', 'Otoya']

function japaneseVoice(): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null
  const ja = window.speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().replace('_', '-').startsWith('ja'))
  for (const name of PREFERRED) {
    const hit = ja.find((v) => v.name.includes(name))
    if (hit) return hit
  }
  return ja[0] ?? null
}

function speakWithBrowser(text: string, rate: number, signal: AbortSignal, started: () => void): Promise<boolean> {
  const voice = japaneseVoice()
  if (!voice || signal.aborted) return Promise.resolve(false)
  const synth = window.speechSynthesis
  synth.cancel()
  return new Promise((resolve) => {
    let settled = false
    const finish = (ok: boolean) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      signal.removeEventListener('abort', cancel)
      if (!ok) synth.cancel()
      resolve(ok)
    }
    const cancel = () => finish(false)
    const timer = setTimeout(cancel, 15000)
    signal.addEventListener('abort', cancel, { once: true })
    const u = new SpeechSynthesisUtterance(text)
    u.lang = 'ja-JP'
    u.voice = voice
    u.rate = rate
    u.onstart = started
    u.onend = () => finish(true)
    u.onerror = cancel
    synth.speak(u)
  })
}

// clip：这句话自己的音频地址（比如听词的词和例句），不随上面选的声音变；没有就按 text 找。
export type Step = { text: string; clip?: string; rate?: number; label?: string; gap?: number; gapLabel?: string }
type Position = { group: string; index: number; text: string; label: string; playing: boolean }
export type Speech = ReturnType<typeof useSpeech>

export function useSpeech() {
  const [voice, setVoice] = useState<Voice>('takehiro')
  const [rate, setRate] = useState(1)
  const [position, setPosition] = useState<Position | null>(null)
  const [error, setError] = useState('')
  const active = useRef<AbortController | null>(null)
  const player = useRef<HTMLAudioElement | null>(null)

  const stop = useCallback(() => {
    active.current?.abort()
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel()
    if (player.current?.src.startsWith('blob:')) {
      player.current.removeAttribute('src')
      player.current.load()
    }
    active.current = null
    setPosition(null)
    setError('')
  }, [])

  useEffect(() => {
    if ('speechSynthesis' in window) window.speechSynthesis.getVoices()
    const saved = VOICES.find((v) => v.id === localStorage.getItem(accountKey('jp-voice')))
    const speed = Number(localStorage.getItem(accountKey('jp-rate')))
    if (saved) setVoice(saved.id)
    if (RATES.includes(speed)) setRate(speed)
    else if (localStorage.getItem(accountKey('jp-slow')) === '1') setRate(0.8)
    const hide = () => {
      if (document.hidden) stop()
    }
    document.addEventListener('visibilitychange', hide)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      active.current?.abort()
      player.current?.pause()
      player.current = null
    }
  }, [stop])

  const run = useCallback(
    async (steps: Step[], group = 'one', start = 0) => {
      stop()
      const task = new AbortController()
      active.current = task
      const signal = task.signal
      for (let index = start; index < steps.length; index++) {
        const { text, clip, rate: speed = rate, label = '', gap = 0, gapLabel } = steps[index]
        const blob = text.startsWith('blob:')
        const id = clips.get(text)
        const url = blob ? text : clip ? clip : id ? clipUrl(voice, id) : null
        const pos = { group, index, text, label, playing: false }
        setPosition(pos)
        const audio = (player.current ??= new Audio())
        const started = () => setPosition({ ...pos, playing: true })
        let ok = url ? await playClip(audio, url, speed, signal, started) : false
        if (!ok && !blob && !signal.aborted) ok = await speakWithBrowser(text, speed, signal, started)
        if (signal.aborted) return false
        if (!ok) {
          setError(blob ? '录音无法播放，请重新录制。' : '播放失败，请重试或切换声音。听力题不会计分。')
          setPosition(null)
          active.current = null
          return false
        }
        // Generated clips already have leading and trailing silence. Only pause for an explicit cue.
        if (gap > 0 && index + 1 < steps.length) {
          if (gapLabel) setPosition({ ...pos, label: gapLabel })
          await delay(gap, signal)
          if (signal.aborted) return false
        }
      }
      setPosition(null)
      active.current = null
      return true
    },
    [voice, rate, stop],
  )

  const speak = useCallback((text: string, speed?: number, clip?: string) => run([{ text, rate: speed, clip }]), [run])
  function chooseVoice(next: Voice) {
    stop()
    setVoice(next)
    localStorage.setItem(accountKey('jp-voice'), next)
  }
  function chooseRate(next: number) {
    stop()
    setRate(next)
    localStorage.setItem(accountKey('jp-rate'), String(next))
  }
  return { position, error, voice, rate, chooseVoice, chooseRate, run, speak, stop }
}

// Each question owns its completion flag. A replay from a previous question
// cannot unlock this one, including when the same kana occurs twice.
export function useListening(audio: Speech, text: string | undefined, turn: number, clip?: string) {
  const [heard, setHeard] = useState<string | null>(null)
  const { speak, stop } = audio
  const key = turn + '-' + text
  const replay = useCallback(
    async (speed?: number) => {
      if (text && (await speak(text, speed, clip))) setHeard(key)
    },
    [speak, text, key, clip],
  )
  useEffect(() => {
    setHeard(null)
    if (text) void replay()
    return stop
  }, [replay, stop, text])
  return { ready: heard === key, replay }
}
