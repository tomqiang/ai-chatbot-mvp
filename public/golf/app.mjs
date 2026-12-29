// 球场日记的页面：地图在上，内容在下；电脑上是列表、地图、内容三栏。
import { CHECKED, COURSES } from './courses.mjs'
import * as F from './format.mjs'
import { badge, icons, scene, skyIcon } from './art.mjs'
import { createMap } from './map.mjs'
import { createQueue, openStore } from './queue.mjs'
import { formView } from './form.mjs'
import { relay, worth } from './draft.mjs'
import { playView, setupView } from './play.mjs'
import { idealHtml, lastTimeHtml, reviewHtml, trainedHtml } from './review-view.mjs'

const { esc } = F
// 西雅图现在几点。中午以后不再把今天当成能去的一天
const clock = () => +new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Los_Angeles', hour: '2-digit', hourCycle: 'h23' }).format(new Date())
const json = (text, fallback) => {
  try {
    return JSON.parse(text) ?? fallback
  } catch {
    return fallback
  }
}
const local = {
  get: (k) => {
    try {
      return localStorage.getItem(k)
    } catch {
      return null
    }
  },
  set: (k, v) => {
    try {
      v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v)
      return true
    } catch {
      return false
    }
  },
}

export function mount(root, { request, owner, watchHost }) {
  root.className = 'gd'
  root.innerHTML = `<aside class="gd-side" aria-label="球场列表"></aside>
    <section class="gd-map" aria-label="球场地图"><div class="gd-box"></div><div class="gd-top"></div></section>
    <main class="gd-main" tabindex="-1"></main>
    <dialog class="gd-sheet"></dialog>
    <p class="gd-toast" role="status" hidden></p>`
  const $ = (s) => root.querySelector(s)
  const [side, main, sheet, toast, top] = ['.gd-side', '.gd-main', '.gd-sheet', '.gd-toast', '.gd-top'].map($)

  const cacheKey = 'golf-cache:' + owner
  const draftKey = (editing) => `golf-draft:${owner}${editing ? ':edit' : ''}`
  let live = true
  let data = { rounds: [], want: [], loose: [], swing: null, ...json(local.get(cacheKey), {}) }
  let loaded = !!local.get(cacheKey)
  let loadError = ''
  let store = null
  let queue = null
  let route = ['']
  let depth = 0
  let expected = false
  let filter = 'all'
  let query = ''
  let weekend = null
  let weekendDay = 0
  let year = null
  let stop = 0 // 下一站换到第几个
  let idealAt = 0 // 理想一轮看哪一种打法
  let form = null
  let map = null
  const weather = new Map()
  let trained = null // 运动教练里最近练完的，开打前在球场页看一眼
  let homeScroll = 0

  const ops = () => queue?.ops ?? []
  const state = () => F.overlay(data, ops())
  const visits = (rounds) => rounds.reduce((m, r) => (r.course ? m.set(r.course, (m.get(r.course) ?? 0) + 1) : m), new Map())

  // ---- 说一句话 ----
  let sayTimer = 0
  function say(text, bad = false) {
    toast.textContent = text
    toast.classList.toggle('bad', bad)
    toast.hidden = false
    clearTimeout(sayTimer)
    sayTimer = setTimeout(() => (toast.hidden = true), bad ? 9000 : 5000)
  }

  // ---- 走到哪一页 ----
  const parse = () => decodeURIComponent(location.hash.slice(1)).split('/')
  function go(to, replace = false) {
    if (location.hash.slice(1) === to) return show()
    expected = true
    if (replace) location.replace('#' + to)
    else {
      depth++
      location.hash = to
    }
  }
  function back(to = '') {
    if (depth > 0) {
      depth--
      expected = true
      history.back()
    } else go(to, true)
  }
  const FORMS = ['new', 'edit', 'play']
  const onHash = () => {
    if (!expected) depth = Math.max(0, depth - 1)
    expected = false
    if (route[0] === '') homeScroll = window.scrollY
    show()
  }

  function show() {
    if (!live) return
    route = parse()
    if (sheet.open) sheet.close()
    const isForm = FORMS.includes(route[0])
    if (!isForm && form) {
      form.close()
      form = null
    }
    root.dataset.page = isForm ? 'form' : ['c', 'r', 'list', 'stats', 'progress'].includes(route[0]) ? route[0] : 'home'
    if (route[0] === 'play') openPlay()
    else if (isForm) openForm()
    else render()
    if (route[0] === 'c') {
      map?.reveal(route[1])
      loadWeather(route[1])
      loadTrained()
    }
    main.scrollTop = 0
    window.scrollTo(0, root.dataset.page === 'home' ? homeScroll : 0)
    if (root.dataset.page !== 'home') main.focus({ preventScroll: true })
  }

  function render() {
    const { rounds, want } = state()
    const count = visits(rounds)
    top.innerHTML = topBar(rounds, want)
    if (!side.contains(document.activeElement) || document.activeElement.tagName !== 'INPUT') side.innerHTML = list(rounds, want)
    const only = filter === 'played' ? new Set(count.keys()) : filter === 'want' ? new Set(want) : null
    map?.update({ visits: count, want: new Set(want), show: only, selected: route[0] === 'c' ? route[1] : null })
    if (form) return
    const page = { c: () => coursePage(route[1], rounds, want), r: () => roundPage(route[1], rounds), stats: () => statsPage(rounds), progress: () => progressPage(rounds, want) }[route[0]]
    main.innerHTML = page ? page() : home(rounds, want)
    // Keep the same report host across diary refreshes. Leave score entry and maps alone.
    if (!page && watchHost) main.querySelector('.gd-panel')?.prepend(watchHost)
  }

  // ---- 顶上：筛选和搜索 ----
  const chips = (rounds, want) =>
    [
      ['all', `全部 ${COURSES.length}`],
      ['played', `打过 ${visits(rounds).size}`],
      ['want', `想去 ${want.length}`],
    ]
      .map(([id, text]) => `<button type="button" class="gd-chip" data-filter="${id}" aria-pressed="${filter === id}">${text}</button>`)
      .join('')
  const topBar = (rounds, want) => `<div class="gd-chips">${chips(rounds, want)}</div><button type="button" class="gd-round" data-go="list" aria-label="搜索和看列表">${icons.search}</button>`

  // ---- 列表 ----
  function row(c, mine, wanted) {
    const s = F.scoresOf(mine, c.holes)
    const sub = mine.length ? `打过 ${mine.length} 次，最近 ${F.showDate(mine[0].date)}` : [c.city, `${c.holes} 洞`, c.fee ? `平日 ${F.money(c.fee.weekday)}` : ''].filter(Boolean).join('，')
    return `<button type="button" class="gd-row" data-go="c/${c.id}" aria-current="${route[0] === 'c' && route[1] === c.id}"><span><b>${esc(c.name)}</b><small>${esc(sub)}</small></span>${s.best ? `<span class="gd-num">${s.best}<small>杆</small></span>` : wanted ? `<span class="gd-wanted">${icons.starOn}</span>` : ''}</button>`
  }
  function rows(rounds, want) {
    const found = new Set(F.searchCourses(query).map((c) => c.id))
    const mine = new Map()
    for (const r of rounds) if (r.course) mine.set(r.course, [...(mine.get(r.course) ?? []), r])
    const pick = COURSES.filter((c) => found.has(c.id) && (filter === 'all' || (filter === 'played' ? mine.has(c.id) : want.includes(c.id))))
    const played = pick.filter((c) => mine.has(c.id)).sort((a, b) => F.byDate(mine.get(a.id)[0], mine.get(b.id)[0]))
    const rest = pick.filter((c) => !mine.has(c.id))
    const part = (title, list) => (list.length ? `<h3>${title}</h3>${list.map((c) => row(c, mine.get(c.id) ?? [], want.includes(c.id))).join('')}` : '')
    const other = [...new Set(rounds.filter((r) => !r.course).map((r) => r.name))].filter((n) => filter !== 'want' && n.toLowerCase().includes(query.trim().toLowerCase()))
    const extra = other.map((n) => {
      const list = rounds.filter((r) => !r.course && r.name === n)
      return `<button type="button" class="gd-row" data-go="r/${list[0].id}"><span><b>${esc(n)}</b><small>打过 ${list.length} 次，不在这张地图上</small></span></button>`
    })
    const html = part('打过的', played) + (extra.length ? `<h3>别处的球场</h3>${extra.join('')}` : '') + F.AREAS.map((a) => part(a, rest.filter((c) => c.area === a))).join('')
    return html || `<p class="gd-empty">${filter === 'want' ? '还没有标过想去的球场。点开一个球场，按右上角的星星。' : filter === 'played' ? '还没有打过的球场。记下第一场，地图上就会插一面旗。' : '没有找到这个球场。记一场的时候可以直接写它的名字。'}</p>`
  }
  const list = (rounds, want) => `<div class="gd-head">${backButton()}<h2>球场</h2></div>
    <label class="gd-search">${icons.search}<input type="search" id="gd-q" placeholder="名字、城市" value="${esc(query)}" aria-label="搜索球场" autocomplete="off"></label>
    <div class="gd-chips">${chips(rounds, want)}</div><div class="gd-rows">${rows(rounds, want)}</div>
    <button type="button" class="gd-cta gd-wide" data-go="new">记一场</button>`

  const backButton = () => `<button type="button" class="gd-back" data-back aria-label="返回">${icons.back}</button>`

  const startBar = (id) => `<div class="gd-start gd-stick"><button type="button" class="gd-cta" data-go="play${id && '/' + id}">开始下场</button><button type="button" class="gd-ghost" data-go="new${id && '/' + id}">打完补记</button></div>`

  // ---- 首页 ----
  function notices() {
    const out = []
    const failed = ops().filter((o) => o.failed)
    const waiting = ops().filter((o) => !o.failed)
    if (failed.length) {
      const id = failed[0].body.round?.id ?? failed[0].body.round
      out.push(`<div class="gd-alert" role="alert"><p>有一篇没存上：${esc(failed[0].failed)}</p>${id ? `<button type="button" class="gd-link" data-go="r/${id}">去看看</button>` : `<button type="button" class="gd-link" data-discard="${failed[0].body.course ? 'want:' + failed[0].body.course : failed[0].body.id}">知道了</button>`}</div>`)
    }
    if (waiting.length && (queue.stuck || !navigator.onLine))
      out.push(`<div class="gd-alert calm"><p>${waiting.length} 处改动先存在这台设备上，有网就自动补发。${store.kept ? '' : '先别关这个页面。'}</p><button type="button" class="gd-link" data-retry>现在试试</button></div>`)
    else if (loadError) out.push(`<div class="gd-alert" role="alert"><p>${esc(loadError)}</p><button type="button" class="gd-link" data-retry>再试一次</button></div>`)
    const draft = json(local.get(draftKey(false)), null)
    if (draft && worth(draft)) {
      const done = F.cardSum(draft.card ?? []).done
      out.push(`<button type="button" class="gd-resume" data-go="${draft.playing ? 'play' : 'new'}"><span><b>${esc(draft.name || '有一场')}${draft.playing ? '正在打' : '还没记完'}</b><small>${F.showDate(draft.date)}${draft.useCard && done ? `，记了 ${done} 个洞` : draft.shots ? `，${draft.shots} 张照片` : ''}，只在这台设备上</small></span><em>接着记</em></button>`)
    }
    return out.join('')
  }

  function weekendCard() {
    if (!weekend?.length) return ''
    const now = F.today()
    const days = weekend.filter((d) => d.date > now || (d.date === now && clock() < 12))
    if (!days.length) return ''
    const at = Math.min(weekendDay, days.length - 1)
    const d = days[at]
    const name = (date) => (date === now ? '今天' : date === F.plusDays(now, 1) ? '明天' : '周' + F.weekday(date))
    const golf = d.golf
    const tile = (kind, title, x, extra) => `<div class="gd-tile${d.pick === kind || d.pick === 'both' ? ' on' : ''}">${skyIcon(F.sky(x.code)[0])}<div><b>${title} ${x.hi}°</b><small>${F.sky(x.code)[1]}，${F.wet(x)}</small>${extra ? `<small>${extra}</small>` : ''}</div></div>`
    const words = {
      golf: d.ski ? '更适合打球' : '适合打球',
      ski: '更适合滑雪',
      both: d.ski ? (golf.grade === 2 ? '两样都合适' : '两样都能凑合') : '能打，不算好天',
      none: d.ski ? '两样都不太行' : '不太适合打球',
    }
    const text = !d.ski && d.pick !== 'none' ? (golf.grade === 2 ? words.golf : words.both) : words[d.pick]
    return `<section class="gd-card"><div class="gd-line"><h3>${name(d.date)}${d.ski ? '去打球还是滑雪' : '能不能打球'}</h3>${days.length > 1 ? `<div class="gd-mini">${days.map((x, i) => `<button type="button" data-weekend="${i}" aria-pressed="${i === at}">${name(x.date)}</button>`).join('')}</div>` : `<small>${F.showDate(d.date)}</small>`}</div>
      <div class="gd-tiles">${tile('golf', '西雅图', golf, golf.sunset ? `18 洞最晚 ${F.lastTee(golf.sunset, 18)} 开球` : '')}${d.ski ? tile('ski', '山口', d.ski, { closed: '这天不开门', nopass: '这天雪票用不上' }[d.ski.status] ?? `雪票能滑 ${d.ski.from} 到 ${d.ski.until}`) : ''}</div>
      <p class="gd-verdict">${text}</p></section>`
  }

  const thumb = (r) => (r.photos?.[0] ? `<img class="gd-thumb" src="${esc(r.photos[0].src)}" alt="" loading="lazy">` : `<span class="gd-thumb">${scene(F.byId(r.course), 54, 54)}</span>`)
  const roundRow = (r, tags = [], here = false) =>
    `<button type="button" class="gd-row pic" data-go="r/${r.id}">${thumb(r)}<span><b>${here ? F.showDate(r.date) : esc(r.name)}</b><small>${[here ? '' : F.showDate(r.date), r.waiting ? '还没发出去' : '', tags.length ? esc(tags[0]) : here ? esc((r.good || r.note).slice(0, 24)) : ''].filter(Boolean).join('，')}</small></span>${r.score ? `<span class="gd-num">${r.score}<small>杆</small></span>` : ''}</button>`

  function home(rounds, want) {
    const marks = F.milestones(rounds)
    const old = F.backThen(rounds)
    const goal = F.nextGoal(rounds)
    const s = F.scoresOf(rounds)
    const loose = (data.loose ?? []).filter((e) => !ops().some((o) => o.body.adopt === e.entry))
    return `<div class="gd-panel">${notices()}${weekendCard()}
      ${rounds.length ? `<section><div class="gd-line"><h3>最近一场</h3><button type="button" class="gd-link" data-go="stats">全部 ${rounds.length} 场</button></div>${roundRow(rounds[0], marks.get(rounds[0].id))}</section>` : loaded ? `<section class="gd-first"><h3>还没有日记</h3><p>打完一场，选球场、写个杆数就能存，半分钟的事。地图上会插一面旗，健身记录里也自动多一条。</p></section>` : '<p class="gd-empty">正在读你的日记。</p>'}
      ${loaded ? progressCard(rounds, want) : ''}
      ${loose.length ? `<section class="gd-card"><h3>健身记录里有 ${loose.length} 场还没写日记</h3>${loose.slice(0, 3).map((e) => `<button type="button" class="gd-row" data-loose="${esc(e.entry)}"><span><b>${esc(e.course ?? '没写球场')}</b><small>${F.showDate(e.date)}${e.score ? `，${e.score} 杆` : ''}</small></span><em>补一篇</em></button>`).join('')}</section>` : ''}
      ${old ? `<section class="gd-card"><h3>${+F.today().slice(0, 4) - +old.date.slice(0, 4) === 1 ? '去年' : old.date.slice(0, 4) + ' 年'}这时候</h3>${roundRow(old)}<p class="gd-quote">${esc((old.good || old.note).slice(0, 90))}</p></section>` : ''}
      ${rounds.length ? `<section><div class="gd-facts"><div><b class="gd-num">${rounds.length}</b><small>场</small></div><div><b class="gd-num">${s.best ?? '—'}</b><small>18 洞最好</small></div><div><b class="gd-num">${s.average ?? '—'}</b><small>18 洞平均</small></div></div>${goal ? `<p class="gd-verdict">下一个目标是破 ${goal.mark}，最好成绩再少 ${goal.need} 杆就到。</p>` : ''}</section>` : ''}
      ${startBar('')}
      <footer class="gd-foot">球场资料 ${CHECKED.replace(/-0?/g, '/')} 核对，去之前看一眼官网。Contains data from OpenGolfAPI (opengolfapi.org)。海岸线 © OpenStreetMap contributors。天气 Open-Meteo。</footer></div>`
  }

  // ---- 打卡进度 ----
  function nextStop(rounds, want) {
    const list = F.nextStops(rounds, want).slice(0, 8)
    if (!list.length) return ''
    const { c, why } = list[stop % list.length]
    return `<div class="gd-stop"><button type="button" class="gd-row pic" data-go="c/${c.id}"><span class="gd-thumb">${scene(c, 54, 54)}</span><span><small>下一站</small><b>${esc(c.name)}</b><small>${esc(why)}</small></span></button>${list.length > 1 ? `<button type="button" class="gd-link" data-stop="${(stop + 1) % list.length}" aria-label="换一个下一站">换一个</button>` : ''}</div>`
  }
  const bar = (done, total) => `<div class="gd-bar" role="img" aria-label="${total} 个打过 ${done} 个"><i style="width:${(done / total) * 100}%"></i></div>`

  function progressCard(rounds, want) {
    const p = F.progress(rounds)
    return `<section class="gd-card"><div class="gd-line"><h3>打卡进度</h3><button type="button" class="gd-link" data-go="progress">还差哪些</button></div>
      <p class="gd-tally"><b class="gd-num">${p.done}</b><span class="gd-num">/${p.total}</span><small>个球场${p.full ? `，徽章 ${p.full} 枚` : ''}</small></p>${bar(p.done, p.total)}${nextStop(rounds, want)}</section>`
  }

  function progressPage(rounds, want) {
    const p = F.progress(rounds)
    const left = p.total - p.done
    const item = (c) => {
      const day = p.first.get(c.id)
      return `<button type="button" class="gd-row" data-go="c/${c.id}"><span><b>${esc(c.name)}</b><small>${day ? `${F.showDate(day)}第一次打` : [c.city, `${c.holes} 洞`, c.months ? `${c.months[0]} 到 ${c.months[1]} 月去` : ''].filter(Boolean).join('，')}</small></span>${day ? `<span class="gd-check">${icons.check}<span class="gd-sr">打过</span></span>` : want.includes(c.id) ? `<span class="gd-wanted">${icons.starOn}<span class="gd-sr">想去</span></span>` : ''}</button>`
    }
    return `<div class="gd-panel"><div class="gd-head">${backButton()}<h2>打卡进度</h2></div>
      <section><p class="gd-tally big"><b class="gd-num">${p.done}</b><span class="gd-num">/${p.total}</span><small>${left ? `还差 ${left} 个` : '全部打完了'}</small></p>${bar(p.done, p.total)}</section>
      ${left ? `<section class="gd-card">${nextStop(rounds, want)}</section>` : ''}
      <section><h3>徽章</h3><div class="gd-badges">${p.areas.map((a) => `<button type="button" data-area="${a.area}" aria-label="${a.area}，${a.list.length} 个打过 ${a.done} 个">${badge(a.area, a.done, a.list.length)}<b>${a.area}</b><small>${a.full ? F.showDate(a.on) : `${a.done}/${a.list.length}`}</small></button>`).join('')}<div>${badge('全部', p.done, p.total)}<b>大满贯</b><small>${p.done}/${p.total}</small></div></div>
        <p class="gd-sub">一个区域里的球场都记过日记，徽章就点亮。</p></section>
      ${p.areas.map((a) => `<section id="gd-area-${a.area}"><div class="gd-line"><h3>${a.area} ${a.done}/${a.list.length}</h3><button type="button" class="gd-link" data-onmap="${a.area}">在地图上看</button></div><div>${[...a.list].sort((x, y) => +p.first.has(x.id) - +p.first.has(y.id)).map(item).join('')}</div></section>`).join('')}
      <p class="gd-sub">写过日记的球场才算打卡，以前打过的可以补一篇，日期往前选。同一家的几个场分开算，不在这 ${p.total} 个里的不算。</p></div>`
  }

  // ---- 球场页 ----
  async function loadWeather(id, force = false) {
    const c = F.byId(id)
    const hit = weather.get(id)
    if (!c || (hit && !force && Date.now() - hit.at < 20 * 60000)) return
    weather.set(id, { at: Date.now(), days: null })
    try {
      const res = await request('/api/golf/weather?course=' + encodeURIComponent(id))
      const body = await res.json()
      if (!res.ok) throw new Error(body.error)
      const now = F.today()
      const pick = body.days.findIndex((d) => '六日'.includes(F.weekday(d.date)) && (d.date > now || clock() < 12))
      weather.set(id, { at: Date.now(), days: body.days, pick: Math.max(0, pick) })
    } catch {
      weather.set(id, { at: 0, days: [], failed: true })
    }
    if (live && route[0] === 'c' && route[1] === id) paintWeather(id)
  }
  async function loadTrained() {
    if (trained && Date.now() - trained.at < 5 * 60000) return
    trained = { at: Date.now(), html: trained?.html ?? '' }
    try {
      const res = await request('/api/sports/golf')
      if (!res.ok) throw new Error()
      trained.html = trainedHtml(await res.json())
    } catch {
      trained.at = 0 // 没拿到就不显示，下次打开再问
    }
    const el = live && main.querySelector('.gd-trained')
    if (el) el.innerHTML = trained.html
  }
  function weatherHtml(c) {
    const w = weather.get(c.id)
    if (!w?.days) return '<p class="gd-empty">正在看天气。</p>'
    if (!w.days.length) return '<p class="gd-empty">天气暂时拿不到。</p>'
    const now = F.today()
    const d = w.days[w.pick] ?? w.days[0]
    const name = (x) => (x.date === now ? '今天' : '周' + F.weekday(x.date))
    const tee = F.lastTee(d.sunset, c.holes)
    return `<div class="gd-week">${w.days.map((x, i) => `<button type="button" data-day="${i}" aria-pressed="${x === d}" aria-label="${name(x)}，${F.sky(x.code)[1]}，${x.hi} 度"><small>${name(x)}</small>${skyIcon(F.sky(x.code)[0], 24)}<b>${x.hi}°</b></button>`).join('')}</div>
      <p class="gd-verdict">${name(d)}${F.sky(d.code)[1]}，${d.lo} 到 ${d.hi} 度，${F.wet(d, '基本不下雨')}${d.wind >= 25 ? `，风 ${d.wind} 公里` : ''}。${tee ? `${c.holes} 洞最晚 ${tee} 开球，${d.sunset} 日落。` : ''}</p>`
  }
  const paintWeather = (id) => {
    const el = main.querySelector('.gd-weather')
    if (el) el.innerHTML = weatherHtml(F.byId(id))
  }

  function trend(list) {
    const pts = list.slice(0, 12).reverse()
    if (pts.length < 2) return ''
    const v = pts.map((r) => r.score)
    const [lo, hi] = [Math.min(...v), Math.max(...v)]
    const x = (i) => 14 + (i * 292) / (pts.length - 1)
    const y = (s) => 20 + ((s - lo) / Math.max(1, hi - lo)) * 44
    return `<svg class="gd-trend" viewBox="0 0 320 84" role="img" aria-label="最近 ${pts.length} 场的杆数：${v.join('、')}"><polyline points="${pts.map((r, i) => `${x(i).toFixed(1)},${y(r.score).toFixed(1)}`).join(' ')}" fill="none" stroke="#7ee0c8" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>${pts.map((r, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(r.score).toFixed(1)}" r="${r.score === lo ? 5 : 3.5}" fill="${r.score === lo ? '#ffd440' : '#7ee0c8'}"/>${i === 0 || i === pts.length - 1 || r.score === lo ? `<text x="${x(i).toFixed(1)}" y="${(y(r.score) < 40 ? y(r.score) - 9 : y(r.score) + 19).toFixed(1)}" text-anchor="${i === 0 ? 'start' : i === pts.length - 1 ? 'end' : 'middle'}">${r.score}</text>` : ''}`).join('')}</svg>`
  }

  function coursePage(id, rounds, want) {
    const c = F.byId(id)
    if (!c) return `<div class="gd-panel">${backButton()}<p class="gd-empty">没有这个球场。</p></div>`
    const mine = F.at(rounds, { course: c.id, name: c.name })
    const marks = F.milestones(rounds)
    const s = F.scoresOf(mine, c.holes)
    const near = F.siblings(c)
    const photo = mine.find((r) => r.photos?.length)?.photos[0]
    const history = F.holeHistory(mine)
    const birds = history.filter((h) => h.bird).length
    const on = want.includes(c.id)
    const swing = data.swing
    const facts = [
      [c.holes, '洞'],
      [c.par, '标准杆'],
      [c.yards ? c.yards.toLocaleString('en-US') : '—', '码'],
      [c.fee ? F.money(c.fee.weekday) : '看官网', c.fee ? '平日' : '实时价'],
    ]
    const about = [
      c.opened ? `${c.opened} 年开` : '',
      c.designer ? `${c.designer} 设计` : '',
      c.range ? '有练习场' : '',
      c.walkOnly ? '只能走路' : c.cartIncluded ? '价格含球车' : '',
    ].filter(Boolean)
    return `<article><div class="gd-hero">${photo ? `<img src="${esc(photo.src)}" alt="上次来的照片">` : scene(c)}<div class="gd-over">${backButton()}<button type="button" class="gd-round" data-want="${c.id}" aria-pressed="${on}" aria-label="${on ? '不再标为想去' : '标为想去'}">${on ? icons.starOn : icons.star}</button></div></div>
    <div class="gd-panel up"><div class="gd-line top"><h2>${esc(c.name)}</h2>${mine.length ? `<span class="gd-badge">打过 ${mine.length} 次</span>` : on ? '<span class="gd-badge want">想去</span>' : ''}</div>
      <p class="gd-sub">${esc(c.city)}，${c.area}</p>
      <div class="gd-facts line">${facts.map(([a, b]) => `<div><b class="gd-num${String(a).length > 5 ? ' small' : ''}">${a}</b><small>${b}</small></div>`).join('')}</div>
      ${lastTimeHtml(rounds, { course: c.id, name: c.name })}
      <div class="gd-trained">${trained?.html ?? ''}</div>
      ${swing ? `<a class="gd-card gd-swing" href="/apps/swing"><b>最近一次挥杆，顶点升高 ${F.round1(swing.rise)}%</b><small>${F.showDate(swing.date)}，${esc(swing.club)}${swing.before ? `，比${F.showDate(swing.before.date)}${Math.abs(swing.rise - swing.before.rise) < 0.5 ? '差不多' : `${swing.rise < swing.before.rise ? '少' : '多'} ${F.round1(Math.abs(swing.rise - swing.before.rise))}%`}` : ''}</small></a>` : ''}
      <section class="gd-weather">${weatherHtml(c)}</section>
      ${mine.length ? `<section><h3>在这里打过的</h3>${s.count > 1 ? `<div class="gd-facts"><div><b class="gd-num">${s.best}</b><small>最好</small></div><div><b class="gd-num">${s.average}</b><small>平均</small></div><div><b class="gd-num">${mine.length}</b><small>场</small></div></div>${trend(s.list)}` : ''}${mine.map((r) => roundRow(r, marks.get(r.id), true)).join('')}</section>` : ''}
      ${history.length ? `<section><div class="gd-line"><h3>每一洞</h3><small>抓过小鸟 ${birds}/${c.holes}</small></div><div class="gd-holes">${history.map((h) => `<div class="${h.bird ? 'bird' : ''}"><small>第 ${h.hole} 洞</small><b class="gd-num">${h.best}</b><small>${h.times > 1 ? `平均 ${h.average}` : `par ${h.par}`}</small></div>`).join('')}</div><p class="gd-sub">大字是你在这一洞的最好成绩，黄色是抓过小鸟的。</p></section>` : ''}
      ${idealHtml(rounds, { course: c.id, name: c.name }, idealAt)}
      <section class="gd-card"><h3>球场资料</h3>${c.fee ? `<p>平日 ${F.money(c.fee.weekday)}${c.fee.weekend ? `，周末 ${F.money(c.fee.weekend)}` : ''}${c.fee.note ? `。${esc(c.fee.note)}` : ''}${c.fee.season ? `。这是 ${esc(c.fee.season)} 的价` : ''}。</p>` : '<p>官网只有实时价，订场时才看得到。</p>'}
        ${about.length ? `<p>${esc(about.join('，'))}。</p>` : ''}${c.tip ? `<p>${esc(c.tip)}。</p>` : ''}
        ${c.unsure?.length ? `<p class="gd-sub">没能在官网核对的：${esc(c.unsure.join('；'))}。</p>` : ''}</section>
      ${near.length ? `<section><h3>同一处的球场</h3>${near.map((x) => row(x, F.at(rounds, { course: x.id, name: x.name }), want.includes(x.id))).join('')}</section>` : ''}
      <div class="gd-two">${c.site ? `<a class="gd-ghost" href="${esc(c.site)}" target="_blank" rel="noopener noreferrer">去官网订</a>` : ''}<a class="gd-ghost" href="https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(c.maps)}" target="_blank" rel="noopener noreferrer">导航过去</a></div>
      ${startBar(c.id)}</div></article>`
  }

  // ---- 一篇日记 ----
  function cardTable(card) {
    const part = (list) => {
      const s = F.cardSum(list)
      const putts = list.some((h) => h.putts !== null)
      return `<table><thead><tr><th scope="row">洞</th>${list.map((h) => `<th scope="col">${h.hole}</th>`).join('')}<th scope="col">合计</th></tr></thead><tbody><tr><th scope="row">标准</th>${list.map((h) => `<td>${h.par}</td>`).join('')}<td>${list.reduce((n, h) => n + h.par, 0)}</td></tr><tr class="s"><th scope="row">杆数</th>${list.map((h) => `<td>${h.score ? `<b class="d${Math.max(-2, Math.min(2, h.score - h.par))}" title="${F.holeName(h)}">${h.score}</b>` : '·'}</td>`).join('')}<td><b>${s.done ? s.score : ''}</b></td></tr>${putts ? `<tr><th scope="row">推杆</th>${list.map((h) => `<td>${h.putts ?? '·'}</td>`).join('')}<td>${s.putts ?? ''}</td></tr>` : ''}</tbody></table>`
    }
    const half = card.length > 9 ? [card.slice(0, 9), card.slice(9)] : [card]
    return `<div class="gd-table">${half.map(part).join('')}</div>`
  }

  function roundPage(id, rounds) {
    const r = rounds.find((x) => x.id === id)
    if (!r) return `<div class="gd-panel">${backButton()}<p class="gd-empty">${loaded ? '这篇日记已经不在了。' : '正在读你的日记。'}</p></div>`
    const c = F.byId(r.course)
    const tags = F.milestones(rounds).get(r.id) ?? []
    const par = F.roundPar(r)
    const compare = r.score && par ? (r.score === par ? '正好标准杆' : `比标准杆${r.score > par ? '多' : '少'} ${Math.abs(r.score - par)}`) : ''
    const line = [F.holesOf(r) ? `${F.holesOf(r)} 洞` : '', r.minutes ? `打了 ${F.hours(r.minutes)}` : '', r.tee?.name ? `${r.tee.name} 发球台` : '', r.mates ? `和 ${r.mates}` : ''].filter(Boolean).join('，')
    const sync = r.failed ? `没存上：${r.failed}` : r.waiting ? '先存在这台设备上，有网就自动发出去。' : { in: '健身记录里也有这一场。', late: '还没写进健身记录，下次打开会自动补上。', gone: '健身记录里的那一条被删了，没有再加回去。', off: '没有记进健身记录。' }[r.workout]
    const photos = r.photos ?? []
    const say = (title, text) => (text ? `<section><h3>${title}</h3><p class="gd-text">${esc(text)}</p></section>` : '')
    return `<article><div class="gd-hero">${photos[0] ? `<button type="button" data-photo="${r.id}/0" aria-label="看大图"><img src="${esc(photos[0].src)}" alt="这一场的照片"></button>` : scene(c)}<div class="gd-over">${backButton()}</div></div>
    <div class="gd-panel up"><div class="gd-line top"><div><h2>${c ? `<button type="button" class="gd-name" data-go="c/${c.id}">${esc(r.name)}</button>` : esc(r.name)}</h2><p class="gd-sub">${F.showDate(r.date)}，周${F.weekday(r.date)}</p></div>${r.score ? `<div class="gd-score"><b class="gd-num">${r.score}</b><small>杆</small></div>` : ''}</div>
      ${compare ? `<p class="gd-verdict">${compare}</p>` : ''}
      ${tags.length ? `<div class="gd-tags">${tags.map((t) => `<span>${esc(t)}</span>`).join('')}</div>` : ''}
      ${line ? `<p>${esc(line)}</p>` : ''}
      ${r.weather ? `<p class="gd-sky">${skyIcon(F.sky(r.weather.code)[0], 22)}<span>那天${F.sky(r.weather.code)[1]}，${r.weather.lo} 到 ${r.weather.hi} 度${r.weather.rain >= 0.5 && F.sky(r.weather.code)[0] !== 'snow' ? `，下了 ${r.weather.rain} 毫米雨` : ''}</span></p>` : ''}
      ${say('打得好的', r.good)}${say('那天', r.note)}
      ${r.next ? `<section class="gd-next"><small>下次记住${r.nextDone ? '，已经做到了' : ''}</small><p>${esc(r.next)}</p><button type="button" class="gd-done" data-reminder="${r.id}" data-on="${r.nextDone ? '' : 1}">${r.nextDone ? '还要提醒我' : '做到了，不用再提醒'}</button></section>` : ''}
      ${reviewHtml(r, rounds)}
      ${r.card?.some((h) => h.score) && !r.waiting ? `<a class="gd-cta gd-plan" href="/apps/workout/coach/practice?round=${r.id}">按这场安排练习</a>` : ''}
      ${r.card?.some((h) => h.score) ? `<section><h3>记分卡</h3>${cardTable(r.card)}${r.card.filter((h) => h.note).map((h) => `<p class="gd-sub">第 ${h.hole} 洞：${esc(h.note)}</p>`).join('')}</section>` : ''}
      ${photos.length > 1 ? `<section class="gd-photos">${photos.slice(1).map((p, i) => `<button type="button" data-photo="${r.id}/${i + 1}" aria-label="看第 ${i + 2} 张照片"><img src="${esc(p.src)}" alt="" loading="lazy"></button>`).join('')}</section>` : ''}
      ${r.again ? `<p>${{ yes: '还想再来。', ok: '有机会再来。', no: '不用再来了。' }[r.again]}</p>` : ''}
      <p class="gd-sub${r.failed ? ' bad' : ''}">${esc(sync)}</p>
      <div class="gd-two"><button type="button" class="gd-ghost" data-go="edit/${r.id}">改一改</button><button type="button" class="gd-ghost" data-remove="${r.id}">删掉</button></div></div></article>`
  }

  // ---- 统计 ----
  function statsPage(rounds) {
    const years = [...new Set(rounds.map((r) => r.date.slice(0, 4)))]
    if (year !== 'all' && !years.includes(year)) year = years[0] ?? 'all'
    const rev = year === 'all' ? null : F.yearReview(rounds, year)
    const part = rev ? rev.list : rounds
    const s = F.scoresOf(part)
    const nine = F.scoresOf(part, 9)
    const shots = F.shotStats(part)
    const hcp = F.handicap(rounds)
    const marks = F.milestones(rounds)
    const goal = F.nextGoal(rounds)
    const got = part.flatMap((r) => (marks.get(r.id) ?? []).filter((t) => t !== '这个球场的第一篇' && t !== '这里的最好成绩').map((t) => ({ t, r })))
    const name = (p) => F.byId(p)?.name ?? p
    const total = shots?.holes ?? 0
    return `<div class="gd-panel"><div class="gd-head">${backButton()}<h2>我的球场日记</h2></div>
      ${rounds.length ? '' : '<p class="gd-empty">记下第一场，这里就有数字了。</p>'}
      <div class="gd-chips">${years.map((y) => `<button type="button" class="gd-chip" data-year="${y}" aria-pressed="${y === year}">${y}</button>`).join('')}${years.length ? `<button type="button" class="gd-chip" data-year="all" aria-pressed="${year === 'all'}">全部</button>` : ''}</div>
      ${part.length ? `<div class="gd-facts line"><div><b class="gd-num">${part.length}</b><small>场</small></div><div><b class="gd-num">${new Set(part.map((r) => r.course ?? r.name)).size}</b><small>个球场</small></div><div><b class="gd-num">${s.best ?? '—'}</b><small>18 洞最好</small></div><div><b class="gd-num">${s.average ?? '—'}</b><small>18 洞平均</small></div></div>` : ''}
      ${trend(s.list)}
      ${goal ? `<section class="gd-card"><h3>下一个目标：破 ${goal.mark}</h3><p>最好 ${goal.best} 杆，再少 ${goal.need} 杆就到。</p></section>` : ''}
      ${rev?.list.length ? `<section class="gd-card"><h3>${rev.list[0].date.slice(0, 4)} 年回顾</h3><div class="gd-months" role="img" aria-label="每个月打了几场：${rev.months.map((n, i) => `${i + 1}月 ${n}`).join('，')}">${rev.months.map((n, i) => `<div><i style="height:${n ? 8 + (n / Math.max(...rev.months)) * 44 : 3}px"></i><small>${i + 1}</small></div>`).join('')}</div>
        <p>去得最多的是 ${esc(name(rev.places[0][0]))}，${rev.places[0][1]} 次。${rev.fresh ? `${rev.fresh} 个球场是这年第一次记。` : ''}${rev.minutes ? `一共在场上 ${Math.round(rev.minutes / 60)} 小时。` : ''}${rev.wet ? `有 ${rev.wet} 场是在雨里打的。` : ''}${rev.mates.length ? `一起打得最多的是 ${esc(rev.mates[0][0])}。` : ''}</p></section>` : ''}
      ${got.length ? `<section><h3>值得记住的</h3>${got.slice(0, 12).map(({ t, r }) => `<button type="button" class="gd-row" data-go="r/${r.id}"><span><b>${esc(t)}</b><small>${esc(r.name)}，${F.showDate(r.date)}</small></span>${r.score ? `<span class="gd-num">${r.score}<small>杆</small></span>` : ''}</button>`).join('')}</section>` : ''}
      ${shots ? `<section class="gd-card"><h3>逐洞统计</h3><div class="gd-bars">${shots.kinds.map((k, i) => `<div><span>${k.name}</span><i><b class="k${i}" style="width:${(k.count / total) * 100}%"></b></i><em>${k.count}</em></div>`).join('')}</div>
        <p>${shots.byPar.filter((p) => p.average).map((p) => `${p.par} 杆洞平均 ${p.average}`).join('，')}。</p>
        <p>${[shots.putts ? `每洞 ${shots.putts} 推` : '', shots.threePutts ? `三推以上 ${shots.threePutts} 次` : '', shots.greens != null ? `标准杆上果岭 ${shots.greens}%` : '', shots.fairways != null ? `上球道 ${shots.fairways}%` : ''].filter(Boolean).join('，') || '记了推杆和上球道，这里会多几项'}。</p><p class="gd-sub">来自逐洞记分的 ${total} 个洞。</p></section>` : ''}
      ${rounds.length ? `<section class="gd-card"><h3>${hcp.value === null ? '差点估算' : `差点大概 ${hcp.value < 0 ? '+' + -hcp.value : hcp.value}`}</h3><p>${hcp.value === null ? `选了发球台的 18 洞记满 3 场就能算，现在有 ${hcp.count} 场。` : `按最近 ${hcp.count} 场的总杆粗算，不是官方差点。`}</p></section>` : ''}
      ${nine.count ? `<p class="gd-sub">9 洞打过 ${nine.count} 场，最好 ${nine.best} 杆，平均 ${nine.average}。</p>` : ''}
      ${part.length ? `<section><h3>${year === 'all' ? '全部' : year + ' 年'}的日记</h3>${part.map((r) => roundRow(r, marks.get(r.id))).join('')}</section>` : ''}
      ${startBar('')}</div>`
  }

  // ---- 记一场 ----
  async function openForm() {
    const editing = route[0] === 'edit'
    const { rounds } = state()
    const saved = json(local.get(draftKey(editing)), null)
    if (form && form.id === (editing ? route[1] : form.id) && form.editing === editing) return
    form?.close()
    let draft
    if (editing) {
      const r = rounds.find((x) => x.id === route[1])
      if (!r) return loaded ? go('', true) : (main.innerHTML = '<div class="gd-panel"><p class="gd-empty">正在读你的日记。</p></div>')
      draft = saved?.id === r.id ? saved : fromRound(r)
      draft.photos = (await store?.get('photos:' + r.id).catch(() => null)) ?? r.photos.map((p) => ({ id: p.id, src: p.src }))
    } else {
      const want = route[1] && F.byId(route[1])
      const prefill = pendingLoose
      pendingLoose = null
      if (saved && worth(saved) && ((want && saved.course !== want.id) || prefill)) {
        const yes = await ask(`${saved.name || '有一场'}还没记完`, `${F.showDate(saved.date)}的那场还没存。`, '接着记那场', '丢掉，记新的')
        // 没回答就退回去，不能当成丢掉
        if (yes === null) return live && route[0] === 'new' ? back('') : undefined
        if (yes) draft = saved
      } else if (saved && (worth(saved) || !want)) draft = saved
      if (!draft) {
        if (saved) await store?.set('photos:' + saved.id, undefined).catch(() => {})
        draft = blank(want, prefill, rounds)
      }
      draft.photos = (await store?.get('photos:' + draft.id).catch(() => null)) ?? []
      // 隔了一天还没动过的空草稿，日期跟着走
      if (!worth(draft) && !prefill) draft.date = F.today()
    }
    if (!live || (route[0] !== 'new' && route[0] !== 'edit')) return
    form = formView(main, {
      draft,
      editing,
      rounds,
      say,
      ask,
      keep: (d) => keep(d, editing),
      keepPhotos(d) {
        // 只放了照片还没写字的，也算没记完的草稿
        keep(d, editing)
        return store?.set('photos:' + d.id, d.photos).catch(() => {})
      },
      cancel(d, dirty) {
        if (editing) forget(d, true)
        else if (!dirty && !worth(d)) forget(d, false)
        back(editing ? 'r/' + d.id : '')
      },
      save: (d) => save(d, editing),
    })
  }
  function keep(d, editing) {
    const { photos, ...rest } = d
    if (!local.set(draftKey(editing), JSON.stringify({ ...rest, shots: photos?.length ?? 0 }))) say('这台设备存不下草稿了，记完尽快保存。', true)
  }

  // ---- 下场 ----
  async function openPlay() {
    const { rounds } = state()
    const want = route[1] && F.byId(route[1])
    const saved = json(local.get(draftKey(false)), null)
    if (saved?.playing && (!want || saved.course === want.id)) return score(saved, rounds)
    if (saved && worth(saved)) {
      const yes = await ask(`${saved.name || '有一场'}还没${saved.playing ? '打完' : '记完'}`, `${F.showDate(saved.date)}的那场还没存。`, '接着记那场', '丢掉，开新的')
      if (!live || route[0] !== 'play') return
      if (yes === null) return back('')
      if (yes) return saved.playing ? score(saved, rounds) : go('new', true)
      forget(saved, false)
    }
    const draft = blank(want || null, null, rounds)
    draft.useCard = true
    draft.spare = []
    relay(draft, { past: F.at(rounds, { course: draft.course, name: draft.name || ' ' }) })
    form?.close()
    form = setupView(main, {
      draft,
      rounds,
      cancel: () => back(want ? 'c/' + want.id : ''),
      remind: (id) => void remind(id, true),
      start(d) {
        Object.assign(d, { playing: true, began: new Date().toISOString(), at: 0, undo: [] })
        keep(d, false)
        score(d, state().rounds)
      },
    })
  }
  async function score(draft, rounds) {
    const photos = (await store?.get('photos:' + draft.id).catch(() => null)) ?? []
    if (!live || route[0] !== 'play') return
    if (form?.playing && form.id === draft.id) return
    form?.close()
    form = playView(main, {
      draft: { ...draft, photos },
      rounds,
      keep: (d) => keep(d, false),
      openSheet(html, onClick) {
        openSheet(html)
        sheet.onclick = onClick
        sheet.addEventListener('close', () => (sheet.onclick = null), { once: true })
      },
      closeSheet: () => sheet.open && sheet.close(),
      finish: (d) => save(d, false),
      leave() {
        say('草稿留着，回首页能接着记。')
        back('')
      },
      more: () => go('new', true),
      drop() {
        form?.close()
        form = null
        forget(draft, false)
        back('')
      },
    })
  }
  async function remind(id, done) {
    await queue?.add({ action: 'reminder', round: id, done })
    say(done ? '好，不再提醒了。' : '好，下次还提醒你。')
    if (!form) render()
    void queue?.flush()
  }

  let pendingLoose = null
  const forget = (d, editing) => {
    local.set(draftKey(editing), null)
    store?.set('photos:' + d.id, undefined).catch(() => {})
  }
  const uuid = () => crypto.randomUUID?.() ?? '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => (+c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (+c / 4)))).toString(16))

  function blank(c, loose, rounds) {
    const place = loose ? F.matchCourse(loose.course) : c
    const last = place && F.at(rounds, { course: place.id, name: place.name })[0]
    return {
      id: uuid(),
      course: place?.id ?? null,
      name: place?.name ?? loose?.course ?? '',
      date: loose?.date ?? F.today(),
      holes: loose?.holes ?? (place ? place.holes : 18),
      score: loose?.score ?? null,
      minutes: loose?.minutes ?? null,
      good: '',
      note: '',
      next: '',
      mates: '',
      again: null,
      moments: [],
      tee: last?.tee ?? null,
      card: [],
      useCard: false,
      toWorkout: true,
      toDiary: false,
      adopt: loose?.entry ?? null,
      photos: [],
    }
  }
  const fromRound = (r) => ({ ...r, card: r.card ?? [], useCard: !!r.card?.some((h) => h.score), adopt: null })

  async function save(d, editing) {
    const card = d.useCard ? d.card.filter(() => d.card.some((h) => h.score)) : []
    const sum = F.cardSum(card)
    const was = state().rounds.find((r) => r.id === d.id)
    const round = {
      id: d.id,
      course: d.course,
      name: d.name.trim(),
      date: d.date,
      holes: d.holes,
      score: sum.full ? sum.score : d.score,
      minutes: d.minutes,
      good: d.good,
      note: d.note,
      next: d.next,
      nextDone: !!was?.nextDone && was.next === d.next,
      mates: d.mates,
      again: d.again,
      moments: d.moments,
      tee: d.tee,
      card,
      toWorkout: d.toWorkout,
      toDiary: d.toDiary,
    }
    const before = data.rounds.find((r) => r.id === d.id)
    const known = new Set((before?.photos ?? []).map((p) => p.id))
    const kept = new Set(d.photos.map((p) => p.id))
    const fresh = d.photos.filter((p) => !known.has(p.id))
    const thumb = d.toDiary && !before?.toDiary && fresh[0]?.thumb ? fresh[0].thumb : null
    const list = [
      { action: 'save', create: !before, round, adopt: d.adopt ?? null, thumb, at: new Date().toISOString() },
      ...[...known].filter((id) => !kept.has(id)).map((id) => ({ action: 'dropPhoto', round: d.id, id })),
      ...fresh.map((p) => ({ action: 'photo', round: d.id, id: p.id, image: p.src })),
    ]
    try {
      await queue.discard(d.id)
      await queue.add(...list)
    } catch {
      say('这台设备存不下了。少放一张照片再试。', true)
      return false
    }
    form?.close()
    form = null
    forget(d, editing)
    stop = 0
    const tags = F.milestones(state().rounds).get(d.id) ?? []
    say(editing ? '改好了。' : tags.length ? `记下了。${tags[0]}！` : '记下了。')
    go('r/' + d.id, true)
    void queue.flush()
    return true
  }

  // ---- 弹出来的 ----
  function openSheet(html) {
    sheet.innerHTML = html
    if (!sheet.open) sheet.showModal()
  }
  function ask(title, text, yes, no) {
    return new Promise((done) => {
      openSheet(`<div class="gd-ask"><h3>${esc(title)}</h3><p>${esc(text)}</p><button type="button" class="gd-cta" data-answer="1">${esc(yes)}</button><button type="button" class="gd-ghost" data-answer="">${esc(no)}</button></div>`)
      let answer = null // 直接关掉，没有回答
      sheet.onclick = (e) => {
        const b = e.target.closest('[data-answer]')
        if (!b) return
        answer = !!b.dataset.answer
        sheet.close()
      }
      sheet.addEventListener(
        'close',
        () => {
          sheet.onclick = null
          done(answer)
        },
        { once: true }
      )
    })
  }

  // ---- 按钮 ----
  async function onClick(e) {
    const el = e.target.closest('button, a')
    if (e.target === sheet) return sheet.close()
    if (!el || !root.contains(el) || form?.owns(el)) return
    const d = el.dataset
    if (d.go !== undefined) {
      if (sheet.open) sheet.close()
      return go(d.go)
    }
    if (d.back !== undefined) return back()
    if (d.close !== undefined) return sheet.close()
    if (d.filter) {
      filter = d.filter
      render()
      return map?.fitAll()
    }
    if (d.reminder) return void remind(d.reminder, d.on !== '')
    if (d.ideal) {
      idealAt = +d.ideal
      return render()
    }
    if (d.stop) {
      stop = +d.stop
      render()
      return main.querySelector('[data-stop]')?.focus({ preventScroll: true })
    }
    if (d.area) return main.querySelector('#gd-area-' + d.area)?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' })
    if (d.onmap) {
      const ids = COURSES.filter((c) => c.area === d.onmap).map((c) => c.id)
      filter = 'all'
      // 手机上地图在首页，先回去；电脑上地图就在旁边
      if (!$('.gd-box').clientWidth) {
        homeScroll = 0
        go('')
      } else render()
      return requestAnimationFrame(() => map?.show(ids))
    }
    if (d.weekend) {
      weekendDay = +d.weekend
      return render()
    }
    if (d.day) {
      const w = weather.get(route[1])
      if (w) w.pick = +d.day
      return paintWeather(route[1])
    }
    if (d.year) {
      year = d.year
      return render()
    }
    if (d.loose) {
      pendingLoose = data.loose.find((x) => x.entry === d.loose) ?? null
      return go('new')
    }
    if (d.want) {
      const on = !state().want.includes(d.want)
      await queue?.add({ action: 'want', course: d.want, on })
      say(on ? '标成想去了，地图上有个红圈。' : '不标想去了。')
      return void queue?.flush()
    }
    if (d.discard) return queue.discard(d.discard)
    if (d.retry !== undefined) return refresh()
    if (d.photo) {
      const [id, i] = d.photo.split('/')
      const photo = state().rounds.find((r) => r.id === id)?.photos[+i]
      if (photo) openSheet(`<div class="gd-big"><img src="${esc(photo.src)}" alt="照片"><button type="button" class="gd-round" data-close aria-label="关掉">${icons.close}</button></div>`)
      return
    }
    if (d.remove) {
      const r = state().rounds.find((x) => x.id === d.remove)
      if (!r) return
      const more = [r.workout === 'off' ? '' : '健身记录里由日记加的那一条也会一起删。', r.toDiary ? '布布和一二的日记里那句话会留着，要删得去那边删。' : ''].join('')
      if (!(await ask(`删掉 ${r.name} 这一篇？`, `${F.showDate(r.date)}的文字和照片删了就找不回来。${more}`, '删掉', '留着'))) return
      try {
        // 本机还没收到新建响应也要发删除。服务端按 id 标记，迟到的保存不会复活。
        await queue.remove(r.id)
      } catch {
        return say('删除没有存好，请重试。', true)
      }
      say('已在本机移除，等待同步。')
      back()
      return void queue.flush()
    }
  }
  const onInput = (e) => {
    if (e.target.id !== 'gd-q') return
    query = e.target.value
    const { rounds, want } = state()
    side.querySelector('.gd-rows').innerHTML = rows(rounds, want)
  }

  // ---- 和服务器来往 ----
  async function load() {
    try {
      const res = await request('/api/golf')
      const body = await res.json()
      if (!res.ok) throw new Error(body.error)
      if (body.owner !== owner) return location.reload()
      data = { rounds: body.rounds, want: body.want, loose: body.loose, swing: body.swing }
      loaded = true
      loadError = ''
      local.set(cacheKey, JSON.stringify(data))
    } catch {
      loadError = navigator.onLine ? '日记暂时读不出来，下面是上次看到的。' : '现在没有网，下面是上次看到的。'
    }
    if (!live) return
    if (!form && (route[0] === 'new' || route[0] === 'edit')) void openForm()
    if (!form && route[0] === 'play') void openPlay()
    render()
  }
  async function loadWeekend() {
    try {
      const res = await request('/api/golf/weather')
      if (!res.ok) return
      weekend = (await res.json()).weekend
      if (live && !form && root.dataset.page === 'home') render()
    } catch {
      /* 没有这张卡也不影响记日记 */
    }
  }
  let last = 0
  async function refresh() {
    if (!live) return
    last = Date.now()
    await queue?.flush()
    await load()
  }
  const onWake = () => {
    if (document.visibilityState === 'visible' && (ops().length || Date.now() - last > 60000)) void refresh()
  }
  const timer = setInterval(() => {
    if (ops().some((o) => !o.failed) && navigator.onLine) void queue.flush()
  }, 20000)
  const onLeave = (e) => {
    if (store && !store.kept && ops().length) e.preventDefault()
  }

  root.addEventListener('click', onClick)
  root.addEventListener('input', onInput)
  addEventListener('hashchange', onHash)
  addEventListener('online', refresh)
  addEventListener('beforeunload', onLeave)
  document.addEventListener('visibilitychange', onWake)

  map = createMap($('.gd-box'), {
    onPick: (id) => go('c/' + id),
    onGroup: (ids) => {
      const { rounds, want } = state()
      openSheet(`<div class="gd-ask"><h3>这里有 ${ids.length} 个球场</h3>${ids.map((id) => row(F.byId(id), F.at(rounds, { course: id, name: '' }), want.includes(id))).join('')}<button type="button" class="gd-ghost" data-close>关掉</button></div>`)
    },
  })
  route = parse()
  if (!FORMS.includes(route[0])) show()

  void (async () => {
    store = await openStore(owner)
    if (!live) return
    queue = createQueue({
      store,
      async send(body) {
        const res = await request('/api/golf', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
        return { ok: res.ok, status: res.status, data: await res.json().catch(() => (res.ok ? Promise.reject(new Error('回应不完整')) : {})) }
      },
      onChange: () => live && !form && render(),
      onResult(result, body) {
        data = F.applyResult(data, result)
        if (body.action === 'save' && body.adopt) data.loose = (data.loose ?? []).filter((x) => x.entry !== body.adopt)
        local.set(cacheKey, JSON.stringify(data))
        if (result.warning) say(result.warning, true)
        else if (result.removed && body.action === 'remove' && live) say('删掉了。')
      },
    })
    await queue.load()
    if (FORMS.includes(route[0])) show()
    void loadWeekend()
    await refresh()
  })()

  return () => {
    live = false
    form?.close()
    clearInterval(timer)
    clearTimeout(sayTimer)
    map.destroy()
    root.removeEventListener('click', onClick)
    root.removeEventListener('input', onInput)
    removeEventListener('hashchange', onHash)
    removeEventListener('online', refresh)
    removeEventListener('beforeunload', onLeave)
    document.removeEventListener('visibilitychange', onWake)
    if (sheet.open) sheet.close()
    root.innerHTML = ''
  }
}
