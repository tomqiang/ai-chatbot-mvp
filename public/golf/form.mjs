// 记一场。只有球场和日期是必填，别的都能空着；边写边存草稿，写到一半关掉也不会丢。
// 逐洞记分打开后可以在场上边打边记。
import { COURSES } from './courses.mjs'
import * as F from './format.mjs'
import { icons } from './art.mjs'
import * as D from './draft.mjs'

const { esc } = F
export const MAX_PHOTOS = 4

const SHORT = [60, 90, 120] // 短场走一圈
const MINUTES = { 9: [120, 150, 180], 18: [240, 270, 300] }
const ASKS = ['推杆怎么样', '哪一杆最想再看一遍', '丢分丢在哪', '天气和场地', '和谁聊了什么']

export function photoSize(w, h, max) {
  const k = Math.min(1, max / Math.max(w, h))
  return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))]
}

async function shrink(file) {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const draw = (max, quality, limit) => {
      const canvas = document.createElement('canvas')
      let side = max
      for (let i = 0; i < 6; i++) {
        ;[canvas.width, canvas.height] = photoSize(img.naturalWidth, img.naturalHeight, side)
        const pen = canvas.getContext('2d')
        pen.fillStyle = '#fff'
        pen.fillRect(0, 0, canvas.width, canvas.height)
        pen.drawImage(img, 0, 0, canvas.width, canvas.height)
        const data = canvas.toDataURL('image/jpeg', quality)
        if (data.length <= limit) return data
        side = Math.round(side * 0.8)
      }
      throw new Error('照片太大')
    }
    return { src: draw(1280, 0.76, 1_300_000), thumb: draw(720, 0.66, 220_000) }
  } finally {
    URL.revokeObjectURL(url)
  }
}

export function formView(main, { draft: d, editing, rounds, say, ask, keep, keepPhotos, cancel, save }) {
  const others = rounds.filter((r) => r.id !== d.id)
  let picking = !d.name
  let query = ''
  let hole = 0 // 正在记第几格
  let dirty = false
  let busy = false
  let live = true
  let timer = 0
  const course = () => F.byId(d.course)
  const past = () => F.at(others, { course: d.course, name: d.name || ' ' })

  function touch(now = false) {
    dirty = true
    clearTimeout(timer)
    if (now) keep(d)
    else timer = setTimeout(() => keep(d), 400)
  }

  // ---- 画 ----
  main.innerHTML = `<form class="gd-form" novalidate><header><button type="button" class="gd-link" data-f="cancel">取消</button><h2>${editing ? '改一改' : '记一场'}</h2><span></span></header><div class="gd-fields"></div></form>`
  const box = main.querySelector('.gd-form')
  const fields = box.querySelector('.gd-fields')

  const seg = (name, list, value) => `<div class="gd-seg" role="group">${list.map(([v, text]) => `<button type="button" data-f="${name}" data-v="${v}" aria-pressed="${String(v) === String(value)}">${text}</button>`).join('')}</div>`

  function pickList() {
    const recent = [...new Map(others.map((r) => [r.course ?? r.name, r])).values()].slice(0, 5)
    const found = F.searchCourses(query)
    const typed = query.trim()
    const item = (c) => `<button type="button" class="gd-row" data-f="pick" data-v="${c.id}"><span><b>${esc(c.name)}</b><small>${esc(c.city)}，${c.holes} 洞</small></span></button>`
    return `${typed && !COURSES.some((c) => c.name.toLowerCase() === typed.toLowerCase()) ? `<button type="button" class="gd-row" data-f="custom"><span><b>${esc(typed)}</b><small>用这个名字，不在地图上也能记</small></span></button>` : ''}
      ${!typed && recent.length ? `<h3>最近打过</h3>${recent.map((r) => (r.course ? item(F.byId(r.course)) : `<button type="button" class="gd-row" data-f="again-name" data-v="${esc(r.name)}"><span><b>${esc(r.name)}</b></span></button>`)).join('')}<h3>全部球场</h3>` : ''}${found.map(item).join('')}`
  }

  function compare() {
    const sum = d.useCard ? F.cardSum(d.card) : null
    const score = sum?.full ? sum.score : d.score
    if (!score) return sum?.done ? `记了 ${sum.done} 个洞，${sum.score} 杆，${sum.over === 0 ? '正好标准杆' : `比标准杆${sum.over > 0 ? '多' : '少'} ${Math.abs(sum.over)}`}` : '没数就空着，也能存'
    const r = { ...d, score, createdAt: '9', card: d.useCard ? d.card : [] }
    const par = F.roundPar(r)
    const last = F.versusLast(r, others)
    return [par ? (score === par ? '正好标准杆' : `比标准杆${score > par ? '多' : '少'} ${Math.abs(score - par)}`) : '', last === null ? '' : last === 0 ? '和上次一样' : `比上次${last > 0 ? '多' : '少'} ${Math.abs(last)}`].filter(Boolean).join('，') || '记下了'
  }

  function scoreBox() {
    const sum = d.useCard ? F.cardSum(d.card) : null
    const auto = sum?.full
    const score = auto ? sum.score : d.score
    return `<div class="gd-lab"><span>总杆数</span>${auto ? '<small>按记分卡加出来的</small>' : ''}</div><div class="gd-stepper"><button type="button" data-f="score" data-v="-1" aria-label="少一杆"${auto ? ' disabled' : ''}>${icons.minus}</button><input class="gd-num" id="gd-score" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="3" aria-label="总杆数" placeholder="—" value="${score ?? ''}"${auto ? ' readonly' : ''}><button type="button" data-f="score" data-v="1" aria-label="多一杆"${auto ? ' disabled' : ''}>${icons.plus}</button></div><p class="gd-hint" id="gd-compare" aria-live="polite">${compare()}</p>`
  }

  function cardBox() {
    if (!d.useCard) return `<button type="button" class="gd-ghost gd-wide" data-f="card-on">逐洞记分<small>场上边打边记，能看出每洞的强弱</small></button>`
    const h = d.card[hole]
    const small = (name, value, min) => `<div class="gd-count"><button type="button" data-f="hole" data-k="${name}" data-v="-1" aria-label="${name === 'putts' ? '推杆' : name === 'score' ? '杆数' : '罚杆'}减一"${value !== null && value <= min ? ' disabled' : ''}>${icons.minus}</button><b class="gd-num">${value ?? '—'}</b><button type="button" data-f="hole" data-k="${name}" data-v="1" aria-label="${name === 'putts' ? '推杆' : name === 'score' ? '杆数' : '罚杆'}加一">${icons.plus}</button></div>`
    const best = F.holeHistory(past()).find((x) => x.hole === h.hole)
    const c = course()
    const total = d.card.reduce((n, x) => n + x.par, 0)
    const guess = F.parOf(c, h.hole) === null && !past().some((r) => r.card?.some((x) => x.hole === h.hole && x.score))
    return `<div class="gd-lab"><span>记分卡</span><button type="button" class="gd-link" data-f="card-off">不逐洞记了</button></div>
      ${d.holes === 9 && c?.holes !== 9 ? seg('start', [[1, '前九'], [10, '后九']], d.card[0].hole) : ''}
      ${aside()}
      <div class="gd-grid" role="group" aria-label="选一个洞">${d.card.map((x, i) => `<button type="button" data-f="at" data-v="${i}" aria-pressed="${i === hole}" class="${x.score ? 'd' + Math.max(-2, Math.min(2, x.score - x.par)) : ''}" aria-label="第 ${x.hole} 洞，${x.score ? `${x.score} 杆` : '还没记'}"><small>${x.hole}</small><b class="gd-num">${x.score ?? '·'}</b></button>`).join('')}</div>
      <div class="gd-hole"><div class="gd-line"><h3>第 ${h.hole} 洞</h3><small>${h.score ? F.holeName(h) : best ? `你最好 ${best.best}，平均 ${best.average}` : ''}</small></div>
        <div class="gd-lab"><span>标准杆${guess ? '<small>没查到，照记分卡改</small>' : ''}</span>${seg('par', [[3, '3'], [4, '4'], [5, '5']], h.par)}</div>
        <div class="gd-lab"><span>杆数</span>${small('score', h.score, 1)}</div>
        <div class="gd-lab"><span>推杆</span>${small('putts', h.putts, 0)}</div>
        ${h.par > 3 ? `<div class="gd-lab"><span>开球上球道</span>${seg('fairway', [['true', '上了'], ['false', '没上']], h.fairway)}</div>` : ''}
        <div class="gd-lab"><span>罚杆</span>${small('penalty', h.penalty, 0)}</div>
        <button type="button" class="gd-cta" data-f="next-hole"${hole === d.card.length - 1 ? ' hidden' : ''}>下一洞</button></div>
      ${c && total !== c.par && d.holes === c.holes ? `<p class="gd-hint">各洞标准杆加起来是 ${total}，这个球场是 ${c.par}，看看哪一洞不对。</p>` : ''}`
  }

  // 换了洞数以后暂时排不进来的成绩，说清楚还在
  function aside() {
    const left = D.leftOut(d)
    if (!left.length) return ''
    const back = d.holes === 9 && course()?.holes !== 9
    return `<p class="gd-hint">${left.length > 3 ? `第 ${left[0].hole} 到 ${left.at(-1).hole} 洞里有 ${left.length} 个` : `第 ${left.map((h) => h.hole).join('、')} 洞`}的成绩先收着，没算进来。${back ? '选 18 洞或者另外九洞就回来。' : '换回原来的球场就回来。'}</p>`
  }

  const photosBox = () => `<div class="gd-lab"><span>照片</span><small>最多 ${MAX_PHOTOS} 张</small></div><div class="gd-shots">${d.photos.map((p) => `<div><img src="${esc(p.src)}" alt="选好的照片"><button type="button" data-f="drop" data-v="${p.id}" aria-label="去掉这张照片">${icons.close}</button></div>`).join('')}${d.photos.length < MAX_PHOTOS ? `<label class="gd-add${busy ? ' busy' : ''}">${busy ? '处理中' : icons.plus}<input type="file" accept="image/*" multiple aria-label="加照片"></label>` : ''}</div>`

  // 18 洞的场选了 9 洞，可能打的是旁边那个 9 洞场
  function holesBox() {
    const c = course()
    const short = d.holes === 9 && c?.holes === 18 ? F.siblings(c).filter((x) => x.holes === 9) : []
    return seg('holes', [[9, '9 洞'], [18, '18 洞']], d.holes) + short.map((x) => `<button type="button" class="gd-link" data-f="pick" data-v="${x.id}">打的是 ${esc(x.name.split(' · ')[1] ?? x.name)}</button>`).join('')
  }

  function minutesBox() {
    const c = course()
    const list = d.holes === 9 && c?.holes === 9 && c.par <= 30 ? SHORT : (MINUTES[d.holes] ?? MINUTES[18])
    const odd = d.minutes && !list.includes(d.minutes)
    return `<div class="gd-lab"><span>打了多久</span><small>健身记录按时长算消耗</small></div>${seg('minutes', [...list.map((m) => [m, F.hours(m)]), ...(odd ? [[d.minutes, F.hours(d.minutes)]] : [])], d.minutes)}`
  }

  function teeBox() {
    const tees = course()?.tees ?? []
    if (!tees.length && !d.tee) return ''
    const list = tees.map(([name, yards]) => [name, `${esc(name)}<small>${yards}</small>`])
    if (d.tee && !tees.some((t) => t[0] === d.tee.name)) list.push([d.tee.name, esc(d.tee.name)])
    return `<div class="gd-lab"><span>发球台</span><small>选了才能估差点</small></div>${seg('tee', list, d.tee?.name)}`
  }

  const text = (name, title, hint, max, rows) => `<label class="gd-text-in${name === 'next' ? ' key' : ''}"><span class="gd-lab"><span>${title}</span></span><textarea name="${name}" rows="${rows}" maxlength="${max}" placeholder="${hint}">${esc(d[name])}</textarea></label>`
  const toggle = (name, title, hint, off = false) => `<label class="gd-switch"><span>${title}<small>${hint}</small></span><input type="checkbox" role="switch" name="${name}"${d[name] ? ' checked' : ''}${off ? ' disabled' : ''}></label>`

  function draw() {
    if (picking) {
      fields.innerHTML = `<label class="gd-search">${icons.search}<input type="search" id="gd-pick" placeholder="在哪个球场打的" value="${esc(query)}" aria-label="找球场" autocomplete="off"></label><div class="gd-picks">${pickList()}</div>`
      return
    }
    const old = editing ? rounds.find((r) => r.id === d.id) : null
    fields.innerHTML = `
      <div class="gd-where"><span><b>${esc(d.name)}</b><small>${course() ? esc(course().city) : '不在地图上'}</small></span><button type="button" class="gd-link" data-f="change">换球场</button></div>
      <div class="gd-when"><label><span class="gd-sr">日期</span><input type="date" name="date" value="${d.date}" max="${F.today()}" required></label><div id="gd-holes">${holesBox()}</div></div>
      <section id="gd-scorebox">${scoreBox()}</section>
      <section id="gd-cardbox">${cardBox()}</section>
      <section id="gd-minutes">${minutesBox()}</section>
      ${text('good', '今天打得好的', '哪怕只有一杆，写下来', 300, 2)}
      ${text('note', '那天怎么样', ASKS[+d.date.slice(8) % ASKS.length] + '？随便写两句', 1000, 3)}
      ${text('next', '下次记住', '下次来之前会放在最上面提醒你', 200, 2)}
      <section id="gd-photobox">${photosBox()}</section>
      <details class="gd-more"${d.mates || d.again || d.tee || d.moments.length ? ' open' : ''}><summary>再多记一点</summary>
        <label class="gd-text-in"><span class="gd-lab"><span>和谁打的</span></span><input type="text" name="mates" maxlength="80" value="${esc(d.mates)}" placeholder="几个人用顿号隔开" autocomplete="off"></label>
        <div id="gd-tees">${teeBox()}</div>
        <div class="gd-lab"><span>还想再来吗</span></div><div id="gd-again">${seg('again', [['yes', '想'], ['ok', '都行'], ['no', '不了']], d.again)}</div>
        <div class="gd-lab"><span>这一场有</span></div><div id="gd-moments">${momentBox()}</div></details>
      <section class="gd-switches">${toggle('toWorkout', '记进健身记录', d.adopt ? '接上那边已经有的那一条' : '自动加一条，改了删了也跟着变')}${toggle('toDiary', '放进布布和一二的日记', old?.toDiary ? '已经放进去了，要改去那边改' : '往那天的随记里加一句话，配一张小图', !!old?.toDiary)}</section>
      <button type="submit" class="gd-cta gd-stick">${editing ? '存好' : '记下来'}</button>`
  }
  const momentBox = () => `<div class="gd-seg">${[['birdie', '小鸟'], ['eagle', '老鹰'], ['ace', '一杆进洞']].map(([v, t]) => `<button type="button" data-f="moment" data-v="${v}" aria-pressed="${d.moments.includes(v)}">${t}</button>`).join('')}</div>`

  const paint = (id, html) => {
    const el = fields.querySelector('#' + id)
    if (!el) return
    const at = el.contains(document.activeElement) ? document.activeElement : null
    const key = at?.dataset?.f ? `[data-f="${at.dataset.f}"]${at.dataset.k ? `[data-k="${at.dataset.k}"]` : ''}${at.dataset.v ? `[data-v="${CSS.escape(at.dataset.v)}"]` : ''}` : null
    el.innerHTML = html
    if (key) el.querySelector(key)?.focus({ preventScroll: true })
  }
  const paintScore = () => paint('gd-scorebox', scoreBox())
  const paintCard = () => paint('gd-cardbox', cardBox())

  function setCourse(c, name) {
    const same = d.course === (c?.id ?? null) && d.name === (c?.name ?? name)
    d.course = c?.id ?? null
    d.name = c?.name ?? name
    if (!same) {
      const last = past()[0]
      // 正在打的 9 洞不因为换球场变成 18 洞
      if (c && !(d.useCard && d.holes === 9)) d.holes = c.holes
      d.tee = last?.tee ?? null
      // 换了球场，已经记的杆数留着，标准杆换成新球场的
      if (d.useCard) D.relay(d, { past: past(), moved: true })
      hole = Math.min(hole, Math.max(0, d.card.length - 1))
    }
    picking = false
    query = ''
    touch(true)
    draw()
  }
  // ---- 按钮 ----
  function onClick(e) {
    const b = e.target.closest('[data-f]')
    if (!b) return
    const v = b.dataset.v
    const f = b.dataset.f
    if (f === 'cancel') {
      if (picking && d.name) {
        picking = false
        return draw()
      }
      clearTimeout(timer)
      if (dirty && !editing) say('草稿留着，回首页能接着记。')
      return cancel(d, dirty)
    }
    if (f === 'change') {
      picking = true
      draw()
      return fields.querySelector('#gd-pick').focus()
    }
    if (f === 'pick') return setCourse(F.byId(v))
    if (f === 'custom') return setCourse(F.searchCourses(query).find((c) => c.name.toLowerCase() === query.trim().toLowerCase()) ?? null, query.trim().slice(0, 80))
    if (f === 'again-name') return setCourse(null, v)
    if (f === 'holes') {
      D.setHoles(d, +v, past())
      hole = Math.min(hole, Math.max(0, d.card.length - 1))
      paint('gd-holes', holesBox())
      paint('gd-minutes', minutesBox())
      paintCard()
      paintScore()
    }
    if (f === 'score') {
      const last = past().find((r) => r.score && F.holesOf(r) === d.holes)?.score
      const par = course() ? (course().holes === d.holes ? course().par : 36) : d.holes === 9 ? 36 : 72
      d.score = d.score ? Math.min(300, Math.max(9, d.score + +v)) : (last ?? par + (d.holes === 9 ? 9 : 20))
      paintScore()
    }
    if (f === 'card-on') {
      d.useCard = true
      hole = 0
      d.holes ??= 18
      if (d.card.length !== (d.holes === 9 ? 9 : 18)) D.relay(d, { past: past() })
      paintCard()
      paintScore()
    }
    if (f === 'card-off') {
      const sum = F.cardSum(d.card)
      if (sum.full) d.score = sum.score
      d.useCard = false
      paintCard()
      paintScore()
    }
    if (f === 'start') {
      if (D.startOf(d) === +v) return
      D.setStart(d, +v, past())
      hole = Math.max(0, d.card.findIndex((h) => !h.score))
      paintCard()
      paintScore()
    }
    if (f === 'at') {
      hole = +v
      paintCard()
    }
    if (f === 'par' || f === 'fairway') {
      const h = d.card[hole]
      if (f === 'par') {
        h.par = +v
        if (h.par === 3) h.fairway = null
      } else h.fairway = h.fairway === (v === 'true') ? null : v === 'true'
      paintCard()
      paintScore()
    }
    if (f === 'hole') {
      const h = d.card[hole]
      const k = b.dataset.k
      if (k === 'score') h.score = h.score === null ? Math.max(1, h.par + (+v > 0 ? 0 : -1)) : Math.min(20, Math.max(1, h.score + +v))
      if (k === 'putts') h.putts = h.putts === null ? 2 : Math.min(10, Math.max(0, h.putts + +v))
      if (k === 'penalty') h.penalty = Math.min(10, Math.max(0, h.penalty + +v))
      paintCard()
      paintScore()
    }
    if (f === 'next-hole') {
      hole = Math.min(d.card.length - 1, hole + 1)
      paintCard()
    }
    if (f === 'minutes') {
      d.minutes = d.minutes === +v ? null : +v
      paint('gd-minutes', minutesBox())
    }
    if (f === 'tee') {
      const t = course()?.tees?.find((x) => x[0] === v)
      d.tee = d.tee?.name === v ? null : t ? { name: t[0], yards: t[1], rating: t[2], slope: t[3] } : d.tee
      paint('gd-tees', teeBox())
    }
    if (f === 'again') {
      d.again = d.again === v ? null : v
      paint('gd-again', seg('again', [['yes', '想'], ['ok', '都行'], ['no', '不了']], d.again))
    }
    if (f === 'moment') {
      d.moments = d.moments.includes(v) ? d.moments.filter((x) => x !== v) : [...d.moments, v]
      paint('gd-moments', momentBox())
    }
    if (f === 'drop') {
      d.photos = d.photos.filter((p) => p.id !== v)
      paint('gd-photobox', photosBox())
      void keepPhotos(d)
    }
    touch()
  }

  function onInput(e) {
    const el = e.target
    if (el.id === 'gd-pick') {
      query = el.value
      fields.querySelector('.gd-picks').innerHTML = pickList()
      return
    }
    if (el.id === 'gd-score') {
      const n = parseInt(el.value.replace(/\D/g, ''), 10)
      d.score = Number.isFinite(n) ? n : null
      fields.querySelector('#gd-compare').textContent = d.score && (d.score < 9 || d.score > 300) ? '看看是不是少按了一位' : compare()
      return touch()
    }
    if (el.type === 'checkbox') d[el.name] = el.checked
    else if (['good', 'note', 'next', 'mates'].includes(el.name)) d[el.name] = el.value
    else if (el.name === 'date') {
      if (el.value) d.date = el.value
    } else return
    touch()
  }

  async function onFiles(e) {
    if (e.target.type !== 'file') return
    const files = [...e.target.files].slice(0, MAX_PHOTOS - d.photos.length)
    if (!files.length) return
    busy = true
    paint('gd-photobox', photosBox())
    for (const file of files) {
      try {
        const small = await shrink(file)
        d.photos = [...d.photos, { id: crypto.randomUUID(), ...small }].slice(0, MAX_PHOTOS)
      } catch {
        say('有一张照片打不开，换一张试试。', true)
      }
    }
    busy = false
    if (!live) return
    paint('gd-photobox', photosBox())
    void keepPhotos(d)
    touch()
  }

  async function onSubmit(e) {
    e.preventDefault()
    if (picking) {
      // 找球场时按回车：只剩一个就选它
      const found = F.searchCourses(query)
      if (query.trim() && found.length === 1) setCourse(found[0])
      return
    }
    if (busy) return say('照片还在处理，等一下再存。')
    if (d.date > F.today()) return say('日期还没到，改一下再存。', true)
    if (d.score !== null && (d.score < 9 || d.score > 300)) {
      fields.querySelector('#gd-score').focus()
      return say('杆数看着不对，改一下再存。', true)
    }
    const left = D.leftOut(d)
    if (left.length) {
      const all = d.holes === 9 && course()?.holes !== 9
      const yes = await ask(`有 ${left.length} 个洞没算进来`, `第 ${left.map((h) => h.hole).join('、')} 洞记过成绩，但现在选的是${d.holes === 9 ? ' 9 洞' : '这个球场'}。`, all ? '一起存成 18 洞' : '不要那几个洞了', all ? '只存这 9 洞' : '先不存')
      if (yes === null || (!all && !yes)) return
      if (all && yes) D.setHoles(d, 18, past())
      else d.spare = []
    }
    busy = true
    const button = fields.querySelector('[type=submit]')
    button.disabled = true
    clearTimeout(timer)
    if (!(await save(d))) {
      busy = false
      button.disabled = false
    }
  }

  // 杆数那一格按回车不要直接提交
  const onKey = (e) => {
    if (e.key === 'Enter' && e.target.id === 'gd-score') {
      e.preventDefault()
      e.target.blur()
    }
  }

  // 打开已有的记分卡时，停在第一个没记的洞
  if (d.useCard) hole = Math.max(0, d.card.findIndex((h) => !h.score))
  draw()
  if (picking && matchMedia('(min-width: 900px)').matches) fields.querySelector('#gd-pick')?.focus()
  box.addEventListener('click', onClick)
  box.addEventListener('input', onInput)
  box.addEventListener('change', onFiles)
  box.addEventListener('submit', onSubmit)
  box.addEventListener('keydown', onKey)

  return {
    id: d.id,
    editing,
    owns: (el) => box.contains(el),
    close() {
      live = false
      if (timer && dirty && !busy) keep(d)
      clearTimeout(timer)
      timer = 0
    },
  }
}
