import type { Diary } from './journey'

export type DayRow = Diary['days'][number]

/** 一个月的格子，周一开头，前后补空。 */
export function monthCells(month: string): (string | null)[] {
  const [y, m] = month.split('-').map(Number)
  const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate()
  const cells: (string | null)[] = [...Array(lead).fill(null), ...Array.from({ length: count }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)]
  while (cells.length % 7) cells.push(null)
  return cells
}

export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7)
}

/** 有内容的月份，从早到晚。上一个月、下一个月只在这些里跳，不用一格一格翻空月份。 */
export function monthsWith(days: DayRow[], today: string): string[] {
  return [...new Set([...days.map((d) => d.date.slice(0, 7)), today.slice(0, 7)])].sort()
}

/** 搜标题、随记和日期（12-20、12月20日都行），最新在前。 */
export function searchDays(days: DayRow[], text: string): DayRow[] {
  const q = text.trim().toLowerCase()
  if (!q) return []
  const cn = /^(?:(\d{4})\s*年\s*)?(\d{1,2})\s*月\s*(?:(\d{1,2})\s*日?)?$/.exec(q)
  const part = cn ? `${cn[1] ? cn[1] + '-' : ''}${cn[2].padStart(2, '0')}-${cn[3] ? cn[3].padStart(2, '0') : ''}` : q
  return days.filter((d) => (cn ? (cn[1] ? d.date : d.date.slice(5)).startsWith(part) : `${d.date} ${d.title ?? ''} ${d.moment ?? ''}`.toLowerCase().includes(part))).reverse()
}

/** 搜到的那句，前后留一点。 */
export function excerpt(text: string, q: string, around = 14): string {
  const flat = text.replace(/\s+/g, ' ')
  const at = flat.toLowerCase().indexOf(q.trim().toLowerCase())
  if (at < 0) return flat.slice(0, around * 2) + (flat.length > around * 2 ? '…' : '')
  const from = Math.max(0, at - around)
  const to = Math.min(flat.length, at + q.trim().length + around)
  return (from ? '…' : '') + flat.slice(from, to) + (to < flat.length ? '…' : '')
}
