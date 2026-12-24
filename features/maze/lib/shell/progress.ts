// 成绩和设置：先存在这台设备上，登录的账号里也存一份，两边取更好的。

export interface Score {
  stars: number // 0 到 3
  steps: number // 最少几步
}
export type Scores = Record<string, Score>

export interface Settings {
  sound: boolean
  swapPads: boolean
  dark: boolean // 两台设备玩时，只看得清自己灯照到的地方
}

export interface Store {
  load(): { scores?: Scores; settings?: Partial<Settings> } | null
  save(data: { scores: Scores; settings: Settings }): void
  push?(key: string, score: Score): void // 存到账号
}

export function better(a: Score | undefined, b: Score): Score {
  if (!a) return b
  return { stars: Math.max(a.stars, b.stars), steps: Math.min(a.steps, b.steps) }
}

export class Progress {
  scores: Scores = {}
  settings: Settings = { sound: true, swapPads: false, dark: true }
  private store: Store

  constructor(store: Store) {
    this.store = store
    const old = store.load()
    if (old?.scores && typeof old.scores === 'object') this.merge(old.scores)
    if (old?.settings) Object.assign(this.settings, old.settings)
  }

  merge(scores: Scores) {
    for (const [k, s] of Object.entries(scores)) {
      if (s && Number.isFinite(s.stars) && Number.isFinite(s.steps)) this.scores[k] = better(this.scores[k], s)
    }
  }

  record(key: string, score: Score) {
    this.scores[key] = better(this.scores[key], score)
    this.keep()
    this.store.push?.(key, score)
  }

  keep() {
    this.store.save({ scores: this.scores, settings: this.settings })
  }
}
