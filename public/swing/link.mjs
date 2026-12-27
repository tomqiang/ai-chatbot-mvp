// 挥杆和练习连起来：和上次比、同一天同一支杆的球、属于哪次练习。只拼文字，不碰网络，测试也能用。
import { compareSwing, change, show } from './compare.mjs'
import { dayName, VIEWS } from './format.mjs'

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
// 挥杆分析里的球杆名字，对到健身记录里的（features/sports/lib/activity.ts 的 clubInLog 是同一张表）
const IN_LOG = { 一号木: ['1号木'], 球道木: ['3号木', '5号木'], 挖起杆: ['A杆', 'S杆', 'L杆'] }
export const clubInLog = (club) => IN_LOG[club] || [club]

/** 这次、上次、平时，三列。只和同一支杆、同一个角度的比。 */
export function compareHtml(session, sessions) {
  const c = compareSwing(session, sessions)
  if (!c.comparable) return `<p class="sw-note">这组的拍摄角度${VIEWS[session.view] === '斜着' ? '是斜着的' : '看不出来'}，不和别的比。从正面或者侧面拍，下次就能比。</p>`
  if (!c.last) return `<p class="sw-note">这是第一组${esc(session.club)}、${esc(VIEWS[session.view])}拍的，下次再录一组就能比。</p>`
  const usual = c.rows.some((r) => r.usual !== null)
  const cell = (r, v, n) => `<td>${show(r, v)}${v === null ? '' : `<small>${n} 杆</small>`}</td>`
  return `<div class="sw-scroll"><table class="sw-compare"><caption>和上次比（${esc(session.club)}，${esc(VIEWS[session.view])}）</caption><thead><tr><th></th><th>这次</th><th>${esc(dayName(c.last.date))}</th>${usual ? '<th>平时</th>' : ''}</tr></thead><tbody>${c.rows
    .map((r) => `<tr><th scope="row">${r.name}${change(r) ? `<small>${change(r)}</small>` : ''}</th>${cell(r, r.now, r.of)}${cell(r, r.was, r.wasOf)}${usual ? cell(r, r.usual, r.usualOf) : ''}</tr>`)
    .join('')}</tbody></table></div><p class="sw-note">都是中位数，可能不准的几杆没算。变大变小不代表变好变差。</p>`
}

/** 同一天、同一支杆在健身记录里的球。 */
export function ballsHtml(session, desk) {
  const rows = clubInLog(session.club).flatMap((name) => (desk.clubs || []).filter((c) => c.club === name).flatMap((c) => c.days.filter((d) => d.date === session.date)))
  if (!rows.length) return ''
  return rows
    .map((d) => {
      const bits = [d.carry === null ? '' : `落点距离 ${d.carry} ${d.unit}（${d.shots} 球）`, d.sided >= 5 ? `${d.sided} 球里偏右 ${d.right}、偏左 ${d.left}` : ''].filter(Boolean)
      return bits.length ? `<p class="sw-ball"><b>同一天的${esc(d.club)}</b>${esc(bits.join('，'))}。</p>` : ''
    })
    .join('')
}

/** 一组挥杆现在连着什么、能连什么。只有当天刚好一次练习时才建议。 */
export function linkState(session, desk) {
  const link = (desk.links || []).find((l) => l.swing === session.id) || null
  const far = (d) => Math.abs(Date.parse(d + 'T12:00') - Date.parse(session.date + 'T12:00')) / 864e5
  const practices = (desk.practices || []).filter((p) => far(p.date) <= 3 || p.key === link?.to)
  const plans = (desk.plans || []).filter((p) => !p.matched && p.status !== 'skipped' && p.date === session.date)
  const rounds = (desk.rounds || []).filter((r) => r.date >= session.date).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 5)
  const same = practices.filter((p) => p.date === session.date)
  const to = link?.to ? practices.find((p) => p.key === link.to) || null : null
  const plan = link?.plan ? (desk.plans || []).find((p) => p.id === link.plan) || null : null
  const round = link?.round ? (desk.rounds || []).find((r) => r.key === link.round) || null : null
  return { link, to, plan, round, practices, plans, rounds, suggest: !link && same.length === 1 && !plans.length ? same[0] : null }
}

const named = (p) => `${dayName(p.date)}${p.detail ? `，${p.detail}` : ''}`
export function linkHtml(session, desk, open = false) {
  const s = linkState(session, desk)
  const now = [s.to && `练习：${named(s.to)}`, s.plan && !s.to && `计划：${s.plan.title}`, s.link?.objective && `在练：${s.link.objective}`, s.round && `之后打的：${dayName(s.round.date)} ${s.round.name}`].filter(Boolean)
  const id = esc(session.id)
  const line = now.length ? `<p class="sw-ball">${esc(now.join('。'))}。</p>` : ''
  if (!open) return `${line}<button class="sw-text" data-link="${id}">${now.length ? '改关联' : '关联练习记录'}</button>`
  const chosen = s.link?.to || (s.link?.plan ? `plan:${s.link.plan}` : s.suggest?.key || '')
  const option = (value, text, on) => `<option value="${esc(value)}"${on ? ' selected' : ''}>${esc(text)}</option>`
  const none = !s.practices.length && !s.plans.length
  return `<form class="sw-link" data-for="${id}">
    ${none ? '<p class="sw-note">前后三天没有高尔夫练习。先在健身记录里记一笔，或者从运动教练安排一次，再回来关联。</p>' : `<label>哪次练习<select name="to">${option('', '不关联', !chosen)}${s.practices.map((p) => option(p.key, named(p) + (p.key === s.suggest?.key ? '（建议）' : ''), p.key === chosen)).join('')}${s.plans.map((p) => option(`plan:${p.id}`, `计划：${p.title}`, `plan:${p.id}` === chosen)).join('')}</select></label>`}
    <label>在练什么<input name="objective" maxlength="120" value="${esc(s.link?.objective || session.note || '')}" placeholder="可以不填"></label>
    ${s.rounds.length ? `<label>练完以后打的哪一场<select name="round">${option('', '还没打', !s.link?.round)}${s.rounds.map((r) => option(r.key, `${dayName(r.date)} ${r.name}${r.score ? `，${r.score} 杆` : ''}`, r.key === s.link?.round)).join('')}</select></label>` : ''}
    <div class="sw-row"><button type="submit" class="sw-ok">存好</button><button type="button" data-shut>不改了</button></div></form>`
}

/** 表单里选的变成要发出去的那一份。 */
export function linkFrom(session, values) {
  const to = values.to || ''
  const plan = to.startsWith('plan:') ? to.slice(5) : null
  return { swing: session.id, to: plan ? null : to || null, plan, round: values.round || null, objective: (values.objective || '').trim() }
}
