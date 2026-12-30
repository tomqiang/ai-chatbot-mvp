// 各区每天的营业时间，照雪场官网「Calendar & Hours」日历逐天抄下来的。
// 官网的日历是网页脚本加载的，服务器读不到，所以存成表；雪场改了时间要再抄一次。
// 读取日期见 HOURS_READ_ON。官网上明显的笔误（比如「9 AM - 9 AM」配夜场图标）按夜场 21:00 记。

export const HOURS_READ_ON = '2026-12-29'

export type AreaId = 'west' | 'central' | 'silverfir' | 'east' | 'alpental'
export type Window = [string, string] // ['09:00', '21:00']

const W9_16: Window = ['09:00', '16:00']
const W9_17: Window = ['09:00', '17:00']
const W9_21: Window = ['09:00', '21:00']
const W13_21: Window = ['13:00', '21:00']
const W9_1530: Window = ['09:00', '15:30']

function weekdayOf(y: number, m: number, d: number): number {
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay() // 0=周日
}

const inList = (d: number, list: number[]) => list.includes(d)

type Rule = (y: number, m: number, d: number, w: number) => Window | null

const RULES: Record<AreaId, Rule> = {
  west: (y, m, d, w) => {
    if (y === 2026 && m === 12) {
      if (d === 20 || d === 22 || d === 23) return W9_16
      if (d >= 25 && d <= 27) return W9_21
      if (d === 28 || d === 29) return W9_17
      if (d === 30 || d === 31) return W9_21 // 12-28 官网改成全天开（原来 13-21）
      return null
    }
    if (m === 1 || m === 2) {
      if (m === 1 && d <= 3) return W9_21
      if ((m === 1 && d === 18) || (m === 2 && d === 15)) return W9_21
      if (w === 1 || w === 2) return null
      if (w >= 3 && w <= 5) return W13_21
      return W9_21
    }
    if (m === 3) {
      if (d === 5) return W13_21
      if (d === 6) return W9_21
      if (inList(d, [7, 13, 14, 20, 21, 27, 28])) return W9_17
      return null
    }
    if (m === 4) return inList(d, [3, 4, 7, 8, 9, 10, 11, 17, 18, 24, 25]) ? W9_17 : null
    return null
  },
  alpental: (y, m, d, w) => {
    if (y === 2026 && m === 12) return d >= 25 ? W9_16 : null
    if (m === 1 && d <= 3) return W9_16
    if (m === 1 || m === 2) return w >= 4 && w <= 6 ? W9_21 : W9_17
    if (m === 3) {
      if (inList(d, [4, 5, 6])) return W9_21
      if (inList(d, [8, 15, 16, 22, 23, 24, 29, 30, 31])) return null
      return W9_17
    }
    if (m === 4) return inList(d, [2, 3, 4, 9, 10, 11, 17, 18, 24, 25]) ? W9_17 : null
    return null // 5 月 1、2 日官网写「TBD」
  },
  central: (y, m, d, w) => {
    if (y === 2026 && m === 12) {
      if (d >= 22 && d <= 27) return W9_16
      if (d >= 28) return W9_21
      return null
    }
    if (m === 1 || m === 2) {
      if (m === 1 && d === 25) return W9_17 // 官网写 9-5，但画了夜场图标
      return w === 2 ? W9_17 : W9_21
    }
    if (m === 3) return inList(d, [1, 3, 4, 5, 6, 10, 11, 12, 13, 19, 20]) ? W9_21 : W9_17
    if (m === 4) return d <= 4 ? W9_17 : null
    return null
  },
  silverfir: (y, m, d, w) => {
    if (y === 2026 && m === 12) {
      if (d >= 23 && d <= 27) return W9_16
      if (d === 28 || d === 29) return W9_21
      if (d === 30 || d === 31) return W9_17
      return null
    }
    if (m === 1 && d <= 5) return W9_17
    if (m === 1 || m === 2) return w === 1 || w === 2 ? W9_17 : W9_21
    if (m === 3) {
      if (inList(d, [3, 4, 5, 6, 10, 11, 12, 13, 19, 20])) return W9_21
      if (inList(d, [22, 23, 29, 30])) return null
      return W9_17
    }
    if (m === 4) return d <= 4 || d === 10 || d === 11 ? W9_17 : null
    return null
  },
  east: (y, m, d, w) => {
    if (y === 2026 && m === 12) return d === 26 || d === 27 ? W9_1530 : null
    if (m === 1) {
      if (inList(d, [1, 2, 3, 8, 9, 10, 15, 16, 17, 18, 22, 23, 24])) return W9_1530
      if (d >= 29) return W9_16
      return null
    }
    if (m === 2) return w === 5 || w === 6 || w === 0 || d === 15 ? W9_16 : null
    if (m === 3) return inList(d, [5, 6, 7, 13, 14, 20, 21, 27, 28]) ? W9_16 : null
    if (m === 4) return d === 3 || d === 4 ? W9_16 : null
    return null
  },
}

/** 某区某天的营业时间；不开就是 null。日历以外的日子（5 月以后、12 月开季前）都算不开。 */
export function officialHours(area: AreaId, date: string): Window | null {
  const [y, m, d] = date.split('-').map(Number)
  if (date < '2026-12-01' || date > '2027-05-31') return null
  return RULES[area](y, m, d, weekdayOf(y, m, d))
}
