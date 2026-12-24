// 弹橡皮的声音：浏览器现场合成，不用音频文件。

let ctx: AudioContext | null = null
let hiss: AudioBuffer | null = null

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
  if (ctx.state !== 'running') void ctx.resume().catch(() => {})
  return ctx
}

function env(a: AudioContext, at: number, len: number, vol: number): GainNode {
  const g = a.createGain()
  g.gain.setValueAtTime(0.0001, at)
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), at + 0.006)
  g.gain.exponentialRampToValueAtTime(0.0001, at + len)
  g.connect(a.destination)
  return g
}

function tone(from: number, to: number, at: number, len: number, vol: number, type: OscillatorType = 'sine') {
  const a = audio()
  if (!a) return
  const t = a.currentTime + at
  const o = a.createOscillator()
  o.type = type
  o.frequency.setValueAtTime(from, t)
  o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + len)
  o.connect(env(a, t, len, vol))
  o.start(t)
  o.stop(t + len + 0.03)
}

function puff(freq: number, at: number, len: number, vol: number, q = 1) {
  const a = audio()
  if (!a) return
  if (!hiss) {
    hiss = a.createBuffer(1, a.sampleRate * 0.6, a.sampleRate)
    const d = hiss.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  }
  const t = a.currentTime + at
  const s = a.createBufferSource()
  s.buffer = hiss
  const f = a.createBiquadFilter()
  f.type = 'bandpass'
  f.frequency.value = freq
  f.Q.value = q
  s.connect(f).connect(env(a, t, len, vol))
  s.start(t, Math.random() * 0.2, len + 0.03)
}

export const sounds = {
  on: true,
  unlock() {
    if (this.on) audio()
  },
  flick(k: number) {
    if (!this.on) return
    tone(420 + k * 240, 150, 0, 0.1, 0.16, 'triangle')
    puff(1500, 0, 0.16 + k * 0.16, 0.07 + k * 0.07)
  },
  hit(k: number) {
    if (!this.on) return
    tone(230 - k * 70, 70, 0, 0.12, 0.12 + k * 0.24)
    puff(700, 0, 0.06, 0.08 + k * 0.16)
  },
  fall() {
    if (this.on) tone(880, 160, 0, 0.55, 0.09, 'triangle')
  },
  cover() {
    if (!this.on) return
    tone(150, 45, 0, 0.26, 0.36)
    puff(420, 0, 0.18, 0.26)
    tone(620, 930, 0.1, 0.16, 0.07, 'triangle')
  },
  crack() {
    if (!this.on) return
    puff(900, 0, 0.2, 0.16, 0.7)
    puff(500, 0.08, 0.26, 0.14, 0.7)
  },
  bell() {
    if (!this.on) return
    for (let i = 0; i < 7; i++) {
      tone(1960, 1900, i * 0.075, 0.09, 0.06, 'square')
      tone(2480, 2440, i * 0.075 + 0.036, 0.07, 0.035, 'square')
    }
  },
  tap() {
    if (this.on) tone(560, 700, 0, 0.06, 0.07, 'triangle')
  },
  turn() {
    if (!this.on) return
    tone(660, 660, 0, 0.09, 0.07, 'triangle')
    tone(880, 880, 0.09, 0.13, 0.07, 'triangle')
  },
  win() {
    if (this.on) [523, 659, 784, 1047].forEach((f, i) => tone(f, f, i * 0.11, 0.24, 0.12, 'triangle'))
  },
  lose() {
    if (!this.on) return
    tone(392, 330, 0, 0.24, 0.09, 'triangle')
    tone(294, 220, 0.22, 0.4, 0.09, 'triangle')
  },
}
