import type { ClubTrend, Detail, Page } from './details'

// 手表记录读到哪一步了。只管状态，不碰页面，方便测试。
export type Problem = 'offline' | 'timeout' | 'login' | 'server'
export type Reading = {
  busy: boolean
  /** 第一次就读得久，才说在读。 */
  slow: boolean
  page?: Page
  /** 上次读成的时间，毫秒。 */
  at?: number
  problem?: Problem
}
export const nothing: Reading = { busy: false, slow: false }

export const started = (r: Reading): Reading => ({ ...r, busy: true, slow: false })
export const waited = (r: Reading): Reading => (r.busy ? { ...r, slow: true } : r)
export const loaded = (r: Reading, page: Page, at: number): Reading => ({ busy: false, slow: false, page: r.page ? merge(r.page, page) : page, at })
export const extended = (r: Reading, page: Page): Reading => (r.page
  ? { ...r, busy: false, slow: false, problem: undefined, page: { ...page, clubs: r.page.clubs, sessions: [...r.page.sessions, ...page.sessions.filter((x) => !r.page!.sessions.some((o) => o.id === x.id))] } }
  : r)
/** 登录失效或换了账号：屏幕上可能是别人的，先收起来。别的失败留着上次读到的。 */
export const failed = (r: Reading, problem: Problem): Reading =>
  problem === 'login' ? { busy: false, slow: false, problem } : { ...r, busy: false, slow: false, problem }
export const dropped = (r: Reading, id: string): Reading => (r.page
  ? { ...r, page: { ...r.page, total: Math.max(0, r.page.total - 1), sessions: r.page.sessions.filter((x) => x.id !== id),
      clubs: r.page.clubs?.map((c) => ({ ...c, points: c.points.filter((p) => p.id !== id) })).filter((c) => c.points.length) } }
  : r)

/** 重新读了第一页：翻出来的旧场次留着，不要一刷新就收回去。 */
function merge(old: Page, fresh: Page): Page {
  const end = fresh.sessions.at(-1)
  if (!fresh.next || !end) return fresh
  const rest = old.sessions.filter((x) => x.started < end.started)
  if (!rest.length || !fresh.sessions.some((x) => old.sessions.some((o) => o.id === x.id))) return fresh
  return { ...fresh, sessions: [...fresh.sessions, ...rest], older: old.older, next: old.next }
}

export function problemOf(error: unknown, online = true): Problem {
  if (error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError')) return 'timeout'
  // fetch 连不上时抛 TypeError
  return !online || error instanceof TypeError ? 'offline' : 'server'
}
export const problemWords: Record<Problem, string> = {
  offline: '没连上网',
  timeout: '网站很久没回应',
  login: '登录已失效',
  server: '网站暂时读不出来',
}
/** 失败时写在上面的那句。at 是「14:05」这样的时间。 */
export const failedWords = (r: Reading, at: string) =>
  r.problem === undefined ? '' : problemWords[r.problem] + (r.problem === 'login' ? '，重新登录后再看手表记录。' : r.page ? `，下面是 ${at} 读到的。` : '，手表记录没有丢。')

/** 走势先看哪支杆：场数最多的。只有一场也先给出来，但说清要再打一场。 */
export const clubOf = (clubs: ClubTrend[] | undefined, picked: string | null) => clubs?.find((c) => c.club === picked) ?? clubs?.[0]
export const comparable = (page: Page): Detail[] => [...page.sessions, ...page.older]
