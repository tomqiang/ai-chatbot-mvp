// 双人迷宫的音效：浏览器现场合成，不用音频文件。iPad 要在第一次点按以后才出得了声。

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

function tone(freq: number, start: number, length: number, type: OscillatorType = 'sine', volume = 0.1, to?: number) {
  const a = audio()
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

export const sounds = {
  on: true,
  unlock() {
    if (this.on) audio()
  },
  tap() {
    if (this.on) tone(620, 0, 0.06, 'triangle', 0.06)
  },
  step(who: number) {
    if (this.on) tone(who ? 240 : 190, 0, 0.045, 'sine', 0.035)
  },
  fog(who: number) {
    if (this.on) tone(who ? 520 : 430, 0, 0.28, 'sine', 0.07, who ? 780 : 640)
  },
  star(who: number) {
    if (!this.on) return
    const b = who ? 988 : 880
    tone(b, 0, 0.1, 'triangle', 0.1)
    tone(b * 1.5, 0.08, 0.2, 'triangle', 0.1)
  },
  blocked() {
    if (this.on) tone(150, 0, 0.12, 'sine', 0.09, 110)
  },
  ping(who: number) {
    if (!this.on) return
    tone(who ? 740 : 660, 0, 0.12, 'sine', 0.11)
    tone(who ? 740 : 660, 0.16, 0.16, 'sine', 0.11)
  },
  gate(open: boolean) {
    if (this.on) tone(open ? 110 : 160, 0, 0.26, 'triangle', 0.12, open ? 190 : 80)
  },
  home(who: number) {
    if (this.on) tone(who ? 660 : 587, 0, 0.3, 'triangle', 0.09)
  },
  win() {
    if (!this.on) return
    ;[523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, i * 0.11, 0.3, 'triangle', 0.12))
  },
}
