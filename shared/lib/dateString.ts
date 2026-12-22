import { z } from 'zod'

// YYYY-MM-DD 且是真实存在的日期（2026-02-31 这种格式对、日期假的要拦下，
// 否则索引、日历、统计会各算各的）。
export function isRealDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return false
  const [, y, m, d] = match.map(Number)
  const date = new Date(Date.UTC(y, m - 1, d))
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d
}

export const DateString = z.string().refine(isRealDate, '日期不对')
