// 球场日记里不碰页面的部分：数字、比较、地图坐标。页面、服务器和测试都用它。
import { COURSES } from './courses.mjs'
import { WORLD } from './land.mjs'

export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
export const byId = (id) => COURSES.find((c) => c.id === id) ?? null

const byName = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' })
export const today = (now = new Date()) => byName.format(now)
const utc = (date) => new Date(date + 'T00:00:00Z')
export const weekday = (date) => '日一二三四五六'[utc(date).getUTCDay()]
export const plusDays = (date, n) => new Date(utc(date).getTime() + n * 86400000).toISOString().slice(0, 10)
export const daysBetween = (a, b) => Math.round((utc(b) - utc(a)) / 86400000)
export const showDate = (date, now = today()) => `${date.slice(0, 4) === now.slice(0, 4) ? '' : date.slice(0, 4) + '年'}${+date.slice(5, 7)}月${+date.slice(8)}日`

// ---- 球场名字 ----
const plain = (s) =>
  String(s ?? '')
    .toLowerCase()
    .replace(/[（(].*?[)）]/g, ' ')
    .replace(/\b(the|at|golf|course|club|links|complex|center|centre|gc|country|municipal|memorial|public|park)\b/g, ' ')
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, ' ')
    .trim()
const NICK = { 'bill-wright': ['jefferson', 'jefferson park', 'bill wright'], tolt: ['blue heron', 'tolt'], 'green-lake': ['green lake', 'greenlake', 'green lake pitch putt'], crossroads: ['crossroads', 'crossroads par 3'], 'gold-olympic': ['gold mountain olympic', 'olympic'], 'gold-cascade': ['gold mountain cascade'], 'home-course': ['home'],
  'jackson-short': ['jackson executive', 'jackson short', 'jackson par 3', 'jackson par three'], 'bill-wright-short': ['bill wright par 3', 'bill wright executive', 'bill wright short', 'jefferson par 3', 'jefferson executive'], 'battle-creek-short': ['battle creek par 3', 'battle creek short'], 'meadow-park-williams': ['williams nine', 'williams 9', 'meadow williams nine', 'meadow williams 9'], 'cedar-irons': ['north shore', 'cedar irons'], 'high-cedars-short': ['high cedars executive', 'high cedars executive nine'], 'blue-boy-west': ['blue boy'], 'tapps-island': ['lake tapps'] }
const names = (c) => [plain(c.name), ...(NICK[c.id] ?? [])].filter(Boolean)

/** 随手写的名字对到球场表里的一个；对不上或者有两个都像就是 null。 */
export function matchCourse(text) {
  const t = plain(text)
  if (!t) return null
  const exact = COURSES.filter((c) => names(c).includes(t))
  if (exact.length === 1) return exact[0]
  const near = COURSES.filter((c) => names(c).some((n) => n.length >= 4 && t.length >= 4 && (` ${t} `.includes(` ${n} `) || ` ${n} `.includes(` ${t} `))))
  return near.length === 1 ? near[0] : null
}

export function sameCourse(text, id, name) {
  if (plain(text) && plain(text) === plain(name)) return true
  return !!id && matchCourse(text)?.id === id
}

/** 同一家的另外几个场，比如 Jackson Park 的 18 洞和 9 洞短场。 */
export const siblings = (c) => (c?.group ? COURSES.filter((x) => x.group === c.group && x.id !== c.id) : [])

export function searchCourses(text) {
  const t = text.trim().toLowerCase()
  if (!t) return COURSES
  return COURSES.filter((c) => [c.name, c.city, c.area, ...(NICK[c.id] ?? [])].join(' ').toLowerCase().includes(t))
}

// ---- 记分卡 ----
export const parOf = (course, hole) => (course?.pars?.[hole - 1] ? +course.pars[hole - 1] : course?.holes === 9 && course.par === 27 ? 3 : null)

/** 一张空的记分卡。标准杆先用上次在这里记过的，再用球场表里的，都没有就先按 4。 */
export function blankCard(course, holes, start = 1, past = []) {
  const n = holes === 9 ? 9 : 18
  return Array.from({ length: n }, (_, i) => {
    const hole = start + i
    const seen = past.find((r) => r.card?.some((h) => h.hole === hole && h.score))?.card.find((h) => h.hole === hole)
    return { hole, par: seen?.par ?? parOf(course, hole) ?? 4, score: null, putts: null, fairway: null, penalty: 0 }
  })
}

export function cardSum(card) {
  const done = card.filter((h) => h.score)
  const putted = done.filter((h) => h.putts !== null)
  const score = done.reduce((n, h) => n + h.score, 0)
  const par = done.reduce((n, h) => n + h.par, 0)
  return {
    done: done.length,
    full: card.length > 0 && done.length === card.length,
    score,
    par,
    over: score - par,
    putts: putted.length ? putted.reduce((n, h) => n + h.putts, 0) : null,
    putted: putted.length,
    penalty: done.reduce((n, h) => n + h.penalty, 0),
  }
}

// 标准杆上果岭：到果岭用的杆数不超过「标准杆减 2」。只有记了推杆才算得出来。
export const onGreen = (h) => (h.score && h.putts !== null ? h.score - h.putts <= h.par - 2 : null)

export const signed = (n) => (n > 0 ? '+' + n : n === 0 ? '平' : '−' + -n)
export const holeName = (h) => {
  if (!h.score) return ''
  if (h.score === 1) return '一杆进洞'
  const d = h.score - h.par
  return d <= -3 ? '信天翁' : d === -2 ? '老鹰' : d === -1 ? '小鸟' : d === 0 ? '帕' : d === 1 ? '柏忌' : d === 2 ? '双柏忌' : `+${d}`
}

// ---- 一场和一场比 ----
export const byDate = (a, b) => b.date.localeCompare(a.date) || String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? ''))
export const samePlace = (a, b) => (a.course ? a.course === b.course : !b.course && a.name.trim().toLowerCase() === b.name.trim().toLowerCase())
export const at = (rounds, place) => rounds.filter((r) => samePlace(place, r)).sort(byDate)

/** 这一场的标准杆：记了整张卡用卡上的，不然用球场的（18 洞的场打 9 洞没法直接比）。 */
export function roundPar(r) {
  const sum = cardSum(r.card ?? [])
  if (sum.full) return sum.par
  const c = byId(r.course)
  return c && (r.holes ?? c.holes) === c.holes ? c.par : null
}

const mean = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : null)
export const round1 = (n) => (n === null ? null : Math.round(n * 10) / 10)

export function scoresOf(rounds, holes = 18) {
  const list = rounds.filter((r) => r.score && holesOf(r) === holes).sort(byDate)
  return { count: list.length, best: list.length ? Math.min(...list.map((r) => r.score)) : null, average: round1(mean(list.map((r) => r.score))), list }
}
export const holesOf = (r) => r.holes ?? byId(r.course)?.holes ?? null

/** 和上一次在同一个球场、同样洞数比，正数是多打了。 */
export function versusLast(r, rounds) {
  const last = at(rounds, r).find((o) => o.id !== r.id && o.score && holesOf(o) === holesOf(r) && byDate(r, o) < 0)
  return r.score && last ? r.score - last.score : null
}

// ---- 值得记住的 ----
const MARKS = [100, 90, 80, 70]

/** 每一场的「第一次」和「最好」，按时间往后走一遍算出来，改了旧的也跟着变。 */
export function milestones(rounds) {
  const out = new Map()
  const places = new Set()
  const best = new Map() // 'all18' / 球场+洞数 -> 最好成绩
  const once = new Set()
  let count = 0
  for (const r of [...rounds].sort(byDate).reverse()) {
    const tags = []
    const first = (key, text) => {
      if (!once.has(key)) {
        once.add(key)
        tags.push(text)
      }
    }
    count++
    if (count === 1) tags.push('第一篇球场日记')
    if ([10, 25, 50, 100, 200, 365, 500].includes(count)) tags.push(`第 ${count} 场`)
    const place = r.course ?? r.name.trim().toLowerCase()
    if (!places.has(place)) {
      places.add(place)
      const c = byId(r.course)
      if (c) {
        const got = (list) => list.every((x) => places.has(x.id))
        if (got(COURSES)) tags.unshift(`${COURSES.length} 个球场全部集齐`)
        else if (got(COURSES.filter((x) => x.area === c.area))) tags.unshift(`集齐${c.area}`)
      }
      if (count > 1) tags.push(places.size % 5 === 0 ? `第 ${places.size} 个球场` : '这个球场的第一篇')
    }
    const holes = holesOf(r)
    // 之前有过没破的成绩才算「第一次破」：记第一篇以前打过什么，这里不知道
    const top18 = best.get('all18')
    if (r.score && holes === 18 && top18 !== undefined) for (const m of MARKS) if (r.score < m && top18 >= m) tags.push(`第一次破 ${m}`)
    if (r.score && holes) {
      const all = 'all' + holes
      const here = place + holes
      const was = best.get(all)
      if (was !== undefined && r.score < was) tags.push(holes === 18 ? '个人最好' : '9 洞最好')
      else if (best.get(here) !== undefined && r.score < best.get(here)) tags.push('这里的最好成绩')
      best.set(all, Math.min(was ?? 999, r.score))
      best.set(here, Math.min(best.get(here) ?? 999, r.score))
    }
    const got = moments(r)
    if (got.ace) tags.push('一杆进洞')
    if (got.eagle) first('eagle', '日记里第一只老鹰')
    if (got.birdie) first('birdie', '日记里第一只小鸟')
    out.set(r.id, tags)
  }
  return out
}

export function moments(r) {
  const card = (r.card ?? []).filter((h) => h.score)
  const has = (k) => r.moments?.includes(k)
  return {
    ace: has('ace') || card.some((h) => h.score === 1),
    eagle: has('eagle') || card.some((h) => h.score > 1 && h.score - h.par <= -2),
    birdie: has('birdie') || card.some((h) => h.score - h.par === -1),
  }
}

/** 下一个目标：离破几十还差几杆。 */
export function nextGoal(rounds) {
  const { best, count } = scoresOf(rounds)
  if (!best) return null
  const mark = MARKS.find((m) => best >= m)
  return mark ? { mark, best, need: best - mark + 1, count } : null
}

// ---- 打卡进度 ----
export const AREAS = ['西雅图', '东边', '雪谷', '南边', '北边', '塔科马', '过海']
const inMonths = (c, date) => !c.months || (+date.slice(5, 7) >= c.months[0] && +date.slice(5, 7) <= c.months[1])

/** 每个球场第一次打的日子，和每个区域打过几个、哪天集齐。只算表里的球场，同一家的几个场分开算。 */
export function progress(rounds) {
  const first = new Map()
  for (const r of rounds) if (r.course && byId(r.course) && !(first.get(r.course) <= r.date)) first.set(r.course, r.date)
  const areas = AREAS.map((area) => {
    const list = COURSES.filter((c) => c.area === area)
    const done = list.filter((c) => first.has(c.id))
    const full = done.length === list.length
    return { area, list, done: done.length, left: list.length - done.length, full, on: full ? done.map((c) => first.get(c.id)).sort().at(-1) : null }
  })
  return { first, done: first.size, total: COURSES.length, areas, full: areas.filter((a) => a.full).length }
}

/**
 * 下一站的候选，最前面的先推荐。先挑标过想去的，再挑快要集齐的区域，都没有就从离市区近的开始。
 * 这个月不开的不推荐。
 */
export function nextStops(rounds, want = [], date = today()) {
  const p = progress(rounds)
  const area = new Map(p.areas.map((a) => [a.area, a]))
  const from = place(47.606, -122.332)
  const far = (c) => Math.hypot(place(c.lat, c.lon)[0] - from[0], place(c.lat, c.lon)[1] - from[1])
  const why = (c) => {
    const a = area.get(c.area)
    if (a.left === 1) return `打完这个，${c.area}就集齐了`
    if (want.includes(c.id)) return a.done ? `你标过想去，${c.area}还差 ${a.left} 个` : '你标过想去'
    return a.done ? `${c.area}打过 ${a.done} 个，还差 ${a.left} 个` : p.done ? `${c.area}还没去过` : '离市区近，适合当第一站'
  }
  const rank = (c) => [want.includes(c.id) ? 0 : 1, area.get(c.area).done ? area.get(c.area).left : 99, c.holes === 18 ? 0 : 1, far(c)]
  return COURSES.filter((c) => !p.first.has(c.id) && inMonths(c, date))
    .map((c) => ({ c, rank: rank(c), why: why(c) }))
    .sort((a, b) => a.rank.map((v, i) => v - b.rank[i]).find((d) => d) ?? 0)
    .map(({ c, why }) => ({ c, why }))
}

// ---- 统计 ----
export function shotStats(rounds) {
  const holes = rounds.flatMap((r) => (r.card ?? []).filter((h) => h.score))
  if (!holes.length) return null
  const kinds = [
    ['小鸟或更好', (d) => d < 0],
    ['帕', (d) => d === 0],
    ['柏忌', (d) => d === 1],
    ['双柏忌或更多', (d) => d > 1],
  ].map(([name, is]) => ({ name, count: holes.filter((h) => is(h.score - h.par)).length }))
  const putted = holes.filter((h) => h.putts !== null)
  const drives = holes.filter((h) => h.par > 3 && h.fairway !== null)
  const greens = holes.map(onGreen).filter((v) => v !== null)
  const share = (list) => (list.length ? Math.round((list.filter(Boolean).length / list.length) * 100) : null)
  return {
    holes: holes.length,
    kinds,
    byPar: [3, 4, 5].map((par) => ({ par, average: round1(mean(holes.filter((h) => h.par === par).map((h) => h.score))) })),
    putts: round1(mean(putted.map((h) => h.putts))),
    threePutts: putted.filter((h) => h.putts >= 3).length,
    fairways: share(drives.map((h) => h.fairway)),
    greens: share(greens),
    penalty: holes.reduce((n, h) => n + h.penalty, 0),
  }
}

/** 一个球场每一洞的历史：最好、平均、抓过小鸟没有。 */
export function holeHistory(rounds) {
  const map = new Map()
  for (const r of rounds)
    for (const h of r.card ?? []) {
      if (!h.score) continue
      const e = map.get(h.hole) ?? { hole: h.hole, par: h.par, scores: [], bird: false }
      e.scores.push(h.score)
      e.bird ||= h.score < h.par
      map.set(h.hole, e)
    }
  return [...map.values()].sort((a, b) => a.hole - b.hole).map((e) => ({ hole: e.hole, par: e.par, best: Math.min(...e.scores), average: round1(mean(e.scores)), times: e.scores.length, bird: e.bird }))
}

// 差点粗算：和世界差点系统同一个算法（最近 20 场里取最好的几场平均），但用的是总杆，
// 没做逐洞封顶和当天场地修正，所以只当参考。要有发球台的 rating 和 slope 才算得进来。
const USE = [0, 0, 0, [1, -2], [1, -1], [1, 0], [2, -1], [2, 0], [2, 0], [3, 0], [3, 0], [3, 0], [4, 0], [4, 0], [4, 0], [5, 0], [5, 0], [6, 0], [6, 0], [7, 0], [8, 0]]
export function handicap(rounds) {
  const list = rounds
    .filter((r) => r.score && holesOf(r) === 18 && r.tee?.rating && r.tee?.slope)
    .sort(byDate)
    .slice(0, 20)
    .map((r) => Math.round((113 / r.tee.slope) * (r.score - r.tee.rating) * 10) / 10)
  if (list.length < 3) return { value: null, count: list.length }
  const [use, fix] = USE[list.length]
  const low = [...list].sort((a, b) => a - b).slice(0, use)
  return { value: Math.min(54, round1(mean(low) + fix)), count: list.length }
}

export function yearReview(rounds, year) {
  const list = rounds.filter((r) => r.date.startsWith(String(year))).sort(byDate)
  const tally = (pick) => {
    const m = new Map()
    for (const r of list) for (const v of pick(r)) m.set(v, (m.get(v) ?? 0) + 1)
    return [...m.entries()].sort((a, b) => b[1] - a[1])
  }
  const earlier = new Set(rounds.filter((r) => r.date < `${year}-01-01`).map((r) => r.course ?? r.name))
  const places = tally((r) => [r.course ?? r.name])
  return {
    list,
    months: Array.from({ length: 12 }, (_, i) => list.filter((r) => +r.date.slice(5, 7) === i + 1).length),
    places,
    fresh: places.filter(([p]) => !earlier.has(p)).length,
    mates: tally((r) => (r.mates ?? '').split(/[、,，;；/]+|\s+和\s+/).map((s) => s.trim()).filter(Boolean)).slice(0, 5),
    minutes: list.reduce((n, r) => n + (r.minutes ?? 0), 0),
    wet: list.filter((r) => r.weather && r.weather.rain >= 1).length,
    scores: scoresOf(list),
  }
}

/** 往年今天前后十天打过的那场。没有就不提。 */
export function backThen(rounds, now = today()) {
  const near = rounds.filter((r) => {
    if (r.date.slice(0, 4) >= now.slice(0, 4) || !(r.note || r.good || r.photos?.length)) return false
    const d = Math.abs(daysBetween(now.slice(0, 4) + r.date.slice(4).replace('02-29', '02-28'), now))
    return Math.min(d, 365 - d) <= 10
  })
  return near.sort(byDate)[0] ?? null
}

/**
 * 下多少雨或雪，一句话。rain 是雨雪化成水的总毫米，snow 是厘米（1 厘米雪约 1.4 毫米水）。
 * 天气是雪、雪量又小的时候不能把那点水说成雨。
 */
export function wet(x, none = '不下雨') {
  if (x.snow >= 1) return `下雪 ${x.snow} 厘米`
  if (sky(x.code)[0] === 'snow') return x.rain - (x.snow ?? 0) * 1.4 >= 2 ? `雨夹雪，一共 ${x.rain} 毫米` : '不到 1 厘米'
  return x.rain >= 0.5 ? `雨 ${x.rain} 毫米` : none
}

// ---- 天气 ----
export function sky(code) {
  if (code <= 1) return ['sun', '晴']
  if (code === 2) return ['part', '多云']
  if (code === 3) return ['cloud', '阴']
  if (code <= 48) return ['fog', '雾']
  if (code <= 57) return ['rain', '毛毛雨']
  if (code <= 65) return ['rain', '雨']
  if (code <= 67) return ['rain', '冻雨']
  if (code <= 77) return ['snow', '雪']
  if (code <= 82) return ['rain', '阵雨']
  if (code <= 86) return ['snow', '阵雪']
  return ['rain', '雷雨']
}

/** 日落前打得完的最晚开球时间：18 洞算 4 小时 15 分，9 洞算 2 小时 10 分。 */
export function lastTee(sunset, holes) {
  const [h, m] = String(sunset).split(':').map(Number)
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null
  const t = Math.floor((h * 60 + m - (holes === 9 ? 130 : 255)) / 5) * 5
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`
}

export const money = (n) => '$' + (Number.isInteger(n) ? n : n.toFixed(2))
export const hours = (min) => (min % 60 === 0 ? `${min / 60} 小时` : min % 60 === 30 ? `${Math.floor(min / 60)} 个半小时` : `${Math.floor(min / 60)} 小时 ${min % 60} 分`)

/** 放进布布和一二的日记的那句话。 */
export function diaryLine(r) {
  const facts = [holesOf(r) ? `打了 ${holesOf(r)} 洞` : '打了一场', r.score ? `${r.score} 杆` : ''].filter(Boolean).join('，')
  const said = [r.good, r.note].filter(Boolean).join(' ')
  return `在 ${r.name} ${facts}。${said}`.replace(/\s+/g, ' ').trim().slice(0, 500)
}

// ---- 地图 ----
const mercator = (lat) => (Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) * 180) / Math.PI
const TOP = mercator(WORLD.north)
export const place = (lat, lon) => [(lon - WORLD.west) * 1000, (TOP - mercator(lat)) * 1000]

export const MAX_ZOOM = 9
/** 视野：中心 cx, cy 和放大倍数 k。拖出边界就拉回来。 */
export function clampView(v, w, h) {
  const k = Math.min(MAX_ZOOM, Math.max(Math.max(w / WORLD.w, h / WORLD.h), v.k))
  const lim = (c, size, span) => Math.min(span - size / 2 / k, Math.max(size / 2 / k, c))
  return { k, cx: lim(v.cx, w, WORLD.w), cy: lim(v.cy, h, WORLD.h) }
}
export function fit(points, w, h, pad = 46, max = MAX_ZOOM) {
  const xs = points.map((p) => p[0])
  const ys = points.map((p) => p[1])
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const k = Math.min(max, (w - pad * 2) / Math.max(1, x1 - x0), (h - pad * 2) / Math.max(1, y1 - y0))
  return clampView({ k, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 }, w, h)
}
export const toScreen = (v, [x, y], w, h) => [(x - v.cx) * v.k + w / 2, (y - v.cy) * v.k + h / 2]
/** 以屏幕上一点为中心放大，那一点不动。 */
export function zoomAt(v, factor, sx, sy, w, h) {
  const k = Math.min(MAX_ZOOM, Math.max(Math.max(w / WORLD.w, h / WORLD.h), v.k * factor))
  const x = (sx - w / 2) / v.k + v.cx
  const y = (sy - h / 2) / v.k + v.cy
  return clampView({ k, cx: x - (sx - w / 2) / k, cy: y - (sy - h / 2) / k }, w, h)
}

/** 挤在一起点不准的标记合成一堆。打过的先占位置。 */
export function clusters(points, gap = 34) {
  const out = []
  for (const p of [...points].sort((a, b) => b.weight - a.weight)) {
    const near = out.find((c) => Math.hypot(c.x - p.x, c.y - p.y) < gap)
    if (near) near.list.push(p)
    else out.push({ x: p.x, y: p.y, list: [p] })
  }
  return out
}

// ---- 离线排队 ----
/** 还没发出去的改动先盖在服务器的数据上，断网时看到的也是最新的。 */
export function overlay(data, ops) {
  let rounds = [...(data.rounds ?? [])]
  const want = new Set(data.want ?? [])
  for (const { body, failed } of ops) {
    const i = rounds.findIndex((r) => r.id === (body.action === 'save' ? body.round.id : body.action === 'remove' ? body.id : body.round))
    if (body.action === 'want') body.on ? want.add(body.course) : want.delete(body.course)
    else if (body.action === 'reminder') {
      if (i >= 0) rounds[i] = { ...rounds[i], nextDone: body.done }
    } else if (body.action === 'remove') rounds = rounds.filter((r) => r.id !== body.id)
    else if (body.action === 'save') {
      if (i < 0 && !body.create) continue
      const old = rounds[i] ?? { photos: [], weather: null, createdAt: body.at ?? '', workout: body.round.toWorkout ? 'late' : 'off' }
      const next = { ...old, ...body.round, waiting: true, ...(failed ? { failed } : {}) }
      if (i < 0) rounds.push(next)
      else rounds[i] = next
    } else if (i >= 0) {
      const r = rounds[i]
      const photos = body.action === 'photo' ? [...r.photos.filter((p) => p.id !== body.id), { id: body.id, src: body.image }] : r.photos.filter((p) => p.id !== body.id)
      rounds[i] = { ...r, photos, waiting: true, ...(failed ? { failed } : {}) }
    }
  }
  return { rounds: rounds.sort(byDate), want: [...want] }
}

export function applyResult(data, result) {
  let rounds = data.rounds ?? []
  if (result.removed) rounds = rounds.filter((r) => r.id !== result.removed)
  if (result.round) rounds = [...rounds.filter((r) => r.id !== result.round.id), result.round]
  return { ...data, rounds: [...rounds].sort(byDate), want: result.want ?? data.want ?? [] }
}
