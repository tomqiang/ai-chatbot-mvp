import type { Draft, Entry } from './schema'

// The cards waiting to be confirmed on 今天. They are kept on this device until
// they are saved or discarded, so a refresh does not lose them. Pictures are
// too big for local storage and stay in memory only.
export interface Pending {
  id: string // the delivery id: saving the same cards twice keeps one copy
  drafts: Draft[]
  date: string
  raw: string
  typed: string // what was in the text box, put back when the cards are discarded
  source: Entry['source']
  unparsed: string | null
  images: string[] // the pictures that were read; route photos are kept with their climbing entry
  touched: boolean // something was filled in or changed by hand
}

const VERSION = 1
const KEEP_MS = 3 * 24 * 60 * 60 * 1000
const key = (owner: string) => 'wk-pending:' + owner

export function packPending(pending: Pending, now = Date.now()): string {
  return JSON.stringify({ v: VERSION, at: now, hadImages: pending.images.length > 0, pending: { ...pending, images: [] } })
}

export function unpackPending(raw: string | null, now = Date.now()): { pending: Pending; lostImages: boolean } | null {
  try {
    const box = JSON.parse(raw ?? 'null')
    // A timestamp in the future (clock moved, or damaged data) must not keep
    // the cards alive forever; a few minutes of clock skew is fine.
    if (box?.v !== VERSION || typeof box.at !== 'number' || box.at > now + 5 * 60_000 || !(now - box.at < KEEP_MS)) return null
    const p = box.pending as Pending
    const ok = (d: Draft) =>
      typeof d.key === 'string' &&
      ((d.sport === 'gym' && Array.isArray(d.gym?.sets)) || (d.sport === 'golf' && typeof d.golf?.mode === 'string') || (d.sport === 'climb' && Array.isArray(d.climb?.problems)) ||
        (d.sport === 'ski' && typeof d.ski?.levels === 'object'))
    if (typeof p.id !== 'string' || !p.id || typeof p.date !== 'string' || !Array.isArray(p.drafts) || !p.drafts.length || !p.drafts.every(ok)) return null
    return { pending: p, lostImages: Boolean(box.hadImages) && p.drafts.some((d) => d.sport === 'climb' && d.imageIndex != null) }
  } catch {
    return null
  }
}

export function loadPending(owner: string) {
  try {
    return unpackPending(localStorage.getItem(key(owner)))
  } catch {
    return null
  }
}

export function storePending(owner: string, pending: Pending | null) {
  try {
    if (pending) localStorage.setItem(key(owner), packPending(pending))
    else localStorage.removeItem(key(owner))
  } catch {
    // Storage can be full or switched off. The cards are still on screen.
  }
}
