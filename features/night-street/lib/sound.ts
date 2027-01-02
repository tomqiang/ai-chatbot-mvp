import type { Fx } from './street'

// 雨声、脚步、贩卖机、铃铛都是当场合成的，没有音频文件。日语读音另外放，放的时候这里自动小声。
export class Sound {
  private ctx: AudioContext | null = null
  private out!: GainNode
  private rainGain!: GainNode
  private noise!: AudioBuffer
  private on = true
  private quiet = false
  private rain = 1

  // 要在手指点下去的那一刻调用，iPad 才让出声
  start() {
    if (this.ctx) {
      void this.ctx.resume()
      return
    }
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctx) return
    const ctx = new Ctx()
    this.ctx = ctx
    this.out = ctx.createGain()
    this.out.gain.value = 0
    this.out.connect(ctx.destination)
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate)
    const d = this.noise.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    this.rainGain = ctx.createGain()
    this.rainGain.gain.value = this.rain
    this.rainGain.connect(this.out)
    // 远处一层闷的，近处一层沙沙的
    for (const [type, freq, q, level, speed] of [['lowpass', 620, 0.2, 0.2, 0.7], ['bandpass', 3100, 0.5, 0.075, 1]] as const) {
      const src = ctx.createBufferSource()
      src.buffer = this.noise
      src.loop = true
      src.playbackRate.value = speed
      const f = ctx.createBiquadFilter()
      f.type = type
      f.frequency.value = freq
      f.Q.value = q
      const g = ctx.createGain()
      g.gain.value = level
      src.connect(f).connect(g).connect(this.rainGain)
      src.start()
    }
    void ctx.resume()
    this.level()
  }

  private level() {
    if (!this.ctx) return
    this.out.gain.setTargetAtTime(this.on ? (this.quiet ? 0.22 : 0.8) : 0, this.ctx.currentTime, 0.12)
  }

  setOn(on: boolean) {
    this.on = on
    this.level()
  }

  // 有人在说话
  hush(quiet: boolean) {
    this.quiet = quiet
    this.level()
  }

  setRain(amount: number) {
    this.rain = amount
    if (this.ctx) this.rainGain.gain.setTargetAtTime(amount, this.ctx.currentTime, 0.8)
  }

  pause() {
    void this.ctx?.suspend()
  }

  resume() {
    void this.ctx?.resume()
  }

  private tone(freq: number, at: number, length: number, level: number, type: OscillatorType = 'sine') {
    const ctx = this.ctx
    if (!ctx) return
    const t = ctx.currentTime + at
    const o = ctx.createOscillator()
    o.type = type
    o.frequency.value = freq
    const g = ctx.createGain()
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(level, t + 0.008)
    g.gain.exponentialRampToValueAtTime(0.0001, t + length)
    o.connect(g).connect(this.out)
    o.start(t)
    o.stop(t + length + 0.02)
  }

  private puff(at: number, length: number, freq: number, level: number, type: BiquadFilterType = 'bandpass') {
    const ctx = this.ctx
    if (!ctx) return
    const t = ctx.currentTime + at
    const src = ctx.createBufferSource()
    src.buffer = this.noise
    const f = ctx.createBiquadFilter()
    f.type = type
    f.frequency.value = freq
    const g = ctx.createGain()
    g.gain.setValueAtTime(level, t)
    g.gain.exponentialRampToValueAtTime(0.0001, t + length)
    src.connect(f).connect(g).connect(this.out)
    src.start(t, Math.random() * 3)
    src.stop(t + length + 0.02)
  }

  step(wet: boolean) {
    this.puff(0, 0.09, 260 + Math.random() * 90, 0.34, 'lowpass')
    if (wet) this.puff(0.012, 0.13, 1900 + Math.random() * 900, 0.06)
  }

  fx(kind: Fx) {
    if (kind === 'vend') {
      this.tone(1480, 0, 0.09, 0.12, 'square')
      this.puff(0.28, 0.1, 420, 0.7, 'lowpass')
      this.puff(0.42, 0.16, 210, 1.1, 'lowpass')
      this.tone(170, 0.42, 0.16, 0.3, 'triangle')
    } else if (kind === 'phone') {
      for (const at of [0, 0.5]) for (let i = 0; i < 8; i++) this.tone(i % 2 ? 1250 : 1050, at + i * 0.045, 0.05, 0.09, 'triangle')
    } else if (kind === 'bell') {
      for (const [f, l, v] of [[196, 3.4, 0.34], [393, 2.4, 0.2], [541, 1.7, 0.11], [786, 1.1, 0.06]]) this.tone(f, 0, l, v)
    } else if (kind === 'door') {
      this.tone(1318, 0, 0.9, 0.12)
      this.tone(1046, 0.16, 1.1, 0.1)
    }
  }

  found() {
    ;[659, 784, 988, 1318].forEach((f, i) => this.tone(f, i * 0.075, 0.6, 0.13, 'triangle'))
  }

  miss() {
    this.tone(330, 0, 0.22, 0.12, 'triangle')
    this.tone(277, 0.11, 0.3, 0.1, 'triangle')
  }

  // 电车隆隆地过
  train(seconds: number) {
    const ctx = this.ctx
    if (!ctx) return
    const t = ctx.currentTime
    const src = ctx.createBufferSource()
    src.buffer = this.noise
    src.loop = true
    src.playbackRate.value = 0.45
    const f = ctx.createBiquadFilter()
    f.type = 'lowpass'
    f.frequency.value = 210
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(0.6, t + seconds * 0.45)
    g.gain.exponentialRampToValueAtTime(0.0001, t + seconds)
    src.connect(f).connect(g).connect(this.out)
    src.start(t)
    src.stop(t + seconds)
    for (let i = 0; i < 9; i++) this.puff(seconds * (0.24 + i * 0.065), 0.07, 190, 0.5, 'lowpass')
  }

  dispose() {
    void this.ctx?.close()
    this.ctx = null
  }
}
