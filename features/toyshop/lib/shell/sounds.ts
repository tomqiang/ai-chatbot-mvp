// 音效：浏览器现场合成，不用音频文件。iPad 要在第一次点按以后才出得了声。

export interface Sounds {
  on: boolean
  unlock(): void
  tap(): void
  key(): void
  wrong(): void
  item(): void
  open(): void
  whistle(): void
  slide(): void
  quack(): void
  note(row: number): void
  thud(): void
  win(): void
}

export const silent: Sounds = { on: false, unlock() {}, tap() {}, key() {}, wrong() {}, item() {}, open() {}, whistle() {}, slide() {}, quack() {}, note() {}, thud() {}, win() {} }

let ctx: AudioContext | null = null
function audio(): AudioContext | null {
  if (typeof window === 'undefined') return null
  if (!ctx) {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return null
    try {
      ctx = new Ctor()
    } catch {
      return null
    }
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {})
  return ctx
}

export function makeSounds(): Sounds {
  const tone = (freq: number, start: number, length: number, type: OscillatorType = 'sine', volume = 0.1, to?: number) => {
    const a = me.on ? audio() : null
    if (!a) return
    const t = a.currentTime + start
    const osc = a.createOscillator()
    const gain = a.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(freq, t)
    if (to) osc.frequency.exponentialRampToValueAtTime(to, t + length)
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.exponentialRampToValueAtTime(volume, t + 0.012)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length)
    osc.connect(gain).connect(a.destination)
    osc.start(t)
    osc.stop(t + length + 0.02)
  }
  const me: Sounds = {
    on: true,
    unlock: () => void (me.on && audio()),
    tap: () => tone(540, 0, 0.06, 'triangle', 0.06),
    key: () => tone(880, 0, 0.05, 'square', 0.025),
    wrong: () => {
      tone(210, 0, 0.14, 'triangle', 0.1, 170)
      tone(170, 0.13, 0.2, 'triangle', 0.1, 130)
    },
    item: () => [659, 880, 1175].forEach((f, i) => tone(f, i * 0.08, 0.22, 'triangle', 0.09)),
    open: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.1, 0.32, 'triangle', 0.11)),
    whistle: () => {
      tone(740, 0, 0.22, 'triangle', 0.07)
      tone(740, 0.28, 0.42, 'triangle', 0.07)
      tone(932, 0.28, 0.42, 'sine', 0.05)
    },
    slide: () => tone(150, 0, 0.22, 'sine', 0.09, 95),
    quack: () => tone(430, 0, 0.09, 'sawtooth', 0.03, 300),
    note: (row) => {
      const f = [1047, 784, 587][row] ?? 587
      tone(f, 0, 0.55, 'sine', 0.13)
      tone(f * 3, 0, 0.16, 'sine', 0.03)
    },
    thud: () => tone(120, 0, 0.12, 'sine', 0.09, 80),
    win: () => [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => tone(f, i * 0.12, 0.4, 'triangle', 0.11)),
  }
  return me
}
