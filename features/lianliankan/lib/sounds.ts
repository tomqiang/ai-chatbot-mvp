// 连连看的音效：用浏览器自己合成的短音，不用任何音频文件。
// iPad 上声音要在第一次点按以后才能出来，所以开局时先 unlock()。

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

function tone(freq: number, start: number, length: number, type: OscillatorType = 'sine', volume = 0.12) {
  const a = audio()
  if (!a) return
  const t = a.currentTime + start
  const osc = a.createOscillator()
  const gain = a.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(freq, t)
  gain.gain.setValueAtTime(0.0001, t)
  gain.gain.exponentialRampToValueAtTime(volume, t + 0.01)
  gain.gain.exponentialRampToValueAtTime(0.0001, t + length)
  osc.connect(gain).connect(a.destination)
  osc.start(t)
  osc.stop(t + length + 0.02)
}

export const sounds = {
  enabled: true,
  unlock() {
    if (this.enabled) audio()
  },
  pick() {
    if (this.enabled) tone(660, 0, 0.06, 'triangle', 0.08)
  },
  match() {
    if (!this.enabled) return
    tone(784, 0, 0.09, 'triangle')
    tone(1175, 0.07, 0.14, 'triangle')
  },
  win() {
    if (!this.enabled) return
    ;[523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.11, 0.22, 'triangle', 0.14))
  },
  lose() {
    if (!this.enabled) return
    tone(330, 0, 0.25, 'sawtooth', 0.06)
    tone(220, 0.22, 0.4, 'sawtooth', 0.06)
  },
}
