// 课桌乱斗的声音：浏览器现场合成，不用音频文件。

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
  jump(air: boolean) {
    if (this.on) tone(air ? 420 : 300, air ? 820 : 620, 0, 0.13, 0.07, 'triangle')
  },
  land() {
    if (this.on) puff(300, 0, 0.07, 0.1)
  },
  swing(k: number) {
    if (this.on) puff(900 + k * 500, 0, 0.13 + k * 0.08, 0.09 + k * 0.08, 0.8)
  },
  hit(k: number) {
    if (!this.on) return
    tone(210 - k * 60, 52, 0, 0.18 + k * 0.1, 0.2 + k * 0.22)
    puff(620, 0, 0.09, 0.14 + k * 0.18)
    if (k > 0.45) tone(500, 1500, 0.05, 0.42, 0.05, 'triangle')
  },
  clash() {
    if (!this.on) return
    tone(520, 260, 0, 0.12, 0.16, 'triangle')
    puff(1400, 0, 0.06, 0.14)
  },
  hang() {
    if (this.on) tone(300, 240, 0, 0.09, 0.09, 'square')
  },
  out() {
    if (!this.on) return
    tone(980, 130, 0, 0.7, 0.12, 'triangle')
    tone(120, 40, 0.6, 0.3, 0.3)
    puff(260, 0.6, 0.24, 0.24)
  },
  crack() {
    if (!this.on) return
    for (let i = 0; i < 4; i++) puff(700 - i * 90, i * 0.09, 0.09, 0.1, 0.7)
  },
  bell() {
    if (!this.on) return
    for (let i = 0; i < 9; i++) {
      tone(1960, 1900, i * 0.075, 0.09, 0.05, 'square')
      tone(2480, 2440, i * 0.075 + 0.036, 0.07, 0.03, 'square')
    }
  },
  count(go: boolean) {
    if (this.on) tone(go ? 880 : 520, go ? 880 : 520, 0, go ? 0.3 : 0.12, 0.1, 'triangle')
  },
  tap() {
    if (this.on) tone(560, 700, 0, 0.06, 0.07, 'triangle')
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
