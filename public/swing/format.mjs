// Words and numbers shown for a swing. No DOM in here, so tests can use it.
import { source } from './extra.mjs'
export const MOMENTS = [
  { key: 'address', name: '起杆' },
  { key: 'top', name: '顶点' },
  { key: 'impact', name: '击球附近' },
]
export const pct = (n) => (Number.isFinite(n) ? `${n >= 0.05 ? '+' : ''}${(Math.abs(n) < 0.05 ? 0 : n).toFixed(1)}%` : '—')
export const ratio = (n) => (Number.isFinite(n) ? `${n.toFixed(1)} : 1` : '—')
export const median = (xs) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2 }
export const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null)
export const localDate = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export function dayName(date, today = localDate()) {
  if (date === today) return '今天'
  const y = new Date(today + 'T12:00'); y.setDate(y.getDate() - 1)
  if (date === localDate(y)) return '昨天'
  const [yy, m, d] = date.split('-').map(Number)
  return `${yy === +today.slice(0, 4) ? '' : yy + ' 年 '}${m} 月 ${d} 日`
}

// Heights read while the phone moved, or from too far away, don't count.
export const rises = (swings) => swings.filter((w) => !w.doubt).map((w) => w.riseTop).filter(Number.isFinite)

// What "usual" means: same club, same camera side, at least three saved swings
// from other sessions. Different camera sides are never mixed.
export function usual(sessions, { id, club, view }) {
  const xs = sessions.filter((s) => s.id !== id && s.club === club && s.view === view).flatMap((s) => rises(s.swings))
  return xs.length >= 3 ? { value: median(xs), count: xs.length } : null
}

// A difference smaller than this is within what the points jitter.
const flat = (m) => Math.max(1, 2 * (m.wobble || 0))
// Something about the picture that makes the heights unreliable.
export const doubt = (m) => (m.moved ? '到顶点时脚在画面里也动了，手机可能晃了。这一杆的高度别太当真。' : m.small ? '人在画面里太小，高度不太准。下次拍近一点。' : '')

// The same club from the same side, one point per saved session, oldest first.
export function trend(sessions) {
  const last = sessions[0]
  if (!last) return null
  const points = sessions.filter((s) => s.club === last.club && s.view === last.view).slice(0, 12).reverse()
    .map((s) => ({ date: s.date, note: s.note || '', value: median(rises(s.swings)) })).filter((p) => p.value != null)
  return points.length > 1 ? { club: last.club, points } : null
}
export function sentence(m, moment, base) {
  if (!m || !Number.isFinite(m.bodyRiseTop)) return '这一杆有几帧看不清身体，算不出升高了多少。'
  if (moment === 'address') return '两条线是起杆时头和腰的高度，后面都和它比。'
  if (moment === 'impact') {
    if (!Number.isFinite(m.bodyRiseImpact)) return '击球附近看不清身体，算不出高度。'
    const d = m.bodyRiseImpact - m.bodyRiseTop
    return Math.abs(d) < flat(m) ? '击球附近和顶点差不多高。' : d > 0 ? `下杆时又升高了 ${d.toFixed(1)}%。` : `下杆时降回来 ${(-d).toFixed(1)}%。`
  }
  if (base) {
    const d = m.bodyRiseTop - base.value
    return (Math.abs(d) < flat(m) ? `和你平时的 ${pct(base.value)} 差不多。` : `你平时是 ${pct(base.value)}，这一杆${d > 0 ? '更高' : '更低'}。`) + source(m)
  }
  return Math.abs(m.bodyRiseTop) < flat(m) ? '到顶点时身体高度基本没变。' : `到顶点时，身体比起杆时${m.bodyRiseTop > 0 ? '高' : '低'}了一些。${source(m)}`
}
export const VIEWS = { face: '正面', side: '侧面', dtl: '侧面', other: '斜着', unknown: '看不出' }
export const CLUBS = ['7号铁', '一号木', '球道木', '混合杆', '4号铁', '5号铁', '6号铁', '8号铁', '9号铁', 'P杆', '挖起杆']
export const record = (s) => ({ at: +s.markers.address.toFixed(2), fixed: !!s.fixed, tempo: num(s.metrics.tempo, 2), back: num(s.metrics.backswing, 2), down: num(s.metrics.downswing, 2), riseTop: num(s.metrics.bodyRiseTop, 1), headTop: num(s.metrics.headRiseTop, 1), riseImpact: num(s.metrics.bodyRiseImpact, 1), headTravel: num(s.metrics.headTravel, 1), hipTop: num(s.metrics.hipRiseTop, 1), chestTop: num(s.metrics.chestRiseTop, 1), doubt: !!(s.metrics.moved || s.metrics.small) })
const num = (n, d) => (Number.isFinite(n) ? +n.toFixed(d) : null)
