// 审讯室的音效：浏览器合成的短音，不用音频文件。声音只跟局面变化走，所以两台设备都听得到。
import type { GameState } from './engine'

export type Cue = 'answer' | 'stress' | 'clue' | 'won' | 'lost'

// 只挑最要紧的一个，不叠在一起响
export function cue(before: GameState, after: GameState): Cue | null {
  if (after.turn <= before.turn) return null // 重新开始、写备忘都不响
  if (after.status !== before.status) return after.status === 'confession' ? 'won' : after.status === 'failed' ? 'lost' : null
  if (after.unlocked.length > before.unlocked.length) return 'clue'
  return after.stress - before.stress >= 8 ? 'stress' : 'answer'
}

const NOTES: Record<Cue, [freq: number, at: number, length: number][]> = {
  answer: [[220, 0, 0.12]],
  stress: [[98, 0, 0.16], [98, 0.24, 0.2]], // 两下心跳
  clue: [[523, 0, 0.12], [784, 0.1, 0.22]],
  won: [[392, 0, 0.18], [494, 0.14, 0.18], [587, 0.28, 0.4]],
  lost: [[294, 0, 0.25], [220, 0.22, 0.5]],
}

let ctx: AudioContext | undefined
export function play(name: Cue) {
  try {
    ctx ??= new AudioContext()
    if (ctx.state === 'suspended') void ctx.resume().catch(() => {})
    for (const [freq, at, length] of NOTES[name]) {
      const t = ctx.currentTime + at
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'triangle'
      osc.frequency.value = freq
      gain.gain.setValueAtTime(0.0001, t)
      gain.gain.exponentialRampToValueAtTime(0.13, t + 0.015)
      gain.gain.exponentialRampToValueAtTime(0.0001, t + length)
      osc.connect(gain).connect(ctx.destination)
      osc.start(t)
      osc.stop(t + length + 0.02)
    }
  } catch {
    // 放不出声音也能玩
  }
}
