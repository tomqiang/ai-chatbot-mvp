import type { SaveRequest } from './schema'

// Records saved on this device while offline. One that the server will never
// take is set aside, where the person can read it, try again or delete it.
export const outboxPrefix = (owner: string) => 'wk-outbox:' + owner + ':'
export const refusedPrefix = (owner: string) => 'wk-outbox-dead:' + owner + ':'

// A signed-out session, a switched account, a timeout or a rate limit passes. The record itself is fine.
const PASSING = new Set([401, 403, 408, 409, 425, 429])

export function isRefused(status: number): boolean {
  return status >= 400 && status < 500 && !PASSING.has(status)
}

// What a stored record says, in one line. The data may be damaged, so nothing here is trusted.
export function describeStored(raw: string): string {
  try {
    const data = JSON.parse(raw) as Partial<SaveRequest>
    const what =
      String(data.raw ?? '').trim() ||
      (Array.isArray(data.entries) ? data.entries : [])
        .map((e) => (e.sport === 'gym' ? e.gym?.exercise : e.sport === 'golf' ? '高尔夫' : e.sport === 'climb' ? '抱石' : e.sport === 'ski' ? '滑雪' : ''))
        .filter(Boolean)
        .join('、')
    return [data.date, what].filter(Boolean).join(' ') || '内容读不出来'
  } catch {
    return '内容读不出来'
  }
}
