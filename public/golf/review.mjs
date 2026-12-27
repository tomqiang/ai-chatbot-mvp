// 赛后复盘和「杆数丢在哪」。只算记下来的，没记的不当成 0 也不当成失误，每个比例都带上数了几次。
// 页面、服务器和测试都用它，不碰页面。
import { FOCUS } from './focus.mjs'
import * as F from './format.mjs'

const mean = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : null)
const { round1 } = F
const played = (r) => (r.card ?? []).filter((h) => h.score)
export const hasCard = (r) => played(r).length > 0

/** 从第几洞开始打的：前九 1，后九 10。 */
const startOf = (r) => (r.card?.length ? r.card[0].hole : 1)

/** 一场的全部数字。 */
export function stats(r) {
  const holes = played(r)
  const sum = F.cardSum(r.card ?? [])
  const half = (from, to) => {
    const list = (r.card ?? []).filter((h) => h.hole >= from && h.hole <= to)
    return list.length === 9 && list.every((h) => h.score) ? { score: list.reduce((n, h) => n + h.score, 0), par: list.reduce((n, h) => n + h.par, 0) } : null
  }
  const diff = (is) => holes.filter((h) => is(h.score - h.par)).length
  const putted = holes.filter((h) => h.putts !== null && h.putts !== undefined)
  const drives = holes.filter((h) => h.par > 3 && h.fairway !== null && h.fairway !== undefined)
  const greens = holes.map(F.onGreen).filter((v) => v !== null)
  const rank = [...holes].sort((a, b) => a.score - a.par - (b.score - b.par) || a.hole - b.hole)
  return {
    holes: holes.length,
    of: r.card?.length ?? 0,
    full: sum.full,
    score: sum.full ? sum.score : (r.score ?? null),
    par: sum.full ? sum.par : F.roundPar(r),
    soFar: holes.length && !sum.full ? { score: sum.score, over: sum.over } : null,
    front: half(1, 9),
    back: half(10, 18),
    birdies: diff((d) => d < 0),
    pars: diff((d) => d === 0),
    bogeys: diff((d) => d === 1),
    doubles: diff((d) => d === 2),
    worse: diff((d) => d >= 3),
    putts: putted.length ? { total: putted.reduce((n, h) => n + h.putts, 0), of: putted.length, average: round1(mean(putted.map((h) => h.putts))), three: putted.filter((h) => h.putts >= 3).length } : null,
    // 罚杆没有「没记」这一档，空着就是 0
    penalty: holes.reduce((n, h) => n + h.penalty, 0),
    fairways: drives.length ? { hit: drives.filter((h) => h.fairway).length, of: drives.length } : null,
    greens: greens.length ? { hit: greens.filter(Boolean).length, of: greens.length } : null,
    byPar: [3, 4, 5].flatMap((par) => {
      const list = holes.filter((h) => h.par === par)
      return list.length ? [{ par, count: list.length, average: round1(mean(list.map((h) => h.score))), over: round1(mean(list.map((h) => h.score - h.par))) }] : []
    }),
    best: rank.filter((h) => h.score <= h.par).slice(0, 3),
    worst: [...rank].reverse().filter((h) => h.score - h.par >= 2).slice(0, 3),
  }
}

/** 57%（8/14）。没有数就是空的。 */
export const share = (x) => (x?.of ? `${Math.round((x.hit / x.of) * 100)}%（${x.hit}/${x.of}）` : '')

/**
 * 拿哪几场来比。先找同球场、同发球台、同样洞的；没有再放宽，并说清楚差在哪。
 * 9 洞只和 9 洞比，前九不和后九比。
 */
export function comparable(r, rounds) {
  const holes = F.holesOf(r)
  const before = rounds.filter((o) => o.id !== r.id && o.score && F.holesOf(o) === holes && F.byDate(r, o) < 0).sort(F.byDate)
  const sameHalf = (o) => holes !== 9 || F.byId(r.course)?.holes === 9 || !hasCard(o) || !hasCard(r) || startOf(o) === startOf(r)
  const here = before.filter((o) => F.samePlace(r, o) && sameHalf(o))
  const tee = r.tee?.name ? here.filter((o) => o.tee?.name === r.tee.name) : []
  if (tee.length) return { list: tee, how: `同一个球场，都从 ${r.tee.name} 台开球`, exact: true }
  if (here.length) return { list: here, how: r.tee?.name ? '同一个球场，发球台不一样或者没记' : '同一个球场，没记发球台', exact: false }
  return { list: before, how: before.length ? `别的球场的 ${holes} 洞，难度不同，只当参考` : '', exact: false }
}

export function compare(r, rounds) {
  const { list, how, exact } = comparable(r, rounds)
  if (!r.score || !list.length) return null
  const few = list.slice(0, 5)
  const average = round1(mean(few.map((o) => o.score)))
  return { how, exact, last: { date: list[0].date, score: list[0].score, diff: r.score - list[0].score }, average, of: few.length, diff: round1(r.score - average), best: Math.min(...list.map((o) => o.score)) }
}

/**
 * 每个洞比标准杆多出来的杆，拆成不重叠的三份：罚杆、多推的（超过两推的部分），剩下的是到果岭前后多用的。
 * 没记推杆的洞，剩下的分不清，单独放一份。
 */
export function split(holes) {
  const out = { penalty: 0, putting: 0, game: 0, unknown: 0, over: 0, putted: 0, holes: holes.length }
  for (const h of holes) {
    let left = Math.max(0, h.score - h.par)
    out.over += left
    const p = Math.min(left, h.penalty)
    out.penalty += p
    left -= p
    if (h.putts === null || h.putts === undefined) {
      out.unknown += left
      continue
    }
    out.putted++
    const extra = Math.min(left, Math.max(0, h.putts - 2))
    out.putting += extra
    out.game += left - extra
  }
  return out
}

export { FOCUS }

/**
 * 最多三条最值得改的。list 是最近几场（或者一场）。
 * save 是「如果」，不是预测；几条之间的杆数不重叠，可以相加。
 */
export function opportunities(list) {
  const rounds = list.filter(hasCard)
  const holes = rounds.flatMap(played)
  if (holes.length < 6) return []
  const per = (n) => round1(n / rounds.length)
  const one = rounds.length === 1
  const say = (n) => (one ? `这场 ${n}` : `每场平均 ${per(n)}`)
  const s = split(holes)
  const out = []

  const penalties = holes.reduce((n, h) => n + h.penalty, 0)
  if (penalties >= 2 * rounds.length || (one && penalties >= 2))
    out.push({ id: 'penalty', cost: s.penalty, fact: `${say(penalties)} 杆罚杆，记在 ${holes.filter((h) => h.penalty).length} 个洞上。`, save: Math.max(1, Math.round(s.penalty / 2 / rounds.length)), how: '如果少罚一半' })

  const putted = holes.filter((h) => h.putts !== null && h.putts !== undefined)
  const three = putted.filter((h) => h.putts >= 3).length
  if (putted.length >= 6) {
    const rate = three / putted.length
    if (three && rate >= 1 / 9) {
      const fewer = Math.max(1, Math.round((three / rounds.length) * 0.6))
      out.push({ id: 'three-putt', cost: s.putting, fact: `${putted.length} 个洞里有 ${three} 次三推。`, save: fewer, how: `如果${one ? '' : '每场'}其中 ${fewer} 次少一推` })
    } else if (mean(putted.map((h) => h.putts)) > 2.05) out.push({ id: 'putting', cost: s.putting, fact: `平均每洞 ${round1(mean(putted.map((h) => h.putts)))} 推（记了 ${putted.length} 洞）。`, save: 0, how: '' })
  }

  const greens = holes.filter((h) => F.onGreen(h) !== null)
  const missed = greens.filter((h) => !F.onGreen(h))
  // 没上果岭、但是推杆不多的洞：多出来的杆在果岭前
  if (greens.length >= 6 && s.game >= 2 * rounds.length) {
    // 没按标准杆数上果岭的洞里，多用一杆是攻果岭没上，多两杆以上多半是果岭边或打飞
    const slow = missed.filter((h) => h.score - h.putts - h.penalty - (h.par - 2) >= 2).length
    const short = slow * 2 >= missed.length
    out.push({
      id: short ? 'short' : 'approach',
      cost: s.game,
      fact: `${greens.length} 个洞里 ${greens.length - missed.length} 次标准杆上果岭${short ? `，${slow} 个洞多用了两杆以上才上去` : ''}。`,
      save: 0,
      how: '',
    })
  }

  const drives = holes.filter((h) => h.par > 3 && h.fairway !== null && h.fairway !== undefined)
  const hit = drives.filter((h) => h.fairway).length
  if (drives.length >= 7 && hit / drives.length < 0.45)
    out.push({ id: 'driver', cost: drives.length - hit > hit ? 1.5 * rounds.length : 0.5, fact: `上球道 ${share({ hit, of: drives.length })}。没上球道不等于一定多打，这里不算杆数。`, save: 0, how: '' })

  const big = holes.filter((h) => h.score - h.par >= 3)
  if (big.length && !out.some((o) => o.id === 'penalty'))
    out.push({ id: 'big-number', cost: big.length, fact: `${big.length} 个洞比标准杆多 3 杆以上：${one ? big.map((h) => `第 ${h.hole} 洞 ${h.score} 杆`).join('，') : `${rounds.length} 场里一共 ${big.length} 次`}。`, save: 0, how: '' })

  return out
    .sort((a, b) => b.cost - a.cost)
    .slice(0, 3)
    .map(({ cost: _cost, ...o }) => ({ ...o, title: FOCUS[o.id], rounds: rounds.length }))
}

/** 「如果……，96 杆会变成 93 杆」。只有整场的总杆才说得出来。 */
export function ifSaved(o, score) {
  return o.save > 0 && score ? `${o.how}，总成绩会从 ${score} 杆变成 ${score - o.save} 杆。这是算术，不是预测。` : ''
}

/** 我的理想一轮：同一个球场、同一个发球台、同样的洞，每洞取打过的最好成绩。 */
export function ideal(rounds, place) {
  const holes = place.holes === 9 ? 9 : 18
  const list = F.at(rounds, place).filter((r) => hasCard(r) && F.holesOf(r) === holes && (place.tee === undefined || (r.tee?.name ?? null) === place.tee) && (place.start === undefined || holes !== 9 || startOf(r) === place.start))
  if (!list.length) return null
  const start = place.start ?? startOf(list[0])
  const best = new Map()
  for (const r of [...list].reverse()) for (const h of played(r)) if (!best.has(h.hole) || h.score < best.get(h.hole).score) best.set(h.hole, { hole: h.hole, par: h.par, score: h.score, date: r.date, round: r.id })
  const need = Array.from({ length: holes }, (_, i) => start + i)
  const missing = need.filter((n) => !best.has(n))
  const picked = need.flatMap((n) => best.get(n) ?? [])
  const total = missing.length ? null : picked.reduce((n, h) => n + h.score, 0)
  const actual = list.filter((r) => r.score && F.cardSum(r.card).full).map((r) => r.score)
  const top = actual.length ? Math.min(...actual) : null
  return { holes: picked, missing, total, dates: new Set(picked.map((h) => h.date)).size, best: top, gap: total !== null && top !== null ? top - total : null, rounds: list.length }
}

/** 一个球场里能单独算理想一轮的几种打法。 */
export function setups(rounds, place) {
  const seen = new Map()
  for (const r of F.at(rounds, place)) {
    if (!hasCard(r)) continue
    const holes = F.holesOf(r) === 9 ? 9 : 18
    const start = holes === 9 && F.byId(r.course)?.holes === 18 ? startOf(r) : undefined
    const tee = r.tee?.name ?? null
    const key = [holes, start, tee].join('/')
    const e = seen.get(key) ?? { holes, start, tee, count: 0 }
    e.count++
    seen.set(key, e)
  }
  return [...seen.values()].sort((a, b) => b.count - a.count)
}
export const setupName = (s) => [s.holes === 9 ? (s.start === 10 ? '后九' : s.start === 1 ? '前九' : '9 洞') : '18 洞', s.tee ? `${s.tee} 台` : ''].filter(Boolean).join('，')

/** 开打前看一眼：上次几杆、最好、平均、最难的洞、还没解决的提醒。 */
export function lastTime(rounds, place) {
  const mine = F.at(rounds, place)
  if (!mine.length) return null
  const last = mine[0]
  const scores = mine.filter((r) => r.score && F.holesOf(r) === F.holesOf(last))
  const hard = new Map()
  for (const r of mine) for (const h of played(r)) hard.set(h.hole, [...(hard.get(h.hole) ?? []), h.score - h.par])
  return {
    last,
    best: scores.length ? Math.min(...scores.map((r) => r.score)) : null,
    average: round1(mean(scores.slice(0, 5).map((r) => r.score))),
    of: Math.min(5, scores.length),
    hard: [...hard.entries()]
      .map(([hole, all]) => ({ hole, times: Math.min(3, all.length), over: round1(mean(all.slice(0, 3))) }))
      .filter((h) => h.times >= 2 && h.over >= 1)
      .sort((a, b) => b.over - a.over || a.hole - b.hole)
      .slice(0, 3),
    reminders: mine.filter((r) => r.next && !r.nextDone).slice(0, 3).map((r) => ({ id: r.id, date: r.date, text: r.next })),
  }
}

/** 最近几场和再往前几场比。只比 18 洞或只比 9 洞，哪种打得多用哪种。 */
export function form(rounds, size = 5) {
  const [a, b] = [F.scoresOf(rounds, 18).list, F.scoresOf(rounds, 9).list]
  const [holes, list] = a.length || !b.length ? [18, a] : [9, b]
  if (!list.length) return null
  const now = list.slice(0, size)
  const before = list.slice(size, size * 2)
  const average = round1(mean(now.map((r) => r.score)))
  const was = before.length >= 2 ? round1(mean(before.map((r) => r.score))) : null
  return { holes, average, of: now.length, was, wasOf: before.length, diff: was === null ? null : round1(average - was), scores: now.map((r) => ({ date: r.date, score: r.score })).reverse() }
}
