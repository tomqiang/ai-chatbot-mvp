import { APPS, type AppId } from '@/shared/apps'

// 首页怎么摆。每个账号一份，存在服务器上，所以换设备也一样。
// 只动数据，页面、接口和测试共用。
export const SECTIONS = {
  today: '今天做什么',
  resume: '继续上次',
  favorites: '常用',
  recent: '最近开过',
  all: '全部应用',
} as const
export type SectionId = keyof typeof SECTIONS

export const THEMES = { night: '夜色', dusk: '晚霞', pine: '松林', plain: '纯黑' } as const
export type ThemeId = keyof typeof THEMES

export interface HomePrefs {
  favorites: AppId[]
  order: SectionId[]
  hidden: SectionId[]
  compact: boolean
  theme: ThemeId
}

export const MAX_FAVORITES = 8
const ORDER = Object.keys(SECTIONS) as SectionId[]

export const DEFAULT_PREFS: HomePrefs = {
  favorites: ['workout', 'golf', 'ski', 'japanese', 'story', 'cottage', 'adventure', 'maze'],
  order: ORDER,
  hidden: [],
  compact: false,
  theme: 'night',
}

/** 「全部应用」不能藏，不然有的 app 就找不到了。 */
export const canHide = (id: SectionId) => id !== 'all'

/** 存过的东西可能来自旧版本：下架的 app、没听过的版块都跳过，少的补上。 */
export function parsePrefs(v: unknown): HomePrefs {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return DEFAULT_PREFS
  const p = v as Record<string, unknown>
  const known = <T extends string>(list: unknown, all: readonly T[]): T[] | undefined =>
    Array.isArray(list) ? [...new Set(list.filter((x): x is T => all.includes(x as T)))] : undefined
  const order = known(p.order, ORDER) ?? []
  return {
    favorites: (known(p.favorites, APPS.map((a) => a.id)) ?? DEFAULT_PREFS.favorites).slice(0, MAX_FAVORITES),
    order: [...order, ...ORDER.filter((id) => !order.includes(id))],
    hidden: (known(p.hidden, ORDER) ?? []).filter(canHide),
    compact: p.compact === true,
    theme: typeof p.theme === 'string' && Object.hasOwn(THEMES, p.theme) ? (p.theme as ThemeId) : DEFAULT_PREFS.theme,
  }
}

// 只提交用户刚改过的项。数组（例如图标顺序）作为一个整体。
const fields = Object.keys(DEFAULT_PREFS) as (keyof HomePrefs)[]

export function homeChanges(before: HomePrefs, after: HomePrefs): Partial<HomePrefs> {
  return Object.fromEntries(fields.filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k])).map((k) => [k, after[k]]))
}

export function parseChanges(value: unknown): Partial<HomePrefs> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return
  const parsed = parsePrefs(value)
  const keys = Object.keys(value) as (keyof HomePrefs)[]
  if (!keys.length || keys.some((k) => !fields.includes(k) || JSON.stringify(parsed[k]) !== JSON.stringify((value as Partial<HomePrefs>)[k]))) return
  return Object.fromEntries(keys.map((k) => [k, parsed[k]]))
}

/** 每一项是什么时候改的（毫秒）。没网时改的可能过几天才送到，靠它分清新旧。 */
export type Times = Partial<Record<keyof HomePrefs, number>>

export function parseTimes(v: unknown): Times {
  if (!v || typeof v !== 'object') return {}
  const at = v as Times
  return Object.fromEntries(fields.filter((k) => Number.isFinite(at[k]) && at[k]! >= 0).map((k) => [k, at[k]]))
}

const SKEW_MS = 60_000

/**
 * 把设备上记的时间换成服务器的。差一分钟以内当作网慢，不动；差得多就是那台设备的钟不准，按差值挪。
 * 没带时间的（更新前就开着的页面）当作刚改的。不会晚于现在。
 */
export function serverTimes(changes: Partial<HomePrefs>, at: unknown, deviceNow: unknown, now: number): Times {
  const off = typeof deviceNow === 'number' && Number.isFinite(deviceNow) ? now - deviceNow : 0
  const shift = Math.abs(off) > SKEW_MS ? off : 0
  const times = parseTimes(at)
  const fix = (t = now) => (t === 0 ? 0 : Math.min(now, Math.max(0, t + shift))) // 0：不知道什么时候改的
  return Object.fromEntries((Object.keys(changes) as (keyof HomePrefs)[]).map((k) => [k, fix(times[k])]))
}

/** 存着的和刚送来的，每一项留改得晚的那个。 */
export function mergeHome(stored: unknown, changes: Partial<HomePrefs>, at: Times): HomePrefs & { at: Times } {
  const old = parseTimes((stored as { at?: unknown } | null)?.at)
  const newer = (Object.keys(changes) as (keyof HomePrefs)[]).filter((k) => (at[k] ?? 0) >= (old[k] ?? 0))
  const pick = <T extends object>(from: T) => Object.fromEntries(newer.map((k) => [k, from[k as keyof T]]))
  return { ...parsePrefs(stored), ...pick(changes), at: { ...old, ...pick(at) } }
}

/** 还没存到服务器的改动。 */
export interface Pending {
  prefs: Partial<HomePrefs>
  at: Times
}

/** 改一下：跟眼前最新的样子比，只记真的变了的项。没变就返回 undefined。恢复默认算每一项都改了。 */
export function editHome(latest: HomePrefs, pending: Pending | undefined, part: Partial<HomePrefs>, now: number, reset = false): Pending | undefined {
  const delta = reset ? DEFAULT_PREFS : homeChanges(latest, { ...latest, ...part })
  const keys = Object.keys(delta)
  if (!keys.length) return
  return { prefs: { ...pending?.prefs, ...delta }, at: { ...pending?.at, ...Object.fromEntries(keys.map((k) => [k, now])) } }
}

/** 送出去的已经存好，剩下的是送的途中又改的。 */
export function unsent(pending: Pending, sent: Pending): Pending | undefined {
  const keys = (Object.keys(pending.prefs) as (keyof HomePrefs)[]).filter((k) => pending.prefs[k] !== sent.prefs[k] || pending.at[k] !== sent.at[k])
  if (!keys.length) return
  return { prefs: Object.fromEntries(keys.map((k) => [k, pending.prefs[k]])), at: Object.fromEntries(keys.map((k) => [k, pending.at[k]])) }
}

/** 留在本机没送出去的。更新前留下的没有时间，算最早的，不盖任何有时间的；那时留下的「恢复默认」不再送。 */
export function parsePending(v: unknown): Pending | undefined {
  const stored = v as { prefs?: unknown; at?: unknown } | null | undefined
  const prefs = parseChanges(stored?.prefs)
  if (!prefs) return
  const at = parseTimes(stored?.at)
  return { prefs, at: Object.fromEntries(Object.keys(prefs).map((k) => [k, at[k as keyof HomePrefs] ?? 0])) }
}

export function moved<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list
  const next = [...list]
  next.splice(to, 0, ...next.splice(from, 1))
  return next
}

export function toggled<T>(list: T[], item: T): T[] {
  return list.includes(item) ? list.filter((x) => x !== item) : [...list, item]
}

/** 几点说什么。 */
export function greeting(hour: number): string {
  if (hour < 5) return '夜深了'
  if (hour < 11) return '早上好'
  if (hour < 13) return '中午好'
  if (hour < 18) return '下午好'
  return '晚上好'
}

export interface Clock {
  hello: string
  date: string
}

/** zone 不写就用这台设备自己的时区。 */
export function clockAt(now: Date, zone?: string): Clock {
  const part = (options: Intl.DateTimeFormatOptions, locale = 'zh-CN') => new Intl.DateTimeFormat(locale, { ...options, timeZone: zone }).format(now)
  return {
    hello: greeting(Number(part({ hour: '2-digit', hourCycle: 'h23' }, 'en-US'))),
    date: `${part({ month: 'long', day: 'numeric' })} ${part({ weekday: 'long' })}`,
  }
}

/** Google 账号上的名字，只叫名。 */
export function firstName(name: unknown): string {
  return typeof name === 'string' ? (name.trim().split(/\s+/)[0] ?? '').slice(0, 16) : ''
}
