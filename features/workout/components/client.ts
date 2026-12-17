'use client'

import type { Draft, Entry, EntryBody, GoalInput, ParseResponse, SaveRequest, Settings, WeightUnit } from '../lib/schema'
import type { RecordHit, RecordMap } from '../lib/records'
import type { Stats } from '../lib/stats'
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

export async function call<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response
  try {
    res = await fetch(url, { ...init, headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) } })
  } catch {
    throw new ApiError('网络连不上，稍后再试。', 0)
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    if (res.status === 401) {
      window.location.href = `/login?callbackUrl=${encodeURIComponent(window.location.pathname)}`
    }
    throw new ApiError(data?.error || `出错了（${res.status}）`, res.status, Boolean(data?.manual))
  }
  return data as T
}

export const api = {
  parse: (text: string, images: string[]) =>
    call<ParseResponse>('/api/workout/parse', { method: 'POST', body: JSON.stringify({ text, images }) }),
  list: (from: string, to: string) => call<{ entries: Entry[]; older: string | null; records: RecordMap }>(`/api/workout/entries?from=${from}&to=${to}`),
  save: (body: SaveRequest) =>
    call<{ entries: Entry[]; records: RecordMap; photoError?: string | null; goalHits?: string[] }>('/api/workout/entries', { method: 'POST', body: JSON.stringify(body) }),
  update: (id: string, date: string, entry: EntryBody) =>
    call<{ entry: Entry; records: RecordHit[] }>(`/api/workout/entries/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify({ date, entry }) }),
  remove: (id: string) => call<{ ok: true }>(`/api/workout/entries/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  stats: (q: { sport: string; from: string; to: string; today: string; item?: string | null }) => {
    const p = new URLSearchParams({ sport: q.sport, from: q.from, to: q.to, today: q.today })
    if (q.item) p.set('item', q.item)
    return call<Stats>(`/api/workout/stats?${p}`)
  },
  calendar: (from: string, to: string) => call<{ days: CalendarDay[] }>(`/api/workout/calendar?from=${from}&to=${to}`),
  summary: (week: string, refresh = false) =>
    call<{ week: string; text: string | null; entries: number; createdAt: string | null }>(
      `/api/workout/summary?week=${week}`,
      refresh ? { method: 'POST' } : undefined
    ),
  analysis: (id: string, refresh = false) =>
    call<{ text: string; facts: string; createdAt: string; cached: boolean }>(
      `/api/workout/analysis/${encodeURIComponent(id)}${refresh ? '?refresh=1' : ''}`,
      { method: 'POST' }
    ),
  gymChart: (image: string) =>
    call<{ name: string | null; circuits: Settings['gyms'][number]['circuits'] }>('/api/workout/gym-chart', { method: 'POST', body: JSON.stringify({ image }) }),
  next: (exercise: string, today: string, unit?: WeightUnit) =>
    call<NextPlan>(`/api/workout/next?${new URLSearchParams(unit ? { exercise, today, unit } : { exercise, today })}`),
  goals: (today: string) => call<{ goals: GoalProgress[]; hits: string[] }>(`/api/workout/goals?today=${today}`),
  addGoal: (goal: GoalInput, today: string) =>
    call<{ goals: GoalProgress[] }>('/api/workout/goals', { method: 'POST', body: JSON.stringify({ goal, today }) }),
  removeGoal: (id: string, today: string) =>
    call<{ goals: GoalProgress[] }>(`/api/workout/goals?${new URLSearchParams({ id, today })}`, { method: 'DELETE' }),
  settings: () => call<Settings & { owner: string }>('/api/workout/settings'),
  saveSettings: (s: Settings) => call<Settings>('/api/workout/settings', { method: 'PUT', body: JSON.stringify(s) }),
}

// Strip the editor-only fields from a draft before saving it.
export function draftBody(draft: Draft): EntryBody {
  const { key: _key, unknownExercise: _u, clubMissing: _c, resolution: _r, imageIndex: _i, ...body } = draft
  return body as EntryBody
}

export function entryToDraft(entry: Entry): Draft {
  const { id, date: _d, createdAt: _c, updatedAt: _u, raw: _r, source: _s, ...body } = entry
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
