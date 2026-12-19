import { words } from './words'
import { ALL_KANA } from './kana'
import { PHRASES } from './phrases'

export const VOICES = [
  { id: 'metan', name: '四国めたん', label: '清晰女声' },
  { id: 'takehiro', name: '玄野武宏', label: '沉稳男声' },
  { id: 'tsumugi', name: '春日部つむぎ', label: '轻快女声' },
  { id: 'kotaro', name: '白上虎太郎', label: '活泼男声' },
] as const
export type Voice = (typeof VOICES)[number]['id']
export const RATES = [0.65, 0.8, 1, 1.15]
export const PAIRS = [
  ['し', 'ち'],
  ['す', 'つ'],
  ['か', 'が'],
  ['ら', 'な'],
  ['び', 'ぴ'],
  ['きょ', 'こ'],
  ['は', 'わ'],
  ['じ', 'し'],
]
export const REGISTER = [
  ['mate', '待て！', '命令 · 喝止对方'],
  ['matte', '待って！', '口语 · 叫住朋友'],
  ['chotto', 'ちょっと待って', '日常 · 稍等一下'],
  ['shoushou', '少々お待ちください', '敬语 · 请您稍候'],
]
export const clips = new Map<string, string>()
for (const [id, text] of words) clips.set(text, 'word-' + id)
for (const k of ALL_KANA) clips.set(k.hira, k.id)
for (const p of PHRASES) {
  clips.set(p.jp, p.id)
  if (p.polite) clips.set(p.polite, p.id + '-polite')
}
for (const [id, text] of REGISTER) clips.set(text, id)
export const clipUrl = (voice: Voice, id: string) => '/audio/japanese/' + voice + '/' + id + '.mp3'

// A play() promise only indicates playback started. Only a natural end counts.
export function playClip(audio: HTMLAudioElement, url: string, rate: number, signal: AbortSignal, started: () => void): Promise<boolean> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve(false)
    let settled = false
    const cancel = () => finish(false)
    const timer = setTimeout(cancel, 15000)
    function finish(ok: boolean) {
      if (settled) return
      settled = true
      clearTimeout(timer)
      signal.removeEventListener('abort', cancel)
      audio.onplaying = audio.onended = audio.onerror = null
      if (!ok) audio.pause()
      resolve(ok)
    }
    signal.addEventListener('abort', cancel, { once: true })
    audio.onerror = cancel
    audio.onplaying = started
    audio.onended = () => finish(true)
    try {
      audio.src = url
      audio.preservesPitch = true
      audio.defaultPlaybackRate = rate
      audio.playbackRate = rate
      audio.play().catch(cancel)
    } catch {
      cancel()
    }
  })
}

export function delay(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    const timer = setTimeout(done, ms)
    function done() {
      clearTimeout(timer)
      signal.removeEventListener('abort', done)
      resolve()
    }
    if (signal.aborted) done()
    else signal.addEventListener('abort', done, { once: true })
  })
}
