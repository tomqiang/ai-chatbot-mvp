'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

// 用浏览器自带的日语语音朗读。没有日语语音时 hasJapanese 为 false，页面会提示怎么装。

const PREFERRED = ['Nanami', 'Google 日本語', 'Kyoko', 'O-Ren', 'Haruka', 'Ayumi', 'Sayaka', 'Keita', 'Ichiro', 'Otoya']

function pickVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  const ja = voices.filter((v) => v.lang.toLowerCase().replace('_', '-').startsWith('ja'))
  if (ja.length === 0) return null
  for (const name of PREFERRED) {
    const hit = ja.find((v) => v.name.includes(name))
    if (hit) return hit
  }
  return ja[0]
}

export type SpeechState = 'loading' | 'ready' | 'unsupported'

export function useSpeech() {
  const [state, setState] = useState<SpeechState>('loading')
  const [voice, setVoice] = useState<SpeechSynthesisVoice | null>(null)
  const runId = useRef(0)

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setState('unsupported')
      return
    }
    const synth = window.speechSynthesis
    const load = () => {
      const list = synth.getVoices()
      if (list.length > 0) {
        setVoice(pickVoice(list))
        setState('ready')
      }
    }
    load()
    synth.addEventListener('voiceschanged', load)
    // 有的浏览器一直不发 voiceschanged：等一会儿还是没有，就当作没有日语语音。
    const timer = window.setTimeout(() => {
      load()
      setState((s) => (s === 'loading' ? 'ready' : s))
    }, 2500)
    return () => {
      synth.removeEventListener('voiceschanged', load)
      window.clearTimeout(timer)
      synth.cancel()
    }
  }, [])

  // 读一句，读完（或被打断）时 resolve。
  const speak = useCallback(
    (text: string, rate = 1): Promise<void> => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return Promise.resolve()
      const synth = window.speechSynthesis
      synth.cancel()
      return new Promise((resolve) => {
        const u = new SpeechSynthesisUtterance(text)
        u.lang = 'ja-JP'
        if (voice) u.voice = voice
        u.rate = rate
        u.onend = () => resolve()
        u.onerror = () => resolve()
        synth.speak(u)
      })
    },
    [voice]
  )

  // 依次读一串，每句之间停一下。调用 stop() 或再次调用会中断前一串。
  const speakAll = useCallback(
    async (texts: string[], rate = 1, onIndex?: (i: number) => void) => {
      const id = ++runId.current
      for (let i = 0; i < texts.length; i++) {
        if (runId.current !== id) return
        onIndex?.(i)
        await speak(texts[i], rate)
        if (runId.current !== id) return
        await new Promise((r) => setTimeout(r, 700))
      }
      if (runId.current === id) onIndex?.(-1)
    },
    [speak]
  )

  const stop = useCallback(() => {
    runId.current++
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel()
  }, [])

  return {
    state,
    hasJapanese: state !== 'ready' ? state === 'loading' : voice !== null,
    voiceName: voice?.name ?? null,
    speak,
    speakAll,
    stop,
  }
}
