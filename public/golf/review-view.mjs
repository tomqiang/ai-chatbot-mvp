// 赛后复盘、上次在这里、理想一轮的样子。数字都从 review.mjs 来，这里只管画。
import * as F from './format.mjs'
import * as R from './review.mjs'

const { esc } = F
const more = (n) => (n === 0 ? '一样' : `${n > 0 ? '多' : '少'} ${Math.abs(n)} 杆`)
const over = (n) => (n === 0 ? '正好标准杆' : `比标准杆${n > 0 ? '多' : '少'} ${Math.abs(n)}`)
const facts = (list) => `<div class="gd-facts">${list.map(([n, t]) => `<div><b class="gd-num">${n}</b><small>${t}</small></div>`).join('')}</div>`
const lines = (list) => `<dl class="gd-dl">${list.filter((x) => x[1]).map(([t, v]) => `<div><dt>${t}</dt><dd>${v}</dd></div>`).join('')}</dl>`

/** 一场的复盘。没有逐洞记分的只说和以前比。 */
export function reviewHtml(r, rounds) {
  const c = R.compare(r, rounds)
  const versus = c
    ? `<section class="gd-card"><h3>和以前比</h3><p>比上次（${F.showDate(c.last.date)}，${c.last.score} 杆）${more(c.last.diff)}${c.of > 1 ? `，比最近 ${c.of} 场平均 ${c.average} 杆${more(c.diff)}` : ''}。</p><p class="gd-sub">${esc(c.how)}。</p></section>`
    : ''
  if (!R.hasCard(r)) return versus
  const s = R.stats(r)
  const chances = R.opportunities([r])
  const count = [
    [s.birdies, '小鸟起'],
    [s.pars, '标准杆'],
    [s.bogeys, '柏忌'],
    [s.doubles, '双柏忌'],
    [s.worse, '更多'],
  ]
  return `${s.soFar ? `<p class="gd-verdict">记了 ${s.holes} 个洞，${s.soFar.score} 杆，${over(s.soFar.over)}。没记完的场不算进最好和平均。</p>` : ''}
    <section class="gd-card"><h3>打得怎么样</h3>${facts(count)}
      ${lines([
        ['前九、后九', s.front && s.back ? `${s.front.score}、${s.back.score}` : ''],
        ['推杆', s.putts ? `${s.putts.total} 推，平均每洞 ${s.putts.average}${s.putts.of < s.holes ? `（记了 ${s.putts.of} 洞）` : ''}${s.putts.three ? `，三推 ${s.putts.three} 次` : '，没有三推'}` : ''],
        ['罚杆', s.penalty ? `${s.penalty} 杆` : ''],
        ['上球道', R.share(s.fairways)],
        ['标准杆上果岭', R.share(s.greens)],
        ...s.byPar.map((p) => [`${p.par} 杆洞`, `平均 ${p.average}（${p.count} 洞）`]),
        ['最好的洞', s.best.map((h) => `第 ${h.hole} 洞${F.holeName(h)}`).join('，')],
        ['最难的洞', s.worst.map((h) => `第 ${h.hole} 洞 ${h.score} 杆`).join('，')],
      ])}</section>
    ${chances.length ? `<section class="gd-card gd-chance"><h3>最值得改善的</h3>${chances.map((o) => `<div><b>${o.title}</b><p>${esc(o.fact)}</p>${o.save ? `<p class="gd-sub">${esc(R.ifSaved(o, s.full ? s.score : null))}</p>` : ''}</div>`).join('')}</section>` : s.holes < 6 ? '' : '<p class="gd-sub">这场没有哪一项特别拖后腿。</p>'}
    ${versus}`
}

/** 开打前看一眼。reminders 里没做到的提醒可以点「做到了」。 */
export function lastTimeHtml(rounds, place, { heading = '上次在这里' } = {}) {
  const t = R.lastTime(rounds, place)
  if (!t) return ''
  const score = [t.last.score ? `${t.last.score} 杆` : '', t.best && t.of > 1 ? `最好 ${t.best}` : '', t.average && t.of > 1 ? `最近 ${t.of} 场平均 ${t.average}` : ''].filter(Boolean).join('，')
  return `${t.reminders.length ? `<section class="gd-next">${t.reminders.map((m) => `<div><small>${F.showDate(m.date)}写的下次记住</small><p>${esc(m.text)}</p><button type="button" class="gd-done" data-reminder="${m.id}">做到了，不用再提醒</button></div>`).join('')}</section>` : ''}
    <section class="gd-card"><div class="gd-line"><h3>${heading}</h3><small>${F.showDate(t.last.date)}</small></div>
      ${score ? `<p>${score}。</p>` : ''}
      ${t.hard.length ? `<p>${t.hard.map((h) => `第 ${h.hole} 洞最近 ${h.times} 次平均比标准杆多 ${h.over} 杆`).join('；')}。</p>` : ''}
      ${t.last.note || t.last.good ? `<p class="gd-quote">${esc((t.last.note || t.last.good).slice(0, 120))}</p>` : ''}
      ${!score && !t.hard.length && !t.last.note && !t.last.good ? '<p class="gd-sub">上次没记杆数和文字。</p>' : ''}</section>`
}

/** 最近 30 天练完的，最多两次：练了什么、数过几球、管用的那句。 */
export function trainedHtml(desk) {
  const list = (desk.plans ?? []).filter((p) => p.status === 'completed' && p.practice && (Date.parse(desk.today) - Date.parse(p.date)) / 864e5 <= 30).slice(0, 2)
  if (!list.length) return ''
  return `<section class="gd-card"><h3>最近练的</h3>${list
    .map((p) => {
      const did = p.practice.blocks.filter((b) => b.done && b.of).map((b) => `${b.title} ${b.hit ?? 0}/${b.of}`).join('，')
      return `<p><a class="gd-link" href="/apps/workout/coach/practice/${p.id}">${F.showDate(p.date)}${esc(p.title)}</a>${did ? `：${esc(did)}` : ''}${p.practice.keep ? `。管用的：${esc(p.practice.keep)}` : ''}</p>`
    })
    .join('')}</section>`
}

/** 我的理想一轮。一个球场有几种打法（发球台、前后九）时可以切换。 */
export function idealHtml(rounds, place, at = 0) {
  const kinds = R.setups(rounds, place)
  if (!kinds.length) return ''
  const pick = kinds[Math.min(at, kinds.length - 1)]
  const x = R.ideal(rounds, { ...place, ...pick })
  if (!x || x.rounds < 2) return ''
  return `<section class="gd-card"><h3>我的理想一轮</h3>
    ${kinds.length > 1 ? `<div class="gd-chips">${kinds.map((k, i) => `<button type="button" class="gd-chip" data-ideal="${i}" aria-pressed="${k === pick}">${esc(R.setupName(k))}</button>`).join('')}</div>` : ''}
    ${x.total !== null ? facts([[x.total, '理想一轮'], [x.best ?? '—', '实际最好'], [x.gap ?? '—', '差几杆']]) : `<p>还差 ${x.missing.length} 个洞没有成绩：第 ${x.missing.join('、')} 洞。</p>`}
    <div class="gd-holes">${x.holes.map((h) => `<div class="${h.score < h.par ? 'bird' : ''}"><small>第 ${h.hole} 洞</small><b class="gd-num">${h.score}</b><small>par ${h.par}</small></div>`).join('')}</div>
    <p class="gd-sub">把每个洞打过的最好成绩拼起来，来自 ${x.dates} 个不同的日子，不是真的打过这样一场。</p></section>`
}
