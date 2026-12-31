import { WatchError } from 'redis'
import { z } from 'zod'
import { ownerKey } from '@/features/workout/lib/auth'
import { GymSet, type StoredEntry as Entry } from '@/features/workout/lib/schema'
import { redis } from '@/features/workout/lib/storage'
import { digest } from './auth'
import { deletedDetails, rowKey } from './details'
import { Conflict } from './model'

const base = { owner: z.string().regex(/^[a-f0-9]{32}$/) }
export const HistoryRequest = z.union([
  z.object({ ...base, offset: z.number().int().min(0).max(10000000), snapshot: z.string().length(64).optional() }).strict(),
  z.object({ ...base, id: z.string().uuid(), version: z.string().length(64), note: z.string().trim().max(300),
    sets: z.array(GymSet.strict()).max(50).optional(), balls: z.number().int().nonnegative().nullable().optional(),
    minutes: z.number().min(0).max(1440).nullable().optional() }).strict(),
  // 手机问：这几场的明细还在不在。只答已删除的编号。
  z.object({ ...base, check: z.array(z.string().uuid()).min(1).max(100) }).strict(),
  // 手机报上已有的「编号:版本前 12 位」，只答变了的和没了的，不用每次一页页全读。
  z.object({ ...base, have: z.array(z.string().regex(/^[^:]{1,80}:[0-9a-f]{12}$/)).max(5000) }).strict(),
])
const CHANGED = 100 // 一次最多带几条变了的，剩下的手机接着问

// Account-scoped training log. Never return the raw input, photos, prompts or HR data.
function project(entry: Entry, sessions: string[]) {
  const common = { id: entry.id, date: entry.date, created: entry.createdAt, note: entry.note ?? '',
    minutes: entry.minutes, version: digest(JSON.stringify(entry)), sessions }
  if (entry.sport === 'gym') {
    const { exercise, sets, weightUnit } = entry.gym
    return { ...common, sport: exercise === '滑雪' ? 'ski' : 'strength', title: exercise,
      ...(sets.length ? { sets, weightUnit } : {}),
      details: sets.map((s, i) => [String(i + 1) + ' 组', s.weight == null ? '自重' : s.weight + ' ' + weightUnit,
        s.reps == null ? null : s.reps + ' 次'].filter(Boolean).join(' · ')) }
  }
  if (entry.sport === 'climb') return { ...common, sport: 'climb', title: entry.climb.gym || '抱石',
    details: entry.climb.problems.map(p => [p.project, p.grade, p.color, p.angle, p.attempts == null ? null : p.attempts + ' 次',
      p.sent == null ? null : p.sent ? '完攀' : '未完攀'].filter(Boolean).join(' · ')) }
  const g = entry.golf
  if (g.mode === 'round') return { ...common, sport: 'golf', title: g.course || '下场',
    details: [g.holes == null ? '' : g.holes + ' 洞', g.score == null ? '' : g.score + ' 杆'].filter(Boolean) }
  if (g.mode === 'session') return { ...common, sport: 'golf', title: g.place || '练习场', practice: true, balls: g.balls,
    details: [g.balls == null ? '' : g.balls + ' 球', ...g.clubs].filter(Boolean) }
  return { ...common, sport: 'golf', title: g.club, details: g.shots.map((s, i) => [
    '第 ' + (i + 1) + ' 杆', s.carry == null ? null : '飞行 ' + s.carry + ' ' + g.distanceUnit,
    s.total == null ? null : '总距 ' + s.total + ' ' + g.distanceUnit,
    s.ballSpeed == null ? null : '球速 ' + s.ballSpeed + ' mph',
    s.launch == null ? null : '起飞角 ' + s.launch + '°', s.spin == null ? null : '倒旋 ' + s.spin + ' rpm',
    s.offline == null ? null : '偏移 ' + s.offline + ' ' + g.distanceUnit,
    s.height == null ? null : '高度 ' + s.height + (g.distanceUnit === 'yd' ? ' ft' : ' m'),
    s.hangTime == null ? null : '滞空 ' + s.hangTime + ' 秒',
    s.curve == null ? null : '曲线 ' + s.curve + (g.distanceUnit === 'yd' ? ' ft' : ' m'),
  ].filter(Boolean).join(' · ')) }
}

export async function syncHistory(user: string, body: z.infer<typeof HistoryRequest>) {
  const owner = ownerKey(user)
  if (owner !== body.owner) throw new Conflict()
  const db = await redis()
  if ('check' in body) return { owner, deleted: await deletedDetails(db, owner, body.check) }
  const key = (id: string) => 'wk:' + user + ':entry:' + id
  async function changes(owner: string, have: string[], ids: string[]) {
    const old = new Map(have.map(x => [x.slice(0, -13), x.slice(-12)]))
    const changed: Entry[] = [], found = new Set<string>()
    for (let i = 0; i < ids.length; i += 200) {
      for (const raw of await db.mGet(ids.slice(i, i + 200).map(key))) {
        if (!raw) continue
        const entry = JSON.parse(raw) as Entry
        found.add(entry.id)
        if (old.get(entry.id) !== digest(JSON.stringify(entry)).slice(0, 12)) changed.push(entry)
      }
    }
    const part = changed.slice(0, CHANGED)
    const links = await Promise.all(part.map(e => db.sMembers(rowKey(owner, e.id))))
    return { owner, rows: part.map((e, i) => project(e, links[i])), gone: [...old.keys()].filter(id => !found.has(id)), more: changed.length > part.length }
  }
  if ('id' in body) {
    // Never recreate a deleted entry or overwrite a concurrent web edit. Watch-generated rows
    // follow the existing workout revision protocol, including multi-session ski days.
    try {
      return await db.executeIsolated(async client => {
        const target = key(body.id), links = rowKey(owner, body.id)
        await client.watch([target, links])
        try {
          const raw = await client.get(target)
          if (!raw || await client.sCard(links)) throw new Conflict()
          const old = JSON.parse(raw) as Entry
          const minutes = body.minutes === undefined ? old.minutes : body.minutes
          const actual = project(old, [])
          // Only standalone sets and practice counts are editable. Course scores and linked
          // climbing routes are maintained by their own editors.
          let metricsChanged = false
          if (body.sets) {
            if (old.sport !== 'gym' || !old.gym.sets.length || old.gym.sets.length !== body.sets.length) throw new Conflict()
            const before = old.gym.sets
            metricsChanged = body.sets.some((set, i) => set.weight !== before[i].weight || set.reps !== before[i].reps)
            old.gym = { ...old.gym, sets: body.sets }
          }
          if (body.balls !== undefined) {
            if (old.sport !== 'golf' || old.golf.mode !== 'session') throw new Conflict()
            metricsChanged = old.golf.balls !== body.balls
            old.golf = { ...old.golf, balls: body.balls }
          }
          if (!metricsChanged && actual.note === body.note && (minutes ?? null) === (old.minutes ?? null)) return { owner, row: actual }
          if (actual.version !== body.version) throw new Conflict()
          const row = { ...old, note: body.note || null, minutes, updatedAt: new Date().toISOString() }
          await client.multi().set(target, JSON.stringify(row)).exec()
          return { owner, row: project(row, []) }
        } finally {
          await client.unwatch().catch(() => {})
        }
      })
    } catch (e) {
      if (e instanceof WatchError) throw new Conflict()
      throw e
    }
  }
  // Detect insertions, reordering or removals across pages, including multiple entries per day.
  const ids = await db.zRange('wk:' + user + ':entries', 0, -1, { REV: true })
  if ('have' in body) return changes(owner, body.have, ids)
  const snapshot = digest(JSON.stringify(ids))
  if (body.offset > 0 && snapshot !== body.snapshot) throw new Conflict()
  const page = ids.slice(body.offset, body.offset + 32)
  const raws = page.length ? await db.mGet(page.map(key)) : []
  const links = await Promise.all(page.map(id => db.sMembers(rowKey(owner, id))))
  const rows = raws.flatMap((raw, i) => raw ? [project(JSON.parse(raw) as Entry, links[i])] : [])
  const next = body.offset + page.length
  return { owner, rows, snapshot, next: next < ids.length ? next : null }
}
