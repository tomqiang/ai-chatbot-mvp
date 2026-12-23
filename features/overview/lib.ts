import type { AppId } from '@/shared/apps'
import type { AppUsage } from '@/shared/lib/aiUsage'

// 总览页一行的数据：app 本身 + 用量 + 最近更新。服务端组好传给客户端排序展示。
export interface OverviewRow {
  id: AppId
  name: string
  shortName: string
  href: string
  gradient: string
  group: string
  needsKeyboard: boolean
  usage: AppUsage | null
  latestUpdate: { date: string; title: string } | null
}

export type WindowKey = 'today' | 'last7' | 'last30'
export const WINDOWS: { key: WindowKey; label: string }[] = [
  { key: 'today', label: '今天' },
  { key: 'last7', label: '7 天' },
  { key: 'last30', label: '30 天' },
]

export type SortKey = 'recent' | 'opens' | 'cost' | 'updated' | 'name'

export function sortRows(rows: OverviewRow[], sort: SortKey, window: WindowKey): OverviewRow[] {
  const by = {
    recent: (r: OverviewRow) => r.usage?.lastUsedAt ?? 0,
    opens: (r: OverviewRow) => r.usage?.[window].opens ?? 0,
    cost: (r: OverviewRow) => r.usage?.[window].costUsd ?? 0,
    updated: (r: OverviewRow) => (r.latestUpdate ? Date.parse(r.latestUpdate.date) : 0),
  }
  if (sort === 'name') return [...rows].sort((a, b) => a.name.localeCompare(b.name, 'zh'))
  return [...rows].sort((a, b) => by[sort](b) - by[sort](a) || a.name.localeCompare(b.name, 'zh'))
}

export function formatCost(usd: number): string {
  if (usd <= 0) return '$0'
  if (usd < 0.01) return '$' + usd.toFixed(4)
  if (usd < 1) return '$' + usd.toFixed(3)
  return '$' + usd.toFixed(2)
}

export function formatTokens(n: number): string {
  if (n < 1000) return String(n)
  if (n < 1_000_000) return (n / 1000).toFixed(n < 10_000 ? 1 : 0) + 'k'
  return (n / 1_000_000).toFixed(2) + 'M'
}

// 最后使用时间的说法。now 可注入方便测试。
export function formatLastUsed(ts: number | null, now = Date.now()): string {
  if (!ts) return '尚无记录'
  const diff = now - ts
  if (diff < 60_000) return '刚刚'
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`
  const day = (t: number) =>
    new Date(t).toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' })
  const time = new Date(ts).toLocaleTimeString('zh-CN', {
    timeZone: 'America/Los_Angeles',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
  if (day(ts) === day(now)) return `今天 ${time}`
  // 按洛杉矶日历日算差几天：夏令时切换那天只有 23 小时，
  // 用 now-86400000 找「昨天」会在那天凌晨算错。
  const dayNumber = (t: number) => {
    const [y, m, d] = day(t).split('-').map(Number)
    return Date.UTC(y, m - 1, d) / 86_400_000
  }
  const days = dayNumber(now) - dayNumber(ts)
  if (days === 1) return `昨天 ${time}`
  if (days < 30) return `${days} 天前`
  return day(ts)
}

export function isStale(ts: number | null, now = Date.now()): boolean {
  return !ts || now - ts > 14 * 86_400_000
}
