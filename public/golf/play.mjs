// 下场：先选球场、发球台和洞数，然后一洞一屏地记。大按钮，一只手能点，每点一下都存在这台设备上。
import * as F from './format.mjs'
import * as D from './draft.mjs'
import { icons } from './art.mjs'
import { lastTimeHtml } from './review-view.mjs'

const { esc } = F
const seg = (name, list, value) => `<div class="gd-seg" role="group">${list.map(([v, text, label]) => `<button type="button" data-p="${name}" data-v="${v}" aria-pressed="${String(v) === String(value)}"${label ? ` aria-label="${label}"` : ''}>${text}</button>`).join('')}</div>`

// ---- 开始之前 ----
export function setupView(main, { draft: d, rounds, start, cancel, remind }) {
  let query = ''
  let picking = !d.name
  const past = () => F.at(rounds, { course: d.course, name: d.name || ' ' })
  main.innerHTML = `<form class="gd-form" novalidate><header><button type="button" class="gd-link" data-p="cancel">取消</button><h2>开始下场</h2><span></span></header><div class="gd-fields"></div></form>`
  const box = main.querySelector('.gd-form')
  const fields = box.querySelector('.gd-fields')

  const row = (c) => `<button type="button" class="gd-row" data-p="pick" data-v="${c.id}"><span><b>${esc(c.name)}</b><small>${esc(c.city)}，${c.holes} 洞</small></span></button>`
  function picks() {
    const typed = query.trim()
    const recent = typed ? [] : [...new Map(rounds.filter((r) => r.course).map((r) => [r.course, r])).keys()].slice(0, 5).map(F.byId).filter(Boolean)
    const found = F.searchCourses(query)
    return `${typed && !found.some((c) => c.name.toLowerCase() === typed.toLowerCase()) ? `<button type="button" class="gd-row" data-p="custom"><span><b>${esc(typed)}</b><small>用这个名字，不在地图上也能记</small></span></button>` : ''}${recent.length ? `<h3>最近打过</h3>${recent.map(row).join('')}<h3>全部球场</h3>` : ''}${found.map(row).join('')}`
  }
  function draw() {
    if (picking) {
      fields.innerHTML = `<label class="gd-search">${icons.search}<input type="search" id="gd-pick" placeholder="今天在哪个球场" value="${esc(query)}" aria-label="找球场" autocomplete="off"></label><div class="gd-picks">${picks()}</div>`
      return
    }
    const c = F.byId(d.course)
    const tees = c?.tees ?? []
    const par = d.card.reduce((n, h) => n + h.par, 0)
    fields.innerHTML = `<div class="gd-where"><span><b>${esc(d.name)}</b><small>${c ? esc(c.city) : '不在地图上'}</small></span><button type="button" class="gd-link" data-p="change">换球场</button></div>
      <section><div class="gd-lab"><span>打几洞</span><small>标准杆 ${par}</small></div>${seg('holes', [[9, '9 洞'], [18, '18 洞']], d.holes)}
      ${d.holes === 9 && c?.holes !== 9 ? seg('start', [[1, '前九'], [10, '后九']], D.startOf(d)) : ''}</section>
      ${tees.length ? `<section><div class="gd-lab"><span>发球台</span><small>可以不选</small></div>${seg('tee', tees.map(([n, y]) => [n, `${esc(n)}<small>${y} 码</small>`]), d.tee?.name)}</section>` : ''}
      ${lastTimeHtml(rounds, { course: d.course, name: d.name })}
      <button type="submit" class="gd-cta gd-stick">开始，第 ${d.card[0].hole} 洞</button>`
  }
  function setCourse(c, name) {
    d.course = c?.id ?? null
    d.name = c?.name ?? name
    d.holes = c?.holes ?? 18
    d.tee = past()[0]?.tee ?? null
    D.relay(d, { past: past(), moved: true, start: 1 })
    picking = false
    draw()
  }
  box.addEventListener('click', (e) => {
    const b = e.target.closest('[data-p], [data-reminder]')
    if (!b) return
    if (b.dataset.reminder) {
      b.closest('div').remove()
      return remind(b.dataset.reminder)
    }
    const { p, v } = b.dataset
    if (p === 'cancel') return picking && d.name ? ((picking = false), draw()) : cancel()
    if (p === 'change') {
      picking = true
      draw()
      return fields.querySelector('#gd-pick').focus()
    }
    if (p === 'pick') return setCourse(F.byId(v))
    if (p === 'custom') return setCourse(null, query.trim().slice(0, 80))
    if (p === 'holes') D.setHoles(d, +v, past())
    if (p === 'start') D.setStart(d, +v, past())
    if (p === 'tee') {
      const t = F.byId(d.course)?.tees?.find((x) => x[0] === v)
      d.tee = d.tee?.name === v || !t ? null : { name: t[0], yards: t[1], rating: t[2], slope: t[3] }
    }
    draw()
  })
  box.addEventListener('input', (e) => {
    if (e.target.id !== 'gd-pick') return
    query = e.target.value
    fields.querySelector('.gd-picks').innerHTML = picks()
  })
  box.addEventListener('submit', (e) => {
    e.preventDefault()
    if (picking) {
      const found = F.searchCourses(query)
      if (query.trim() && found.length === 1) setCourse(found[0])
      return
    }
    start(d)
  })
  draw()
  return { setup: true, owns: (el) => box.contains(el), close() {} }
}

// ---- 一洞一屏 ----
export function playView(main, { draft: d, rounds, keep, openSheet, closeSheet, finish, leave, more, drop }) {
  let at = D.resumeAt(d)
  let grid = false
  const past = F.at(rounds, { course: d.course, name: d.name || ' ' })
  const history = F.holeHistory(past)
  main.innerHTML = '<div class="gd-play"></div>'
  const box = main.querySelector('.gd-play')

  const status = () => (navigator.onLine ? '草稿存在这台设备上' : '没有网，草稿存在这台设备上')
  const past3 = (hole) => {
    const h = history.find((x) => x.hole === hole)
    return h ? `你最好 ${h.best}，平均 ${h.average}` : ''
  }
  function draw() {
    const h = d.card[at]
    const sum = F.cardSum(d.card)
    const last = at === d.card.length - 1
    const guess = F.parOf(F.byId(d.course), h.hole) === null && !past.some((r) => r.card?.some((x) => x.hole === h.hole && x.score))
    const quick = D.quickScores(h.par)
    const odd = h.score !== null && !quick.some(([n]) => n === h.score)
    box.innerHTML = `<header>
        <button type="button" class="gd-back" data-p="leave" aria-label="先回首页，草稿留着">${icons.back}</button>
        <div><b>${esc(d.name)}</b><small id="gd-status">${status()}</small></div>
        <button type="button" class="gd-link" data-p="undo"${d.undo?.length ? '' : ' disabled'}>撤回</button></header>
      <button type="button" class="gd-total" data-p="grid" aria-expanded="${grid}" aria-label="看每一洞">
        <span><b class="gd-num">${sum.done ? sum.score : '—'}</b><small>${sum.done ? (sum.over === 0 ? '平标准杆' : `${sum.over > 0 ? '+' : '−'}${Math.abs(sum.over)}`) : '还没记'}</small></span>
        <span class="gd-prog"><i style="width:${(sum.done / d.card.length) * 100}%"></i></span><small>${sum.done}/${d.card.length} 洞</small></button>
      ${grid ? `<div class="gd-grid" role="group" aria-label="选一个洞">${d.card.map((x, i) => `<button type="button" data-p="at" data-v="${i}" aria-pressed="${i === at}" class="${x.score ? 'd' + Math.max(-2, Math.min(2, x.score - x.par)) : ''}" aria-label="第 ${x.hole} 洞，${x.score ? `${x.score} 杆` : '还没记'}"><small>${x.hole}</small><b class="gd-num">${x.score ?? '·'}</b></button>`).join('')}</div>` : ''}
      <div class="gd-now"><h2>第 ${h.hole} 洞</h2>${seg('par', [[3, '3'], [4, '4'], [5, '5']].map(([v, t]) => [v, t, `标准杆 ${t}`]), h.par)}</div>
      <p class="gd-hint">${odd ? F.holeName(h) : guess ? '标准杆没查到，照记分牌改' : past3(h.hole) || `标准杆 ${h.par}`}</p>
      <div class="gd-quick" role="group" aria-label="这一洞几杆">${quick.map(([n, name]) => `<button type="button" data-p="score" data-v="${n}" aria-pressed="${h.score === n}"><b class="gd-num">${n}</b><small>${name}</small></button>`).join('')}</div>
      <div class="gd-other"><button type="button" data-p="bump" data-v="-1" aria-label="少一杆"${h.score !== null && h.score <= 1 ? ' disabled' : ''}>${icons.minus}</button><span>${odd ? `<b class="gd-num">${h.score}</b> 杆` : '别的杆数'}</span><button type="button" data-p="bump" data-v="1" aria-label="多一杆">${icons.plus}</button></div>
      <div class="gd-lab"><span>推杆</span>${seg('putts', [0, 1, 2, 3, 4].map((n) => [n, n === 4 ? '4+' : n, `${n} 推`]), h.putts !== null && h.putts > 4 ? 4 : h.putts)}</div>
      ${h.par > 3 ? `<div class="gd-lab"><span>开球上球道</span>${seg('fairway', [['true', '上了'], ['false', '没上']], h.fairway)}</div>` : ''}
      <div class="gd-lab"><span>罚杆</span><div class="gd-count"><button type="button" data-p="penalty" data-v="-1" aria-label="罚杆减一"${h.penalty ? '' : ' disabled'}>${icons.minus}</button><b class="gd-num">${h.penalty}</b><button type="button" data-p="penalty" data-v="1" aria-label="罚杆加一">${icons.plus}</button></div></div>
      <input type="text" class="gd-jot" maxlength="120" placeholder="这一洞记一句（可以不写）" aria-label="这一洞记一句" value="${esc(h.note ?? '')}" autocomplete="off">
      <button type="button" class="gd-link" data-p="end">${sum.done === d.card.length ? '打完了，存这一场' : '提前结束'}</button>
      <footer><button type="button" class="gd-ghost" data-p="go" data-v="-1"${at === 0 ? ' disabled' : ''}>上一洞</button><button type="button" class="gd-cta" data-p="${last ? 'end' : 'go'}" data-v="1">${last ? '打完了' : `第 ${d.card[at + 1].hole} 洞`}</button></footer>`
  }
  const save = () => {
    d.at = at
    keep(d)
  }
  function press(e) {
    const b = e.target.closest('[data-p]')
    if (!b || b.disabled) return
    const { p, v } = b.dataset
    jot()
    if (p === 'leave') return leave()
    if (p === 'end') return end()
    if (p === 'grid') grid = !grid
    if (p === 'at') {
      at = +v
      grid = false
    }
    if (p === 'go') at = Math.min(d.card.length - 1, Math.max(0, at + +v))
    if (p === 'score') D.setScore(d, at, d.card[at].score === +v ? null : +v)
    if (p === 'bump') D.bump(d, at, +v)
    if (p === 'par') D.setPar(d, at, +v)
    if (p === 'putts') D.setPutts(d, at, +v)
    if (p === 'fairway') D.setFairway(d, at, v === 'true')
    if (p === 'penalty') D.setPenalty(d, at, +v)
    if (p === 'undo') {
      const i = D.undo(d)
      if (i >= 0) at = i
    }
    save()
    const key = `[data-p="${p}"][data-v="${v}"]`
    draw()
    if (p === 'go' || p === 'at') {
      window.scrollTo(0, 0)
      main.scrollTop = 0
    }
    if (v !== undefined) box.querySelector(key)?.focus({ preventScroll: true })
  }
  // 写的那句在离开这一洞之前收好
  function jot() {
    const el = box.querySelector('.gd-jot')
    if (!el) return
    const text = el.value.trim()
    if (text === (d.card[at].note ?? '')) return
    if (text) d.card[at].note = text
    else delete d.card[at].note
    save()
  }

  // ---- 打完了 ----
  function end() {
    const how = D.ending(d)
    if (how.kind === 'none') {
      openSheet(`<div class="gd-ask"><h3>一洞都还没记</h3><p>要不记了，还是接着打？</p><button type="button" class="gd-cta" data-close>接着打</button><button type="button" class="gd-ghost" data-end="drop">这场不记了</button></div>`, onEnd)
      return
    }
    const sum = F.cardSum(d.card)
    const minutes = d.minutes ?? D.playedFor(d)
    const what = {
      full: `${sum.score} 杆，${sum.over === 0 ? '正好标准杆' : `比标准杆${sum.over > 0 ? '多' : '少'} ${Math.abs(sum.over)}`}`,
      nine: `${how.start === 1 ? '前九' : '后九'}打了 ${sum.score} 杆`,
      part: `记了 ${how.done} 个洞，${sum.score} 杆`,
    }[how.kind]
    openSheet(
      `<form class="gd-ask gd-end"><h3>${what}</h3>
      ${how.kind === 'part' ? `<p>第 ${how.missing.length > 6 ? `${how.missing.slice(0, 6).join('、')} 等 ${how.missing.length} 个` : how.missing.join('、')} 洞没记。可以先存一部分，总杆数空着，不算进最好和平均。</p>` : ''}
      <label class="gd-text-in"><span class="gd-lab"><span>打得好的</span></span><input type="text" name="good" maxlength="300" value="${esc(d.good)}" placeholder="哪怕只有一杆"></label>
      <label class="gd-text-in key"><span class="gd-lab"><span>下次记住</span></span><input type="text" name="next" maxlength="200" value="${esc(d.next)}" placeholder="下次来之前会提醒你"></label>
      <label class="gd-text-in"><span class="gd-lab"><span>打了多久（分钟）</span></span><input type="text" inputmode="numeric" name="minutes" maxlength="3" value="${minutes ?? ''}" placeholder="可以不填"></label>
      ${how.kind === 'nine' ? '<button type="submit" class="gd-cta" value="nine">存成 9 洞</button>' : `<button type="submit" class="gd-cta">${how.kind === 'part' ? '先存这些' : '存好，看复盘'}</button>`}
      <button type="button" class="gd-ghost" data-end="more">加照片，多写几句</button>
      <button type="button" class="gd-link" data-close>还没打完，接着记</button></form>`,
      onEnd
    )
    const form = document.querySelector('.gd-end')
    form.addEventListener('submit', async (e) => {
      e.preventDefault()
      read(form)
      if (how.kind === 'nine') {
        d.holes = 9
        D.relay(d, { start: how.start })
        d.spare = []
      }
      const button = form.querySelector('[type=submit]')
      button.disabled = true
      if (await finish(d)) closeSheet()
      else button.disabled = false
    })
  }
  function read(form) {
    const said = (name) => form.querySelector(`[name="${name}"]`).value.trim()
    d.good = said('good')
    d.next = said('next')
    const n = parseInt(said('minutes'), 10)
    d.minutes = n >= 10 && n <= 900 ? n : null
    save()
  }
  async function onEnd(e) {
    const b = e.target.closest('[data-end]')
    if (!b) return
    const form = document.querySelector('.gd-end')
    if (form) read(form)
    closeSheet()
    if (b.dataset.end === 'more') more()
    if (b.dataset.end === 'drop') drop()
  }

  const net = () => {
    const el = box.querySelector('#gd-status')
    if (el) el.textContent = status()
  }
  box.addEventListener('click', press)
  box.addEventListener('change', jot)
  addEventListener('online', net)
  addEventListener('offline', net)
  addEventListener('pagehide', jot)
  draw()
  return {
    id: d.id,
    playing: true,
    owns: (el) => box.contains(el),
    close() {
      jot()
      removeEventListener('online', net)
      removeEventListener('offline', net)
      removeEventListener('pagehide', jot)
    },
  }
}
