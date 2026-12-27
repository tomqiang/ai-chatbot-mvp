// 球场地图：拖动、双指和滚轮缩放、点标记。画面是一张水面图，标记是按钮，键盘也能走到。
import { COURSES } from './courses.mjs'
import { WATER, WORLD } from './land.mjs'
import { clampView, clusters, esc, fit, MAX_ZOOM, place, toScreen, zoomAt } from './format.mjs'
import { flag, icons } from './art.mjs'

const SPOTS = COURSES.map((c) => ({ c, at: place(c.lat, c.lon) }))
const CITIES = [
  ['西雅图', 47.612, -122.335, 1],
  ['塔科马', 47.253, -122.444, 1],
  ['埃弗里特', 47.979, -122.202, 1],
  ['贝尔维尤', 47.61, -122.2, 0.5],
  ['雷德蒙德', 47.674, -122.121, 0.9],
  ['伦顿', 47.483, -122.217, 0.9],
  ['肯特', 47.381, -122.235, 0.9],
  ['布雷默顿', 47.567, -122.633, 0.5],
  ['斯诺夸尔米', 47.529, -121.825, 0.5],
].map(([name, lat, lon, from]) => ({ name, at: place(lat, lon), from: from === 1 ? 0 : from }))

export function createMap(box, { onPick, onGroup }) {
  box.innerHTML = `<svg class="gd-land" aria-hidden="true"><rect width="100%" height="100%" fill="#20493d"/><g><path d="${WATER}" fill="none" stroke="#123647" stroke-width="9" stroke-linejoin="round" vector-effect="non-scaling-stroke"/><path d="${WATER}" fill="#0b2230" fill-rule="evenodd" stroke="#3a6b58" stroke-width="1.3" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></g></svg><div class="gd-cities" aria-hidden="true"></div><div class="gd-pins"></div>
  <div class="gd-zoom"><button type="button" data-z="in" aria-label="放大">${icons.plus}</button><button type="button" data-z="out" aria-label="缩小">${icons.minus}</button><button type="button" data-z="all" aria-label="看全部球场">${icons.whole}</button></div>`
  const land = box.querySelector('.gd-land g')
  const pins = box.querySelector('.gd-pins')
  const towns = box.querySelector('.gd-cities')
  let w = 0
  let h = 0
  let view = null
  let state = { visits: new Map(), want: new Set(), show: null, selected: null }
  let waiting = null // 地图还没显示时先记着要看哪些
  let frame = 0
  let fly = 0

  const shown = () => SPOTS.filter((s) => !state.show || state.show.has(s.c.id))
  const all = () => fit((shown().length ? shown() : SPOTS).map((s) => s.at), w, h, Math.min(46, w / 9), 3)

  function paint() {
    frame = 0
    if (!view || !w) return
    land.setAttribute('transform', `translate(${w / 2 - view.cx * view.k} ${h / 2 - view.cy * view.k}) scale(${view.k})`)
    towns.innerHTML = CITIES.filter((c) => view.k >= c.from)
      .map((c) => {
        const [x, y] = toScreen(view, c.at, w, h)
        return x < -60 || y < -20 || x > w + 60 || y > h + 20 ? '' : `<span style="transform:translate(${x.toFixed(1)}px,${y.toFixed(1)}px)">${c.name}</span>`
      })
      .join('')
    const points = shown().map(({ c, at }) => {
      const [x, y] = toScreen(view, at, w, h)
      const visits = state.visits.get(c.id) ?? 0
      return { c, x, y, visits, want: state.want.has(c.id), weight: (c.id === state.selected ? 1e6 : 0) + visits * 100 + (state.want.has(c.id) ? 10 : 0) }
    })
    const groups = clusters(points, view.k >= MAX_ZOOM * 0.98 ? 18 : 30)
    const focused = pins.contains(document.activeElement) ? document.activeElement.dataset.key : null
    pins.innerHTML = groups
      .filter((g) => g.x > -40 && g.y > -20 && g.x < w + 40 && g.y < h + 50)
      .sort((a, b) => a.y - b.y)
      .map((g) => {
        const top = g.list[0]
        const visits = g.list.reduce((n, p) => n + p.visits, 0)
        const want = g.list.some((p) => p.want)
        const many = g.list.length > 1
        const label = many ? `${g.list.length} 个球场：${g.list.map((p) => p.c.name).join('、')}` : `${top.c.name}${visits ? `，打过 ${visits} 次` : ''}${top.want ? '，想去' : ''}`
        const mark = visits ? flag(visits) : many ? `<i class="gd-many${want ? ' want' : ''}">${g.list.length}</i>` : `<i class="gd-dot${want ? ' want' : ''}"></i>`
        const name = !many && (view.k > 1.05 || top.c.id === state.selected) ? `<b>${esc(top.c.name)}</b>` : ''
        return `<button type="button" class="${visits ? 'flag' : ''}${top.c.id === state.selected ? ' on' : ''}" data-key="${top.c.id}" data-ids="${g.list.map((p) => p.c.id).join(' ')}" style="transform:translate(${g.x.toFixed(1)}px,${g.y.toFixed(1)}px)" aria-label="${esc(label)}">${mark}${visits && many ? `<em>${g.list.length}</em>` : ''}${name}</button>`
      })
      .join('')
    if (focused) pins.querySelector(`[data-key="${focused}"]`)?.focus({ preventScroll: true })
  }
  const draw = () => (frame ||= requestAnimationFrame(paint))
  function go(next, smooth = true) {
    cancelAnimationFrame(fly)
    const from = view
    if (!smooth || !from || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      view = next
      return draw()
    }
    const start = performance.now()
    const step = (t) => {
      const p = Math.min(1, (t - start) / 320)
      const e = 1 - (1 - p) ** 3
      const k = from.k * (next.k / from.k) ** e
      view = clampView({ k, cx: from.cx + (next.cx - from.cx) * e, cy: from.cy + (next.cy - from.cy) * e }, w, h)
      draw()
      if (p < 1) fly = requestAnimationFrame(step)
    }
    fly = requestAnimationFrame(step)
  }

  function size() {
    const nw = box.clientWidth
    const nh = box.clientHeight
    if (!nw || !nh || (nw === w && nh === h)) return
    const first = !w
    w = nw
    h = nh
    view = first ? all() : clampView(view, w, h)
    draw()
    if (waiting) {
      const ids = waiting
      waiting = null
      api.show(ids)
    }
  }
  const watch = new ResizeObserver(size)

  // ---- 手势 ----
  const down = new Map()
  let moved = false
  let gap = 0
  let lastTap = 0
  const spot = (e) => {
    const r = box.getBoundingClientRect()
    return [e.clientX - r.left, e.clientY - r.top]
  }
  const start = (e) => {
    if (e.target.closest('.gd-zoom') || (e.pointerType === 'mouse' && e.button !== 0)) return
    if (!down.size) moved = false
    down.set(e.pointerId, spot(e))
    if (down.size === 2) {
      const [a, b] = [...down.values()]
      gap = Math.hypot(a[0] - b[0], a[1] - b[1])
      moved = true
    }
    cancelAnimationFrame(fly)
  }
  const move = (e) => {
    const was = down.get(e.pointerId)
    if (!was || !view) return
    const now = spot(e)
    if (!moved && Math.hypot(now[0] - was[0], now[1] - was[1]) < 7) return
    if (!moved || !box.hasPointerCapture?.(e.pointerId)) {
      moved = true
      try {
        box.setPointerCapture(e.pointerId)
      } catch {
        /* 手指刚好抬起来了 */
      }
    }
    if (down.size === 1) view = clampView({ k: view.k, cx: view.cx - (now[0] - was[0]) / view.k, cy: view.cy - (now[1] - was[1]) / view.k }, w, h)
    down.set(e.pointerId, now)
    if (down.size === 2) {
      const [a, b] = [...down.values()]
      const d = Math.hypot(a[0] - b[0], a[1] - b[1])
      const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
      if (gap > 0) view = zoomAt(view, d / gap, mid[0], mid[1], w, h)
      gap = d
    }
    draw()
  }
  const end = (e) => {
    if (!down.delete(e.pointerId) || e.type !== 'pointerup' || moved || e.target.closest('.gd-pins button')) return
    // 空白处双击放大
    const t = performance.now()
    if (t - lastTap < 320) {
      const [x, y] = spot(e)
      go(zoomAt(view, 2, x, y, w, h))
      lastTap = 0
    } else lastTap = t
  }
  const wheel = (e) => {
    e.preventDefault()
    const [x, y] = spot(e)
    cancelAnimationFrame(fly)
    view = zoomAt(view, Math.exp(-Math.max(-120, Math.min(120, e.deltaY)) * 0.004), x, y, w, h)
    draw()
  }
  const click = (e) => {
    const z = e.target.closest('[data-z]')?.dataset.z
    if (z) return go(z === 'all' ? all() : zoomAt(view, z === 'in' ? 1.8 : 1 / 1.8, w / 2, h / 2, w, h))
    const pin = e.target.closest('.gd-pins button')
    if (!pin || (moved && e.detail !== 0)) return
    const ids = pin.dataset.ids.split(' ')
    if (ids.length === 1) return onPick(ids[0])
    const list = SPOTS.filter((s) => ids.includes(s.c.id))
    const next = fit(list.map((s) => s.at), w, h, Math.min(w, h) / 4)
    const closest = Math.max(...list.flatMap((a) => list.map((b) => Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]))))
    // 同一家的几个场靠得太近，再放大也分不开，直接列出来
    if (closest * MAX_ZOOM < 60 || new Set(list.map((s) => s.c.group ?? s.c.id)).size === 1 || view.k >= next.k * 0.95) return onGroup(ids)
    go(next)
  }
  box.addEventListener('pointerdown', start)
  box.addEventListener('pointermove', move)
  box.addEventListener('pointerup', end)
  box.addEventListener('pointercancel', end)
  box.addEventListener('wheel', wheel, { passive: false })
  box.addEventListener('click', click)

  const api = {
    update(next) {
      state = { ...state, ...next }
      draw()
    },
    // 选中的球场不在画面里就移过去
    reveal(id) {
      const s = SPOTS.find((o) => o.c.id === id)
      if (!s || !view || !w) return
      const [x, y] = toScreen(view, s.at, w, h)
      if (x > 50 && y > 60 && x < w - 50 && y < h - 40 && view.k > 0.9) return
      const k = Math.max(view.k, 1.4)
      go(clampView({ k, cx: s.at[0], cy: s.at[1] }, w, h))
    },
    // 把这几个球场一起放进画面
    show(ids) {
      const list = SPOTS.filter((o) => ids.includes(o.c.id))
      if (!w) return void (waiting = ids)
      if (list.length) go(fit(list.map((o) => o.at), w, h, Math.min(w, h) / 5, 4))
    },
    fitAll: () => w && go(all()),
    destroy() {
      cancelAnimationFrame(frame)
      cancelAnimationFrame(fly)
      watch.disconnect()
    },
  }
  watch.observe(box)
  size()
  return api
}
export { WORLD }
