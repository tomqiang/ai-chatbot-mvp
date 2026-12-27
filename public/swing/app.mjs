// Swing analysis screens, layout A: the picture first, numbers beside it.
// Plain modules on purpose: the site page and the trial page run the same files.
import { createPose, loadVideo, seek, findSwings, studySwing, measure, Cancelled, MAX_SECONDS } from './scan.mjs'
import { MOMENTS, VIEWS, CLUBS, pct, ratio, median, localDate, dayName, usual, sentence, doubt, trend, rises, record } from './format.mjs'
import { createStore } from './store.mjs'
import { hero } from './art.mjs'
import { ballsHtml, compareHtml, linkFrom, linkHtml, clubInLog } from './link.mjs'

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
const EDGES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28]]
const seen = (p) => p && p.visibility >= 0.6
const remember = { get(k, d) { try { return localStorage.getItem(k) || d } catch { return d } }, set(k, v) { try { localStorage.setItem(k, v) } catch { /* fine without */ } } }

export function mount(root, { request = null, demo = '' } = {}) {
  const store = createStore(request)
  const $ = (s) => root.querySelector(s)
  let log = { sessions: [] }, logError = '', pose = null, run = 0, raf = 0, live = true, lock = null
  let desk = null, deskAsk = null, linking = '' // 运动教练那边的练习、球和关联；第一次点开一组时才读
  let cur = null // the open video: { id, url, club, date, view, swings, at, moment, saved }
  root.classList.add('sw')
  let wanted = decodeURIComponent(location.hash.slice(1)) // 运动教练里点一组挥杆，会带着编号过来

  const alive = (r) => () => live && r === run
  const wake = async (on) => { try { if (on) lock = await navigator.wakeLock?.request('screen'); else { await lock?.release(); lock = null } } catch { /* optional */ } }
  const say = (text, bad) => { const t = $('.sw-toast'); if (!t) return; t.textContent = text; t.classList.toggle('bad', !!bad); t.hidden = false; clearTimeout(say.timer); say.timer = setTimeout(() => (t.hidden = true), 5000) }

  // ---------- first screen ----------
  function home(note = '') {
    run++; closeVideo()
    root.innerHTML = `<div class="sw-home"><div class="sw-hero">${hero()}</div><div class="sw-side">
      <h1>看看这一杆</h1>
      <label class="sw-cta">选一段视频<input type="file" id="sw-file" accept="video/*"></label>
      ${demo ? '<button class="sw-text" id="sw-demo">手边没有视频？用画出来的示例看看</button>' : ''}
      <p class="sw-note">分析在这台设备上做，视频不会上传。最长 3 分钟，手机固定好，全身都要拍到。</p>
      ${note ? `<p class="sw-alert" role="alert">${esc(note)}</p>` : ''}
      <details class="sw-card sw-how"><summary>怎么拍才准</summary><ol><li><b>拍正面：</b>手机对着你的胸口，不要斜着拍。</li><li><b>架稳：</b>放在三脚架上，高度在手和胸口之间，摆正。</li><li><b>距离：</b>离你 3 米左右，从头到脚和球杆都在画面里。</li><li><b>普通速度：</b>用 60 帧拍，不要用慢动作，节奏才准。</li><li><b>每次放同一个位置：</b>这样才能和上次比。</li></ol></details>
      <div class="sw-list" id="sw-list"></div></div></div><p class="sw-toast" role="status" hidden></p>`
    $('#sw-file').onchange = (e) => { const f = e.target.files[0]; if (f) open(f) }
    if (demo) $('#sw-demo').onclick = async (e) => { e.target.disabled = true; try { const r = await fetch(demo); if (!r.ok) throw 0; open(await r.blob()) } catch { e.target.disabled = false; say('示例没有加载出来，请再试一次。', true) } }
    drawList()
  }
  function drawList() {
    const el = $('#sw-list'); if (!el) return
    if (logError) { el.innerHTML = `<p class="sw-alert">${esc(logError)}</p>`; return }
    if (!log.sessions.length) { el.innerHTML = '<p class="sw-note">保存过的挥杆数据会列在这里。</p>'; return }
    el.innerHTML = trendCard() + '<h2>保存过的</h2>' + log.sessions.slice(0, 60).map((s) => {
      const r = median(rises(s.swings))
      return `<details class="sw-card" id="s-${esc(s.id)}"${s.id === wanted ? ' open' : ''}><summary><span><b>${esc(dayName(s.date))} · ${esc(s.club)}</b><small>${s.swings.length} 杆${r == null ? '' : ` · 顶点一般 ${pct(r)}`}${s.note ? ` · ${esc(s.note)}` : ''}</small></span></summary>
        <table><thead><tr><th>第几杆</th><th>顶点</th><th>击球附近</th><th>节奏</th></tr></thead><tbody>${s.swings.map((w, i) => `<tr><td>${i + 1}</td><td>${pct(w.riseTop)}${w.doubt ? ' ?' : ''}</td><td>${pct(w.riseImpact)}</td><td>${ratio(w.tempo)}</td></tr>`).join('')}</tbody></table>
        <p class="sw-note">拍摄角度：${esc(VIEWS[s.view] || VIEWS.unknown)}。这里只有数据，没有画面。</p><div class="sw-more-of" data-of="${esc(s.id)}"></div><button class="sw-text" data-del="${esc(s.id)}">删除这组数据</button></details>`
    }).join('')
    if (wanted && log.sessions.length) { document.getElementById(`s-${wanted}`)?.scrollIntoView({ block: 'center' }); wanted = '' }
    el.querySelectorAll('details[id^="s-"]').forEach((d) => { d.ontoggle = () => d.open && more(d); if (d.open) more(d) })
    el.querySelectorAll('[data-del]').forEach((b) => (b.onclick = async () => {
      if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = '再点一次就删除'; return }
      b.disabled = true
      try { log = await store.remove(b.dataset.del); drawList(); say('已删除。') } catch (e) { b.disabled = false; say(e.message, true) }
    }))
  }

  // 点开一组：和上次比（手上就有），再加上当天的球和关联（要问一次服务器）
  async function more(d) {
    const id = d.id.slice(2), s = log.sessions.find((x) => x.id === id), box = d.querySelector('.sw-more-of')
    if (!s || !box) return
    const draw = (tail) => {
      box.innerHTML = compareHtml(s, log.sessions) + (desk ? ballsHtml(s, desk) : '') + tail + (request ? `<a class="sw-go" href="/apps/workout/coach/experiment?club=${encodeURIComponent(clubInLog(s.club)[0])}">用这支杆做个小实验</a>` : '')
      const b = box.querySelector('[data-link]'); if (b) b.onclick = () => { linking = id; more(d) }
      const form = box.querySelector('form'); if (!form) return
      form.querySelector('[data-shut]').onclick = () => { linking = ''; more(d) }
      form.onsubmit = async (e) => {
        e.preventDefault()
        const read = (n) => form.querySelector(`[name=${n}]`)?.value, ok = form.querySelector('.sw-ok')
        ok.disabled = true
        try {
          const link = linkFrom(s, { to: read('to'), round: read('round'), objective: read('objective') })
          await call({ action: 'link', link })
          desk.links = [...desk.links.filter((l) => l.swing !== id), link]; linking = ''; more(d); say(link.to || link.plan ? '关联好了。' : '记下了。')
        } catch (err) { ok.disabled = false; say(err.message, true) }
      }
    }
    if (!request) return draw('')
    if (desk) return draw(linkHtml(s, desk, linking === id))
    draw('')
    try {
      deskAsk ||= call()
      desk = await deskAsk
    } catch { deskAsk = null; if (live && box.isConnected) box.insertAdjacentHTML('beforeend', '<p class="sw-note">练习记录这次没读出来，过一会儿再点开看看。</p>'); return }
    if (live && box.isConnected) draw(linkHtml(s, desk, linking === id))
  }
  async function call(body) {
    const r = await request(body ? '/api/sports' : '/api/sports/golf', body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined)
    const data = await r.json().catch(() => ({}))
    if (!r.ok) throw Error(data.error || '没有存上，请再试一次。')
    return data
  }

  function trendCard() {
    const t = trend(log.sessions)
    if (!t) return ''
    const v = t.points.map((p) => p.value), lo = Math.min(0, ...v), hi = Math.max(0, ...v), n = v.length
    const X = (i) => 8 + (i * 284) / (n - 1), Y = (x) => 62 - ((x - lo) / (hi - lo || 1)) * 50
    return `<div class="sw-card sw-trend"><span><b>顶点升高的变化</b><small>${esc(t.club)}，同一个拍摄角度，最近 ${n} 次</small></span><svg viewBox="0 0 300 74" role="img" aria-label="${esc(t.points.map((p) => `${p.date} ${pct(p.value)}`).join('，'))}"><path class="z" d="M0 ${Y(0)}H300"/><path d="M${v.map((x, i) => `${X(i)} ${Y(x)}`).join('L')}"/>${v.map((x, i) => `<circle cx="${X(i)}" cy="${Y(x)}" r="${i === n - 1 ? 5 : 3}"/>`).join('')}</svg><div class="sw-ends"><span>${esc(dayName(t.points[0].date))} ${pct(v[0])}</span><b>${pct(v[n - 1])}</b></div></div>`
  }

  // ---------- one video ----------
  function closeVideo() {
    cancelAnimationFrame(raf); wake(false); pose?.close(); pose = null
    root.querySelectorAll('video').forEach((v) => { v.pause(); v.removeAttribute('src'); v.load() })
    if (cur?.url) URL.revokeObjectURL(cur.url)
    cur = null
  }
  async function open(file) {
    const r = ++run, ok = alive(r)
    cur = { id: crypto.randomUUID?.() || String(Date.now()) + Math.random().toString(16).slice(2), url: URL.createObjectURL(file), club: remember.get('swing-club', CLUBS[0]), date: localDate(), swings: [], at: -1, moment: 'top', note: '', saved: false }
    root.innerHTML = `<div class="sw-res"><div class="sw-left"><div class="sw-stage"><video class="sw-view" muted playsinline preload="auto"></video><canvas></canvas>
        <button class="sw-play" aria-label="播放这一杆" hidden></button>
        <div class="sw-busy"><p id="sw-step" role="status">正在打开视频…</p><progress id="sw-bar" max="1" value="0"></progress><button class="sw-text" id="sw-stop">取消</button></div></div>
      <div class="sw-track" hidden><input type="range" id="sw-time" step="0.01" aria-label="这一杆的时间"><i></i><i></i><i></i></div></div>
      <div class="sw-right" id="sw-panel"></div></div><video class="sw-work" muted playsinline preload="auto" aria-hidden="true" tabindex="-1"></video><p class="sw-toast" role="status" hidden></p>`
    $('#sw-stop').onclick = () => home()
    const view = $('.sw-view'), work = $('.sw-work')
    const step = (text, v) => { if (!ok()) return; $('#sw-step').textContent = text; if (v !== undefined) $('#sw-bar').value = v }
    // Shows roughly where the scan is, twice a second so it doesn't slow it down.
    let last = 0
    const follow = () => { const n = performance.now(); if (n - last > 500) { last = n; view.currentTime = work.currentTime } }
    try {
      // Started now, inside the tap, so iPhone lets both players decode.
      await Promise.all([loadVideo(view, cur.url), loadVideo(work, cur.url)])
      if (!ok()) return
      if (!Number.isFinite(work.duration) || work.duration < 0.8) throw Error('这段视频太短，看不到完整的一杆。')
      if (work.duration > MAX_SECONDS + 1) throw Error('视频超过 3 分钟。先在相册里剪短，再选一次。')
      $('.sw-stage').style.setProperty('--ar', view.videoWidth / view.videoHeight)
      loop(ok); wake(true)
      step('第一次用要下载识别模型，大约 20 MB…', 0)
      pose = createPose((done) => step('第一次用要下载识别模型，大约 20 MB…', done * 0.8))
      await pose.ready
      if (!ok()) return
      step('正在找每一杆…', 0)
      const { seen: body, ranges } = await findSwings(work, pose, ok, (v) => { step(`正在找每一杆… ${Math.round(v * 100)}%`, v); follow() })
      if (!body) throw Error('画面里没找到人。换一段能看到全身的视频再试。')
      cur.swings = ranges.map((range) => ({ range, state: 'wait' }))
      if (!cur.swings.length) return manual('没找到完整的一杆。拖到顶点的画面，再点下面的按钮。')
      await study(0, ok, step)
      if (!ok()) return
      show(0)
      for (let i = 1; i < cur.swings.length; i++) await study(i, ok)
      if (ok()) { wake(false); panel() }
    } catch (e) {
      if (e instanceof Cancelled || !ok()) return
      console.error(e); home(e.message)
    }
  }
  async function study(i, ok, step) {
    const s = cur.swings[i]
    s.state = 'busy'; if (!step) panel()
    try {
      Object.assign(s, await studySwing($('.sw-work'), pose, s.range, ok, (v) => step?.(`正在看第 ${i + 1} 杆… ${Math.round(v * 100)}%`, v)))
      s.state = s.markers ? 'ok' : 'bad'
      if (s.view && s.view !== 'unknown') cur.view ||= s.view
    } catch (e) { if (e instanceof Cancelled) throw e; s.state = 'bad'; s.error = e.message }
    if (!step && ok()) panel()
  }
  // Nothing found, or a swing was missed: the person points at the top.
  function manual(note) {
    const view = $('.sw-view')
    $('.sw-busy').hidden = true; wake(false); cur.at = -1
    timeline(0, view.duration)
    $('#sw-panel').innerHTML = `<p class="sw-alert">${esc(note)}</p><button class="sw-cta" id="sw-here">这里是顶点，分析这一杆</button><button class="sw-text" id="sw-again">换一段视频</button>`
    $('#sw-again').onclick = () => home()
    $('#sw-here').onclick = async () => {
      const t = view.currentTime, ok = alive(run), start = Math.max(0, t - 2.5), end = Math.min(view.duration, t + 2)
      const s = { range: { start, end, before: Math.max(start, t - 0.9), top: t, impact: Math.min(end, t + 0.3) }, state: 'wait', byHand: true }
      cur.swings.push(s); cur.swings.sort((a, b) => a.range.top - b.range.top)
      $('.sw-busy').hidden = false; wake(true)
      const i = cur.swings.indexOf(s)
      try {
        await study(i, ok, (text, v) => { if (ok()) { $('#sw-step').textContent = text; $('#sw-bar').value = v } })
        if (!ok()) return
        wake(false)
        if (s.state === 'bad') { cur.swings.splice(i, 1); return manual(s.error || '这里看不清完整的一杆。换个位置再试。') }
        show(i)
      } catch (e) { if (!(e instanceof Cancelled)) home(e.message) }
    }
  }

  // ---------- result ----------
  function show(i) {
    const s = cur.swings[i]
    if (s.state === 'wait' || s.state === 'busy') return say('这一杆还在分析，马上就好。')
    if (s.state === 'bad') return say(s.error || '这一杆看不清三个时刻，没有数据。', true)
    cur.at = i; $('.sw-busy').hidden = true; $('.sw-play').hidden = false
    timeline(s.frames[0].t, s.frames.at(-1).t)
    go(cur.moment)
  }
  const now = () => cur?.swings[cur.at]
  function go(moment) {
    cur.moment = moment
    const v = $('.sw-view'); v.pause()
    v.currentTime = now().markers[moment]
    panel()
  }
  function timeline(from, to) {
    const el = $('.sw-track'), input = $('#sw-time'), v = $('.sw-view')
    el.hidden = false; input.min = from; input.max = to; input.value = v.currentTime
    input.oninput = () => { v.pause(); v.currentTime = +input.value }
    marks()
  }
  function marks() {
    const s = now(), input = $('#sw-time')
    root.querySelectorAll('.sw-track i').forEach((el, k) => {
      el.hidden = !s
      if (s) el.style.setProperty('--x', (s.markers[MOMENTS[k].key] - input.min) / (input.max - input.min))
    })
  }
  function panel(force) {
    const el = $('#sw-panel'), s = now()
    if (!el || !s) return
    // Redrawing would close an open picker, so background results wait for it.
    const held = document.activeElement
    if (!force && el.contains(held) && held.matches('select, input')) { held.addEventListener('blur', () => panel(), { once: true }); return }
    const back = el.contains(held) && (held.dataset.m ? `[data-m=${held.dataset.m}]` : held.dataset.s ? `[data-s="${held.dataset.s}"]` : held.id && '#' + held.id)
    const m = s.metrics, base = usual(log.sessions, { id: cur.id, club: cur.club, view: cur.view || 'unknown' })
    const big = cur.moment === 'impact' ? ['击球附近，身体升高', m.bodyRiseImpact] : cur.moment === 'top' ? ['到顶点，身体升高', m.bodyRiseTop] : ['起杆时的高度', 0]
    const open = el.querySelector('.sw-more')?.open, fix = el.querySelector('.sw-fix')?.open
    const busy = cur.swings.some((x) => x.state === 'wait' || x.state === 'busy'), good = cur.swings.filter((x) => x.state === 'ok')
    el.innerHTML = `<div class="sw-seg">${MOMENTS.map((x) => `<button data-m="${x.key}" aria-pressed="${x.key === cur.moment}">${x.name}<small>${(s.markers[x.key] - s.markers.address).toFixed(2)} 秒</small></button>`).join('')}</div>
      <div class="sw-card sw-main"><div><small>${big[0]}</small><strong>${pct(big[1])}</strong></div><div><small>节奏</small><b>${ratio(m.tempo)}</b></div><p>${esc(sentence(m, cur.moment, base))}</p>${doubt(m) ? `<p class="sw-doubt">${doubt(m)}</p>` : ''}</div>
      ${cur.swings.length > 1 ? `<div class="sw-card sw-swings"><b>这段视频里的 ${cur.swings.length} 杆</b>${good.length > 1 && !busy ? `<small>一般 ${pct(median(rises(good.map(record))))}${base ? `，你平时 ${pct(base.value)}` : ''}</small>` : ''}${cur.swings.map((x, i) => `<button data-s="${i}" aria-pressed="${i === cur.at}"><span>第 ${i + 1} 杆</span><span>${x.state === 'ok' ? pct(x.metrics.bodyRiseTop) + (doubt(x.metrics) ? '，可能不准' : '') : x.state === 'bad' ? '看不清' : '分析中…'}</span></button>`).join('')}</div>` : ''}
      <details class="sw-card sw-fix"${fix ? ' open' : ''}><summary>时刻不准？调一下</summary><p class="sw-note">先选上面的时刻，再一帧一帧挪到对的画面。</p><div class="sw-row"><button data-step="-1">上一帧</button><button data-step="1">下一帧</button></div><button class="sw-set">把这一帧设为${MOMENTS.find((x) => x.key === cur.moment).name}</button></details>
      <details class="sw-card sw-more"${open ? ' open' : ''}><summary>更多数据</summary><dl><dt>顶点时腰升高</dt><dd>${pct(m.hipRiseTop)}</dd><dt>顶点时肩升高</dt><dd>${pct(m.chestRiseTop)}</dd><dt>顶点时头升高</dt><dd>${pct(m.headRiseTop)}</dd><dt>头最多移动</dt><dd>${Number.isFinite(m.headTravel) ? m.headTravel.toFixed(1) + '%' : '—'}</dd><dt>上杆 / 下杆</dt><dd>${Number.isFinite(m.backswing) ? `${m.backswing.toFixed(2)} / ${m.downswing.toFixed(2)} 秒` : '—'}</dd><dt>拍摄角度</dt><dd>${VIEWS[cur.view] || VIEWS.unknown}</dd></dl><p class="sw-note">百分比是和躯干长度比，10% 大约 5 厘米。熟练的球员到顶点时，身体通常持平或低一点。${Number.isFinite(m.wobble) ? `这一杆站着不动时读数也会晃 ±${m.wobble.toFixed(1)}%。` : ''}杆面、手腕角度、转了多少度和重心，一台手机量不准，所以这里不给。</p></details>
      <div class="sw-card sw-save"><label>球杆<select id="sw-club">${CLUBS.map((c) => `<option${c === cur.club ? ' selected' : ''}>${c}</option>`).join('')}</select></label><label>日期<input type="date" id="sw-date" value="${cur.date}" max="${localDate()}"></label><label class="wide">这组在练什么（可不填）<input id="sw-what" maxlength="40" placeholder="比如：四分之三上杆" value="${esc(cur.note)}"></label>
        <button class="sw-cta" id="sw-save"${busy || cur.saved || !good.length ? ' disabled' : ''}>${busy ? '还有几杆在分析…' : cur.saved ? '已保存' : `保存 ${good.length} 杆的数据`}</button></div>
      ${cur.saved && request ? '<button class="sw-text" id="sw-tie">关联练习记录</button>' : ''}<button class="sw-text" id="sw-miss">漏了一杆？手动加上</button><button class="sw-text" id="sw-again">换一段视频</button>`
    if (back) $(back)?.focus({ preventScroll: true })
    el.querySelectorAll('[data-m]').forEach((b) => (b.onclick = () => go(b.dataset.m)))
    el.querySelectorAll('[data-s]').forEach((b) => (b.onclick = () => show(+b.dataset.s)))
    el.querySelectorAll('[data-step]').forEach((b) => (b.onclick = () => { const v = $('.sw-view'); v.pause(); v.currentTime = Math.min(+$('#sw-time').max, Math.max(+$('#sw-time').min, v.currentTime + b.dataset.step / 30)) }))
    $('.sw-set').onclick = () => {
      const next = { ...s.markers, [cur.moment]: $('.sw-view').currentTime }
      if (!(next.address < next.top && next.top < next.impact)) return say('顺序要是起杆、顶点、击球，这一帧放不进去。', true)
      s.markers = next; s.fixed = true; s.metrics = measure(s); cur.saved = false; marks(); panel(); say('已更新这一杆的数据。')
    }
    $('#sw-club').onchange = (e) => { cur.club = e.target.value; remember.set('swing-club', cur.club); cur.saved = false; panel(true) }
    $('#sw-date').onchange = (e) => { if (e.target.value) { cur.date = e.target.value; cur.saved = false; panel(true) } }
    $('#sw-what').onchange = (e) => { cur.note = e.target.value.trim(); cur.saved = false; panel(true) }
    $('#sw-save').onclick = save
    $('#sw-again').onclick = () => home()
    if ($('#sw-tie')) $('#sw-tie').onclick = () => { wanted = linking = cur.id; home() }
    $('#sw-miss').onclick = () => (busy ? say('等这几杆分析完再加。') : manual('拖到漏掉那一杆的顶点，再点下面的按钮。'))
  }
  async function save() {
    const b = $('#sw-save'), mine = cur
    b.disabled = true; b.textContent = '正在保存…'
    try {
      log = await store.save({ id: mine.id, date: mine.date, club: mine.club, view: mine.view || 'unknown', note: mine.note, swings: mine.swings.filter((s) => s.state === 'ok').map(record) })
      mine.saved = true; if (cur === mine) { panel(); say('数据已保存。') }
    } catch (e) { if (cur === mine) { panel(); say(e.message, true) } }
  }

  // ---------- picture ----------
  function loop(ok) {
    const v = $('.sw-view'), c = $('.sw-stage canvas'), play = $('.sw-play')
    play.onclick = () => {
      const s = now(); if (!s) return
      if (!v.paused) return v.pause()
      if (v.currentTime >= s.frames.at(-1).t - 0.05) v.currentTime = s.frames[0].t
      v.playbackRate = 0.25; v.play().catch(() => {})
    }
    v.onplay = v.onpause = () => { play.classList.toggle('on', !v.paused); play.setAttribute('aria-label', v.paused ? '慢放这一杆' : '暂停') }
    const tick = () => { if (!ok()) return; raf = requestAnimationFrame(tick); draw(v, c) }
    tick()
  }
  function draw(v, c) {
    const s = now(), box = c.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1), w = Math.round(box.width * d), h = Math.round(box.height * d)
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h }
    const g = c.getContext('2d'); g.clearRect(0, 0, w, h)
    if (!s?.markers) return
    const to = s.frames.at(-1).t
    if (!v.paused && v.currentTime > to) { v.pause(); v.currentTime = to }
    const input = $('#sw-time'); if (input && document.activeElement !== input || !v.paused) input.value = v.currentTime
    const k = Math.min(w / v.videoWidth, h / v.videoHeight), ox = (w - v.videoWidth * k) / 2, oy = (h - v.videoHeight * k) / 2
    const X = (x) => ox + x * v.videoWidth * k, Y = (y) => oy + y * v.videoHeight * k
    s.lines ||= levels(s)
    if (s.linesFor !== s.markers.address) { s.lines = levels(s); s.linesFor = s.markers.address }
    g.font = `${13 * d}px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif`; g.textAlign = 'right'
    for (const [y, name] of s.lines) {
      g.strokeStyle = '#fff'; g.lineWidth = 1.5 * d; g.setLineDash([7 * d, 5 * d]); g.beginPath(); g.moveTo(X(0), Y(y)); g.lineTo(X(1), Y(y)); g.stroke(); g.setLineDash([])
      g.lineWidth = 3 * d; g.strokeStyle = '#000a'; g.strokeText(name, X(1) - 8 * d, Y(y) - 6 * d); g.fillStyle = '#fff'; g.fillText(name, X(1) - 8 * d, Y(y) - 6 * d)
    }
    const f = s.frames.reduce((a, b) => (Math.abs(b.t - v.currentTime) < Math.abs(a.t - v.currentTime) ? b : a))
    if (Math.abs(f.t - v.currentTime) > 0.08 || !f.p.length) return
    g.strokeStyle = '#7ee0c8'; g.lineWidth = 2.5 * d
    for (const [a, b] of EDGES) if (seen(f.p[a]) && seen(f.p[b])) { g.beginPath(); g.moveTo(X(f.p[a].x), Y(f.p[a].y)); g.lineTo(X(f.p[b].x), Y(f.p[b].y)); g.stroke() }
    g.fillStyle = '#07080c'; g.lineWidth = 1.8 * d
    for (const i of [0, ...new Set(EDGES.flat())]) if (seen(f.p[i])) { g.beginPath(); g.arc(X(f.p[i].x), Y(f.p[i].y), 3.6 * d, 0, 7); g.fill(); g.stroke() }
  }
  function levels(s) {
    const near = s.frames.filter((f) => Math.abs(f.t - s.markers.address) <= 0.11 && f.p.length)
    const mid = (get, ok) => { const xs = near.filter(ok).map(get).sort((a, b) => a - b); return xs.length ? xs[xs.length >> 1] : null }
    return [[mid((f) => f.p[0].y, (f) => seen(f.p[0])), '起杆时的鼻子'], [mid((f) => (f.p[23].y + f.p[24].y) / 2, (f) => seen(f.p[23]) && seen(f.p[24])), '起杆时的腰']].filter(([y]) => y != null)
  }

  home()
  store.get().then((x) => { log = x; logError = '' }).catch((e) => { logError = '没读到保存过的数据：' + e.message }).finally(() => { if (live) { drawList(); panel() } })
  return () => { live = false; run++; closeVideo(); root.innerHTML = ''; root.classList.remove('sw') }
}
