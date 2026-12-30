import type { Detail } from './details'

// 一场运动的详情，用话说出来。和 iPhone 上的 apple/Shared/Report.swift 是同一套说法，改一边要改另一边。
export type Fact = { label: string; value: string; note?: string }
export type Row = { label: string; value: string }
export type Bar = { n: number; value: number; text: string; mark?: boolean }
export type Report = {
  value: string
  unit: string
  line: string
  /** count 是「第 3 趟」的量词，mark 说明另一种颜色是什么。 */
  chart: { kind: 'bars' | 'dots'; title: string; unit: string; items: Bar[]; count: string; mark?: string } | null
  hands?: { latest?: string; count: number; rows: (Row & { speed?: number; practice: boolean })[] }
  practice?: number
  bestTitle: string
  best: Fact[]
  messy: Row[]
  zones: { name: string; seconds: number }[]
  tired: Row[]
  itemsTitle: string
  items: Row[]
}

const whole = (v: number) => String(Math.round(v))
const metres = (v: number) => Math.round(v).toLocaleString('en-US') + ' 米'
const kmh = (v: number) => whole(v * 3.6)
const mean = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null)
const top = (v: number[]) => (v.length ? Math.max(...v) : null)
const have = <T, K extends keyof T>(list: T[], key: K) => list.flatMap((x) => (x[key] == null ? [] : [x[key] as unknown as number]))
const join = (parts: (string | null | undefined | false)[], by: string) => parts.filter(Boolean).join(by)
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
export const effortWord = (n: number) => (n <= 3 ? '轻松' : n <= 6 ? '适中' : n <= 8 ? '吃力' : '拼尽全力')
const more = (now: number, then: number | undefined, unit: string) =>
  then === undefined ? '' : now === then ? '和上次一样多' : `比上次${now > then ? '多' : '少'} ${Math.abs(now - then)} ${unit}`
const beside = (v: number, old: number | null | undefined, word: string) => whole(v) + (old == null ? '' : `，${word} ${whole(old)}`)
const last = (v: number | null | undefined, show: (v: number) => string) => (v == null ? undefined : '上次 ' + show(v))

const kind = (s: Detail) => s.sport + (s.round ? ':round' : '')
/** 上一场同类的。list 不用排好序。 */
export const previousOf = (s: Detail, list: Detail[]) =>
  list.filter((o) => o.id !== s.id && o.started < s.started && kind(o) === kind(s)).sort((a, b) => b.started - a.started)[0]

type Swing = Detail['swings'][number]
const ENOUGH = 10 // 单杆量得粗，手速和掉速满 10 球才给平均
export function rhythm(balls: Swing[]) {
  const tempos = balls.flatMap((b) => (b.back && b.down ? [b.back / b.down] : []))
  const hands = have(balls, 'hand'), lost = have(balls, 'lost')
  return { turn: mean(have(balls, 'turn')), tempo: mean(tempos), hand: hands.length >= ENOUGH ? mean(hands) : null, lost: lost.length >= ENOUGH ? mean(lost) : null }
}
/** 有效手速的平均，满 10 球才给。范围和逐杆手速一样。 */
export function meanHand(balls: { hand?: number }[]) {
  const hands = have(balls, 'hand').filter((v) => v >= 1 && v <= 15)
  return hands.length >= ENOUGH ? { hand: Math.round((hands.reduce((a, b) => a + b, 0) / hands.length) * 1000) / 1000, count: hands.length } : null
}
const ballsOf = (s: Detail) => s.swings.filter((x) => x.status === '已击球')
function byClub(balls: Swing[]) {
  const groups = new Map<string, Swing[]>()
  for (const b of balls) groups.set(b.club, [...(groups.get(b.club) ?? []), b])
  return [...groups].sort((a, b) => b[1].length - a[1].length)
}

export function reportOf(s: Detail, old?: Detail): Report {
  const r: Report = { value: '', unit: '', line: '', chart: null, bestTitle: '', best: [], messy: [], zones: [], tired: [], itemsTitle: '', items: [] }
  if (s.sport === 'golf') {
    // Same event order and quality bounds as Workout.measuredSwings / handSpeed.
    const measured = s.swings.filter((x) => x.status !== '忽略' && (x.rotation != null || x.hand != null))
    let latest: string | undefined, count = 0
    const rows = measured.map((swing, i) => {
      const label = [String(i + 1), swing.club, swing.status].join(' · ')
      const practice = swing.status === '试挥'
      if (swing.hand == null || !Number.isFinite(swing.hand) || swing.hand < 1 || swing.hand > 15) return { label, value: '未测到', practice }
      latest = (swing.hand * 3.6).toFixed(1) + ' 公里/时'
      count++
      return { label, value: latest, speed: swing.hand, practice }
    })
    r.hands = { latest, count, rows: rows.reverse() }
  }
  if (s.sport === 'ski') {
    const runs = s.runs
    const drop = have(runs, 'descent').reduce((a, b) => a + b, 0)
    r.value = String(runs.length)
    r.unit = '趟'
    r.line = join([drop > 0 && `落差 ${metres(drop)}（${Math.round(drop / 0.3048).toLocaleString('en-US')} 英尺）`, more(runs.length, old?.runs.length, '趟')], '，')
    const key = have(runs, 'maxSpeed').length ? 'maxSpeed' : 'descent'
    const peak = top(have(runs, key))
    const i = runs.findIndex((x) => x[key] === peak)
    if (peak !== null && i >= 0) {
      const run = runs[i], was = old?.runs ?? []
      r.bestTitle = `${key === 'maxSpeed' ? '最快' : '落差最大'}的一趟：第 ${i + 1} 趟`
      if (run.maxSpeed != null) r.best.push({ label: '最快 公里/时', value: kmh(run.maxSpeed), note: last(top(have(was, 'maxSpeed')), kmh) })
      if (run.slope != null) r.best.push({ label: '坡度', value: whole(run.slope) + '%', note: last(top(have(was, 'slope')), (v) => whole(v) + '%') })
      if (run.descent != null) r.best.push({ label: '落差', value: metres(run.descent), note: last(top(have(was, 'descent')), metres) })
      const pulse = s.pulses?.[run.id]
      if (pulse) r.best.push({ label: '最高心率', value: whole(pulse.maximum) })
    }
    r.chart = { kind: 'bars', title: '每趟落差', unit: '米', count: '趟', items: runs.flatMap((x, n) => (x.descent == null ? [] : [{ n: n + 1, value: x.descent, text: metres(x.descent) }])) }
    r.itemsTitle = '每趟'
    r.items = runs.map((x, n) => ({
      label: `第 ${n + 1} 趟`,
      value: join([x.descent != null && metres(x.descent), x.maxSpeed != null && kmh(x.maxSpeed) + ' 公里/时', x.slope != null && whole(x.slope) + '%'], ' · ') || '手动记的',
    }))
  } else if (s.sport === 'climb') {
    const all = s.attempts
    const sent = (list: typeof all) => list.filter((a) => a.outcome === '完攀').length
    const name = (a: (typeof all)[number]) => join([a.route.name, a.route.grade], ' ')
    const high = (v: number) => v.toFixed(1) + ' 米'
    r.value = String(all.length)
    r.unit = '次'
    r.line = join([`完攀 ${sent(all)} 次`, more(sent(all), old && sent(old.attempts), '次')], '，')
    const lines = new Map<string, typeof all>()
    for (const a of all) lines.set(name(a), [...(lines.get(name(a)) ?? []), a])
    const most = [...lines].sort((a, b) => b[1].length - a[1].length)[0]
    if (most) {
      const [key, tries] = most
      r.bestTitle = '试得最多的线：' + key
      r.best.push({ label: '试了', value: `${tries.length} 次` })
      const h = top(have(tries, 'height'))
      if (h !== null) r.best.push({ label: '最高到', value: high(h), note: last(top(have((old?.attempts ?? []).filter((a) => name(a) === key), 'height')), high) })
      const p = top(tries.flatMap((a) => (s.pulses?.[a.id] ? [s.pulses[a.id].maximum] : [])))
      if (p !== null) r.best.push({ label: '最高心率', value: whole(p) })
    }
    r.chart = { kind: 'bars', title: '每次爬多高', unit: '米', count: '次', mark: '完攀的', items: all.flatMap((a, n) => (a.height == null ? [] : [{ n: n + 1, value: a.height, text: `${high(a.height)}，${a.outcome}`, mark: a.outcome === '完攀' }])) }
    r.itemsTitle = '每条线'
    r.items = [...lines].map(([label, tries]) => {
      const h = top(have(tries, 'height'))
      return { label, value: join([`${tries.length} 次`, sent(tries) ? '完攀' : h !== null && '最高 ' + high(h)], '，') }
    })
    const rest = mean(all.slice(1).flatMap((a, n) => (a.start > all[n].end ? [a.start - all[n].end] : [])))
    if (rest !== null) r.tired.push({ label: '平均休息', value: clock(rest) })
  } else if (s.sport === 'golf' && s.round) {
    const scored = s.card.filter((h) => h.score != null)
    r.value = scored.length ? String(scored.reduce((n, h) => n + (h.score ?? 0), 0)) : '没记'
    r.unit = '杆'
    r.line = `${scored.length} 洞`
  } else if (s.sport === 'golf') {
    const balls = ballsOf(s), practice = s.swings.filter((x) => x.status === '试挥').length
    r.practice = practice
    r.value = String(balls.length)
    r.unit = '球'
    r.line = join([practice > 0 && `试挥 ${practice} 次，没算`, more(balls.length, old && ballsOf(old).length, '球')], '，')
    const clubs = byClub(balls)
    if (clubs.length) {
      const [club, mine] = clubs[0]
      const now = rhythm(mine), then = old ? rhythm(ballsOf(old).filter((b) => b.club === club)) : null
      const deg = (v: number) => whole(v) + '°', one = (v: number) => v.toFixed(1), pct = (v: number) => whole(v * 100) + '%'
      r.bestTitle = club + '：平均'
      if (now.turn !== null) r.best.push({ label: '上杆', value: deg(now.turn), note: last(then?.turn, deg) })
      if (now.tempo !== null) r.best.push({ label: '节奏', value: one(now.tempo), note: last(then?.tempo, one) })
      if (now.hand !== null) r.best.push({ label: '手速 公里/时', value: kmh(now.hand), note: last(then?.hand, kmh) })
      if (now.lost !== null) r.best.push({ label: '下杆掉速', value: pct(now.lost), note: last(then?.lost, pct) })
      const items = mine.flatMap((b, n) => (b.turn == null ? [] : [{ n: n + 1, value: b.turn, text: deg(b.turn) + (b.note ? '，' + b.note : ''), mark: b.note === '上杆长了' }]))
      if (items.length > 1) r.chart = { kind: 'dots', title: club + '：每球的上杆幅度', unit: '度', count: '球', mark: '超过你目标的', items }
    }
    r.itemsTitle = '每支杆'
    r.items = clubs.map(([label, list]) => {
      const x = rhythm(list)
      return { label, value: join([`${list.length} 球`, x.turn !== null && `上杆 ${whole(x.turn)}°`, x.tempo !== null && `节奏 ${x.tempo.toFixed(1)}`], ' · ') }
    })
    const t = s.trend
    if (t && Math.max(t.tempo ?? 0, t.turn ?? 0) >= 1.8) {
      if (t.turn != null) r.messy.push({ label: '上杆离散', value: t.turn.toFixed(1) + ' 倍' })
      if (t.tempo != null) r.messy.push({ label: '节奏离散', value: t.tempo.toFixed(1) + ' 倍' })
      if (t.pace != null) r.messy.push({ label: '两球间隔', value: `开始时的 ${whole(t.pace * 100)}%` })
      if (t.pulse != null) r.messy.push({ label: '心率', value: (t.pulse < 0 ? '低了 ' : '高了 ') + whole(Math.abs(t.pulse)) })
    }
  } else {
    r.value = String(s.sets.length)
    r.unit = '组'
    r.line = more(s.sets.length, old?.sets.length, '组')
  }
  if (r.chart && r.chart.items.length < 2) r.chart = null
  if (s.zones?.some((z) => z.seconds > 0))
    r.zones = s.zones.map((z, i) => ({
      name: `第 ${i + 1} 区` + (z.low != null && z.high != null ? ` ${whole(z.low)} 到 ${whole(z.high)}` : z.low != null ? ` ${whole(z.low)} 以上` : z.high != null ? ` ${whole(z.high)} 以下` : ''),
      seconds: z.seconds,
    }))
  if (s.effort) r.tired.push({ label: '你打的分', value: `${s.effort} ${effortWord(s.effort)}` })
  if (s.pulse?.average != null) r.tired.push({ label: '平均心率', value: beside(s.pulse.average, old?.pulse?.average, '上次') })
  if (s.recovery?.resting != null) r.tired.push({ label: '静息心率', value: beside(s.recovery.resting, s.recovery.usualResting, '平时') })
  if (s.recovery?.hrv != null) r.tired.push({ label: '心率变异', value: beside(s.recovery.hrv, s.recovery.usualHRV, '平时') })
  return r
}
