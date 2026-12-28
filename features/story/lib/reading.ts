// 读故事时的设置和读到哪了，只留在这台设备上。
export const SIZES = [17, 19, 21, 24] as const
export const LINES = [1.7, 1.95, 2.2] as const
export const PAPERS = { night: '夜里', paper: '纸', dusk: '暖灯' } as const
export type Paper = keyof typeof PAPERS

export interface Reading {
  size: number // SIZES 里第几个
  line: number // LINES 里第几个
  paper: Paper
}

export const DEFAULT_READING: Reading = { size: 1, line: 1, paper: 'night' }

export function parseReading(v: unknown): Reading {
  const r = (v ?? {}) as Partial<Reading>
  const pick = (n: unknown, max: number, usual: number) => (Number.isInteger(n) && (n as number) >= 0 && (n as number) < max ? (n as number) : usual)
  return {
    size: pick(r.size, SIZES.length, DEFAULT_READING.size),
    line: pick(r.line, LINES.length, DEFAULT_READING.line),
    paper: r.paper && Object.hasOwn(PAPERS, r.paper) ? r.paper : DEFAULT_READING.paper,
  }
}

export interface Place {
  day: number
  part: number // 这一章读到第几段
}

/** 上次读到的地方。那一章没了（故事被清过）就从头。 */
export function placeIn(days: number[], saved: unknown): Place {
  const p = saved as Place | undefined
  if (p && days.includes(p.day)) return { day: p.day, part: Number.isInteger(p.part) && p.part > 0 ? p.part : 0 }
  return { day: days[0] ?? 0, part: 0 }
}

/** 网址 #read 或 #read-5。不是读书就是 null，没写第几章是 0。 */
export function readHash(hash: string): number | null {
  const m = /^#read(?:-(\d+))?$/.exec(hash)
  return m ? Number(m[1] ?? 0) : null
}
