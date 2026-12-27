// 挥杆和挥杆比：同一支杆、同一个拍摄角度才比，可能不准的不算，用中位数，带上杆数。
// 页面和服务器都用它，不碰页面。
import { median } from './format.mjs'

export const METRICS = [
  { key: 'tempo', name: '节奏', unit: ': 1', digits: 1, height: false, flat: 0.2 },
  { key: 'back', name: '上杆', unit: '秒', digits: 2, height: false, flat: 0.05 },
  { key: 'down', name: '下杆', unit: '秒', digits: 2, height: false, flat: 0.03 },
  { key: 'riseTop', name: '顶点身体升高', unit: '%', digits: 1, height: true, flat: 1 },
  { key: 'riseImpact', name: '击球附近升高', unit: '%', digits: 1, height: true, flat: 1 },
  { key: 'headTravel', name: '头最多移动', unit: '%', digits: 1, height: true, flat: 1.5 },
]
/** 升高和移动这几项，手机晃过或者人太小就不准；时间不受影响。 */
const usable = (swing, m) => Number.isFinite(swing[m.key]) && !(m.height && swing.doubt)

// side 和 dtl 是同一边，前后两个版本的写法
export const viewKey = (v) => (v === 'dtl' ? 'side' : v)
const known = (v) => v === 'face' || viewKey(v) === 'side'
export const same = (a, b) => a.club === b.club && viewKey(a.view) === viewKey(b.view) && known(a.view)

export function summary(session) {
  return Object.fromEntries(
    METRICS.map((m) => {
      const list = session.swings.filter((s) => usable(s, m)).map((s) => s[m.key])
      return [m.key, list.length ? { value: median(list), of: list.length } : null]
    })
  )
}

const by = (a, b) => b.date.localeCompare(a.date)

/** 这一次、上一次能比的、和你平时。平时是别的几次里所有挥杆的中位数，至少 5 杆才算。 */
export function compareSwing(session, sessions) {
  const others = sessions.filter((s) => s.id !== session.id && s.date <= session.date && same(s, session)).sort(by)
  const now = summary(session)
  const last = others[0] ?? null
  const was = last ? summary(last) : null
  return {
    club: session.club,
    view: viewKey(session.view),
    date: session.date,
    comparable: known(session.view),
    last: last ? { id: last.id, date: last.date } : null,
    rows: METRICS.flatMap((m) => {
      if (!now[m.key]) return []
      const pool = others.flatMap((s) => s.swings).filter((s) => usable(s, m)).map((s) => s[m.key])
      return [
        {
          ...m,
          now: now[m.key].value,
          of: now[m.key].of,
          was: was?.[m.key]?.value ?? null,
          wasOf: was?.[m.key]?.of ?? 0,
          usual: pool.length >= 5 ? median(pool) : null,
          usualOf: pool.length,
        },
      ]
    }),
  }
}

export const show = (m, v) => (v === null || v === undefined ? '没有' : `${v.toFixed(m.digits)}${m.unit === '%' ? '%' : ' ' + m.unit}`)
/** 只说变大变小，不说好坏。差得比读数的晃动还小就说差不多。 */
export function change(row) {
  if (row.was === null) return ''
  const d = row.now - row.was
  return Math.abs(d) < row.flat ? '和上次差不多' : `比上次${d > 0 ? '大' : '小'} ${Math.abs(d).toFixed(row.digits)}`
}
