'use client'

import type { Draft, Entry, EntryBody, GoalInput, ParseResponse, SaveRequest, Settings, WeightUnit } from '../lib/schema'
import type { RecordHit, RecordMap } from '../lib/records'
import type { Stats } from '../lib/stats'
import { localDay } from '../lib/dates'
import type { CalendarDay } from '../lib/calendar'
import type { NextPlan } from '../lib/next'
import type { GoalProgress } from '../lib/goals'

// Small fetch helpers for the workout pages. Every error comes back as a
// readable Chinese message.

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly manual = false) {
    super(message)
  }
}

// What each page last read, kept in memory while the app is open, so going
// back to a tab shows it at once and refreshes it quietly. Only in this tab's
// memory: nothing is written to the phone. Any change clears it.
let account = ''
let memo = new Map<string, unknown>()

function invalidate() {
  // In-flight reads retain the old map and cannot refill the new one.
  memo = new Map()
}

function setAccount(owner: string) {
  if (owner === account) return
  account = owner
  invalidate()
}

function leaveAccount(login: boolean) {
  setAccount('')
  document.documentElement.style.visibility = 'hidden'
  if (login) window.location.href = `/login?callbackUrl=${encodeURIComponent(window.location.pathname)}`
  else window.location.reload()
}

// POSTs that only read or ask, and change no saved data
const READ_ONLY_POST = /^\/api\/workout\/(parse|coach|gym-chart)\b/

export function peek<T>(url: string): T | undefined {
  return memo.get(url) as T | undefined
}

export async function get<T>(url: string): Promise<T> {
  const cache = memo
  const value = await call<T>(url)
  if (account && typeof window !== 'undefined') cache.set(url, value)
  return value
}

export async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const writes = Boolean(init?.method && init.method !== 'GET' && !READ_ONLY_POST.test(url))
  if (writes) invalidate()
  try {
    return await send<T>(url, init)
  } finally {
    if (writes) invalidate()
  }
}

async function send<T>(url: string, init?: RequestInit): Promise<T> {
  const owner = account
  let res: Response
  try {
    const headers = new Headers(init?.headers)
    headers.set('content-type', 'application/json')
    if (owner) headers.set('x-workout-owner', owner)
    res = await fetch(url, { ...init, headers, cache: 'no-store' })
  } catch {
    throw new ApiError('网络连不上，稍后再试。', 0)
  }
  const data = await res.json().catch(() => ({}))
  if (owner !== account && owner) throw new ApiError('账号已切换。', 409)
  if (!res.ok) {
    if (res.status === 401 || (res.status === 409 && data.accountChanged)) leaveAccount(res.status === 401)
    throw new ApiError(data?.error || `出错了（${res.status}）`, res.status, Boolean(data?.manual))
  }
  return data as T
}

export const urls = {
  list: (from: string, to: string) => `/api/workout/entries?from=${from}&to=${to}`,
  stats: (q: { sport: string; from: string; to: string; today: string; item?: string | null }) => {
    const p = new URLSearchParams({ sport: q.sport, from: q.from, to: q.to, today: q.today })
    if (q.item) p.set('item', q.item)
    return `/api/workout/stats?${p}`
  },
  summary: (week: string) => `/api/workout/summary?week=${week}`,
  next: (exercise: string, today: string, unit?: WeightUnit) =>
    `/api/workout/next?${new URLSearchParams(unit ? { exercise, today, unit } : { exercise, today })}`,
  goals: (today: string) => `/api/workout/goals?today=${today}`,
}

type ListResult = { entries: Entry[]; older: string | null; records: RecordMap }
type SummaryResult = { week: string; text: string | null; entries: number; createdAt: string | null }

// The last answer for a read, if this tab has one.
export const cached = {
  list: (from: string, to: string) => peek<ListResult>(urls.list(from, to)),
  stats: (q: Parameters<typeof urls.stats>[0]) => peek<Stats>(urls.stats(q)),
  summary: (week: string) => peek<SummaryResult>(urls.summary(week)),
  next: (exercise: string, today: string) => peek<NextPlan>(urls.next(exercise, today)),
  goals: (today: string) => peek<{ goals: GoalProgress[]; hits: string[] }>(urls.goals(today)),
}

export const api = {
  parse: (text: string, images: string[]) =>
    call<ParseResponse>('/api/workout/parse', { method: 'POST', body: JSON.stringify({ text, images, today: localDay() }) }),
  list: (from: string, to: string) => get<ListResult>(urls.list(from, to)),
  save: (body: SaveRequest) =>
    call<{ entries: Entry[]; records: RecordMap; photoError?: string | null; goalHits?: string[] }>('/api/workout/entries', { method: 'POST', body: JSON.stringify(body) }),
  update: (id: string, date: string, entry: EntryBody) =>
    call<{ entry: Entry; records: RecordHit[] }>(`/api/workout/entries/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify({ date, entry }) }),
  remove: (id: string) => call<{ ok: true }>(`/api/workout/entries/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  stats: (q: Parameters<typeof urls.stats>[0]) => get<Stats>(urls.stats(q)),
  calendar: (from: string, to: string) => call<{ days: CalendarDay[] }>(`/api/workout/calendar?from=${from}&to=${to}`),
  summary: (week: string, refresh = false) =>
    refresh ? call<SummaryResult>(urls.summary(week), { method: 'POST' }) : get<SummaryResult>(urls.summary(week)),
  analysis: (id: string, refresh = false) =>
    call<{ text: string; facts: string; createdAt: string; cached: boolean }>(
      `/api/workout/analysis/${encodeURIComponent(id)}${refresh ? '?refresh=1' : ''}`,
      { method: 'POST' }
    ),
  gymChart: (image: string) =>
    call<{ name: string | null; circuits: Settings['gyms'][number]['circuits'] }>('/api/workout/gym-chart', { method: 'POST', body: JSON.stringify({ image }) }),
  next: (exercise: string, today: string, unit?: WeightUnit) => get<NextPlan>(urls.next(exercise, today, unit)),
  goals: (today: string) => get<{ goals: GoalProgress[]; hits: string[] }>(urls.goals(today)),
  addGoal: (goal: GoalInput, today: string) =>
    call<{ goals: GoalProgress[] }>('/api/workout/goals', { method: 'POST', body: JSON.stringify({ goal, today }) }),
  removeGoal: (id: string, today: string) =>
    call<{ goals: GoalProgress[] }>(`/api/workout/goals?${new URLSearchParams({ id, today })}`, { method: 'DELETE' }),
  settings: async () => {
    const result = await call<Settings & { owner: string }>('/api/workout/settings')
    setAccount(result.owner)
    return result
  },
  checkAccount: async () => {
    const { owner } = await call<{ owner: string }>('/api/account/owner', { signal: AbortSignal.timeout(6000) })
    if (owner !== account) leaveAccount(false)
  },
  saveSettings: (s: Settings) => call<Settings>('/api/workout/settings', { method: 'PUT', body: JSON.stringify(s) }),
}

// Strip the editor-only fields from a draft before saving it.
export function draftBody(draft: Draft): EntryBody {
  const { key: _key, unknownExercise: _u, clubMissing: _c, resolution: _r, imageIndex: _i, skiMode: _m, ...body } = draft
  return body as EntryBody
}

export function entryToDraft(entry: Entry): Draft {
  const { id, date: _d, createdAt: _c, updatedAt: _u, raw: _r, source: _s, diary: _x, ...body } = entry
  return { ...(body as EntryBody), key: id }
}

// Shrink a photo or screenshot in the browser before upload, so it is quick to
// send and cheap for the AI to read. Long side at most 1600 px, JPEG.
export async function shrinkImage(file: File, maxSide = 1600, quality = 0.85): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    return await shrinkFrom(url, maxSide, quality)
  } finally {
    URL.revokeObjectURL(url)
  }
}

// A smaller copy of an already-shrunk picture, for keeping with an entry.
export function shrinkForStorage(dataUrl: string, maxSide = 1200, quality = 0.8): Promise<string> {
  return shrinkFrom(dataUrl, maxSide, quality)
}

async function shrinkFrom(src: string, maxSide: number, quality: number): Promise<string> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image()
    el.onload = () => resolve(el)
    el.onerror = () => reject(new Error('这张图片打不开，换一张试试。'))
    el.src = src
  })
  const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale))
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale))
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('浏览器不支持处理图片。')
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', quality)
}
