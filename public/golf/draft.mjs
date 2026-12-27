// 还没存的那一场：换洞数、换前后九、换球场时成绩怎么留，和在场上边打边记的每一步。
// 只动数据，不碰页面，测试直接用。
import * as F from './format.mjs'

const real = (h) => !!(h.score || h.fairway !== null || h.penalty || h.note || (h.putts !== null && h.putts !== undefined))
const scored = (h) => !!h.score

/** 值不值得留着、问一句再丢：写过一个字、记过一洞、放过一张照片都算。自动带出来的球场和发球台不算。 */
export const worth = (d) => !!(d.playing || d.score || d.note || d.good || d.next || d.mates || d.again || d.moments?.length || d.minutes || d.adopt || d.shots || d.photos?.length || (d.card ?? []).some(real) || (d.spare ?? []).some(real))

/** 从第几洞开始：只有 18 洞的场打 9 洞才分前后九。 */
export const startOf = (d) => (d.card[0]?.hole === 10 ? 10 : 1)

/**
 * 按现在选的球场、洞数、前后九重新排记分卡。记过的洞一个不丢：
 * 排不进来的先收在 d.spare 里，换回去就回来。
 */
export function relay(d, { past = [], start = startOf(d), course = F.byId(d.course), moved = false } = {}) {
  const all = new Map([...(d.spare ?? []), ...d.card].map((h) => [h.hole, h]))
  const from = d.holes === 9 && course?.holes !== 9 ? start : 1
  const next = F.blankCard(course, d.holes, from, past).map((h) => {
    const was = all.get(h.hole)
    // 换了球场，标准杆用新球场的；没换就留着自己改过的
    return was ? { ...was, par: moved ? h.par : was.par } : h
  })
  const here = new Set(next.map((h) => h.hole))
  d.card = next
  d.spare = [...all.values()].filter((h) => !here.has(h.hole) && real(h)).sort((a, b) => a.hole - b.hole)
  return d
}

/** 18 改 9 时留哪一半：记得多的那半，一样多就前九。 */
export function busierHalf(d) {
  const n = (from) => [...d.card, ...(d.spare ?? [])].filter((h) => scored(h) && h.hole >= from && h.hole < from + 9).length
  return n(10) > n(1) ? 10 : 1
}

/** 记过成绩、但按现在选的洞数算不进去的洞。 */
export const leftOut = (d) => (d.useCard ? (d.spare ?? []).filter(scored) : [])

export function setHoles(d, holes, past) {
  if (d.holes === holes && d.card.length === (holes === 9 ? 9 : 18)) return d
  const start = holes === 9 ? busierHalf(d) : 1
  d.holes = holes
  return d.useCard ? relay(d, { past, start }) : d
}

export function setStart(d, start, past) {
  return startOf(d) === start && d.card.length === 9 ? d : relay(d, { past, start })
}

// ---- 在场上记 ----
const BACK = 40 // 最多能撤回这么多步

function edit(d, i, patch) {
  const h = d.card[i]
  d.undo = [...(d.undo ?? []), { hole: h.hole, was: { ...h } }].slice(-BACK)
  d.card[i] = { ...h, ...patch }
  if (d.card[i].par === 3) d.card[i].fairway = null
  return d
}
export const setScore = (d, i, score) => edit(d, i, { score: score === null ? null : Math.min(20, Math.max(1, score)) })
export const bump = (d, i, by) => setScore(d, i, d.card[i].score === null ? d.card[i].par + (by > 0 ? 0 : -1) : d.card[i].score + by)
export const setPar = (d, i, par) => edit(d, i, { par })
export const setPutts = (d, i, putts) => edit(d, i, { putts: d.card[i].putts === putts ? null : putts })
export const setFairway = (d, i, on) => edit(d, i, { fairway: d.card[i].fairway === on ? null : on })
export const setPenalty = (d, i, by) => edit(d, i, { penalty: Math.min(10, Math.max(0, d.card[i].penalty + by)) })

/** 撤回一步，返回撤的是第几格。那一洞现在不在卡上就跳过。 */
export function undo(d) {
  while (d.undo?.length) {
    const last = d.undo[d.undo.length - 1]
    d.undo = d.undo.slice(0, -1)
    const i = d.card.findIndex((h) => h.hole === last.hole)
    if (i >= 0) {
      d.card[i] = last.was
      return i
    }
  }
  return -1
}

/** 四个大按钮：比标准杆少一杆到多两杆。别的用加减。 */
export const quickScores = (par) => [
  [par - 1, '小鸟'],
  [par, '标准杆'],
  [par + 1, '柏忌'],
  [par + 2, '双柏忌'],
]

/** 停在哪一洞：上次看的那洞，没有就第一个没记的。 */
export function resumeAt(d) {
  if (Number.isInteger(d.at) && d.at >= 0 && d.at < d.card.length) return d.at
  const i = d.card.findIndex((h) => !h.score)
  return i < 0 ? d.card.length - 1 : i
}

/**
 * 打完时怎么存。
 *   full 全记了；nine 18 洞只打了整整前九或后九，可以存成 9 洞；part 只记了一部分，总杆数空着；none 一洞都没记。
 */
export function ending(d) {
  const missing = d.card.filter((h) => !h.score).map((h) => h.hole)
  const done = d.card.length - missing.length
  if (!done) return { kind: 'none', done, missing }
  if (!missing.length) return { kind: 'full', done, missing }
  if (d.card.length === 18 && done === 9 && F.byId(d.course)?.holes !== 9) {
    const start = d.card.find(scored).hole
    if ((start === 1 || start === 10) && d.card.filter(scored).every((h, i) => h.hole === start + i)) return { kind: 'nine', start, done, missing }
  }
  return { kind: 'part', done, missing }
}

/** 从开始到现在打了多久，按 5 分钟取整。放了一夜的不算。 */
export function playedFor(d, now = Date.now()) {
  const at = Date.parse(d.began ?? '')
  const min = Math.round((now - at) / 300_000) * 5
  return min >= 30 && min <= 480 ? min : null
}
