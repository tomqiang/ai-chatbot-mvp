import { WatchError } from 'redis'
import { ownerKey } from '@/features/workout/lib/auth'
import { redis } from '@/features/workout/lib/storage'
import { addDays, dayIn } from './dates'
import { Checkin, EMPTY_PROFILE, Experiment, Feedback, Plan, Profile, SwingLink, type Change } from './schema'

// Redis：一个账号一个 hash，sports:{账号哈希}:data。打开页面读一次就拿全（省数据库次数），
// 改动只写自己那一格，两个页面同时改不同的东西互不影响。
//   profile            档案
//   plan:{id}          一项计划
//   check:{日期}       那天的身体状态
//   fb:{日期}:{种类}   对那天那种建议的反馈
//   swing:{挥杆 id}    这组挥杆属于哪次练习
//   exp:{id}           一次小实验
// 目标和技能（后面几期）也放这里，见各自文件。
// 某一格读不懂只跳过那一格，不会当成空的写回去。

export const dataKey = (user: string) => `sports:${ownerKey(user)}:data`

const KEEP = { check: 400, fb: 90, plan: 800 } // 天

export interface SportsData {
  profile: Profile
  plans: Plan[]
  checkins: Checkin[]
  feedback: Feedback[]
  links: SwingLink[]
  experiments: Experiment[]
  raw: Record<string, string>
}

export function readData(raw: Record<string, string>): SportsData {
  const pick = <T>(prefix: string, schema: { parse: (v: unknown) => T }): T[] =>
    Object.entries(raw).flatMap(([field, value]) => {
      if (!field.startsWith(prefix)) return []
      try {
        return [schema.parse(JSON.parse(value))]
      } catch (error) {
        console.error('Sports record unreadable:', field, error)
        return []
      }
    })
  return {
    profile: raw.profile ? Profile.parse(JSON.parse(raw.profile)) : EMPTY_PROFILE,
    plans: pick('plan:', Plan).sort((a, b) => a.date.localeCompare(b.date) || (a.start ?? '99').localeCompare(b.start ?? '99') || a.createdAt.localeCompare(b.createdAt)),
    checkins: pick('check:', Checkin).sort((a, b) => a.date.localeCompare(b.date)),
    feedback: pick('fb:', Feedback).sort((a, b) => a.at.localeCompare(b.at)),
    links: pick('swing:', SwingLink),
    experiments: pick('exp:', Experiment).sort((a, b) => b.date.localeCompare(a.date) || b.at.localeCompare(a.at)),
    raw,
  }
}

export async function getData(user: string): Promise<SportsData> {
  // 展开一次：redis 给的对象没有原型
  return readData({ ...(await (await redis()).hGetAll(dataKey(user))) })
}

export class SportsError extends Error {}
/** 别的页面刚改过同一项。 */
export class StaleError extends SportsError {}

/** 过期的旧格子。计划留两年多，身体状态留一年多，反馈留三个月。 */
export function expired(raw: Record<string, string>, today: string): string[] {
  return Object.keys(raw).filter((field) => {
    const [kind, day] = field.split(':')
    if (kind === 'check') return day < addDays(today, -KEEP.check)
    if (kind === 'fb') return day < addDays(today, -KEEP.fb)
    if (kind !== 'plan') return false
    try {
      return JSON.parse(raw[field]).date < addDays(today, -KEEP.plan)
    } catch {
      return false
    }
  })
}

const MAX_PLANS = 2000
const MAX_EXPERIMENTS = 300

/** 算出一次改动要写哪几格。null = 删掉那一格。纯函数，测试直接用。 */
export function applyChange(data: SportsData, change: Change, now: string): Record<string, string | null> {
  const plan = (id: string) => {
    const found = data.plans.find((p) => p.id === id)
    if (!found) throw new SportsError('这项计划已经不在了。')
    return found
  }
  const write = (p: Plan) => ({ [`plan:${p.id}`]: JSON.stringify(Plan.parse(p)) })

  switch (change.action) {
    case 'profile':
      return { profile: JSON.stringify(change.profile) }
    case 'skip-setup':
      return data.profile.setup === 'new' ? { profile: JSON.stringify({ ...data.profile, setup: 'skipped' }) } : {}
    case 'checkin':
      return { [`check:${change.checkin.date}`]: JSON.stringify({ ...change.checkin, at: now }) }
    case 'feedback':
      return { [`fb:${change.feedback.date}:${change.feedback.kind}`]: JSON.stringify({ ...change.feedback, at: now }) }
    case 'link':
      return { [`swing:${change.link.swing}`]: JSON.stringify({ ...change.link, at: now }) }
    case 'unlink':
      return { [`swing:${change.swing}`]: null }
    case 'plan': {
      const old = data.plans.find((p) => p.id === change.plan.id)
      // 同一项重复发来（断网重试、点了两下）不多出一项
      if (old) return {}
      if (data.plans.length >= MAX_PLANS) throw new SportsError('计划太多了，先删掉一些旧的。')
      return write(Plan.parse({ ...change.plan, origin: change.coach ? 'coach' : 'user', createdAt: now, updatedAt: now }))
    }
    case 'patch': {
      const old = plan(change.id)
      if (change.rev !== undefined && change.rev !== old.rev) throw new StaleError('这项计划刚在别处改过，已经换成最新的，请再看一眼。')
      const next: Plan = { ...old, ...change.patch, updatedAt: now, rev: old.rev + 1 }
      // 从完成改回来，就不再指着那条记录
      if (change.patch.status && change.patch.status !== 'completed') next.activity = null
      return write(next)
    }
    case 'unplan':
      return data.plans.some((p) => p.id === change.id) ? { [`plan:${change.id}`]: null } : {}
    case 'finish': {
      // 健身记录那边先写好（见 finish.ts），这里把计划标成完成并指过去
      const old = plan(change.id)
      if (!change.record) throw new SportsError('练习还没有写进健身记录。')
      const taken = data.plans.find((p) => p.id !== old.id && p.activity === change.record)
      if (taken) throw new SportsError(`这条记录已经算在「${taken.title}」里了。`)
      // 练的时候录的挥杆，跟着接到这条记录上
      const linked = Object.fromEntries(data.links.filter((l) => l.plan === old.id && !l.to).map((l) => [`swing:${l.swing}`, JSON.stringify({ ...l, to: change.record })]))
      const unlinked = old.unlinked.filter((k) => k !== change.record)
      return { ...linked, ...write({ ...old, status: 'completed', activity: change.record, minutes: change.minutes, practice: change.practice, unlinked, updatedAt: now, rev: old.rev + 1 }) }
    }
    case 'experiment': {
      const old = data.experiments.find((e) => e.id === change.experiment.id)
      if (!old && data.experiments.length >= MAX_EXPERIMENTS) throw new SportsError('小实验太多了，先删掉一些旧的。')
      if (old && old.rev !== change.experiment.rev) throw new StaleError('这次实验刚在别处改过，已经换成最新的，请再看一眼。')
      return { [`exp:${change.experiment.id}`]: JSON.stringify({ ...change.experiment, rev: (old?.rev ?? 0) + 1, at: now }) }
    }
    case 'drop-experiment':
      return { [`exp:${change.id}`]: null }
    case 'match': {
      const old = plan(change.id)
      if (change.activity) {
        const taken = data.plans.find((p) => p.id !== old.id && p.activity === change.activity)
        if (taken) throw new SportsError(`这条记录已经算在「${taken.title}」里了。`)
        return write({ ...old, activity: change.activity, status: 'completed', unlinked: old.unlinked.filter((k) => k !== change.activity), updatedAt: now, rev: old.rev + 1 })
      }
      const unlinked = old.activity ? [...new Set([...old.unlinked, old.activity])].slice(-20) : old.unlinked
      return write({ ...old, activity: null, status: old.status === 'completed' ? 'planned' : old.status, unlinked, updatedAt: now, rev: old.rev + 1 })
    }
  }
}

/** 读出来、算好、写回去，中间有人改过就重来。 */
export async function changeData(user: string, work: (data: SportsData, now: string) => Record<string, string | null>): Promise<SportsData> {
  const c = await redis()
  const key = dataKey(user)
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      return await c.executeIsolated(async (db) => {
        await db.watch(key)
        try {
          const raw: Record<string, string> = { ...(await db.hGetAll(key)) }
          const data = readData(raw)
          const now = new Date()
          const fields = work(data, now.toISOString())
          if (Object.keys(fields).length === 0) return data
          for (const field of expired(raw, dayIn(data.profile.timezone, now))) if (!(field in fields)) fields[field] = null
          const set = Object.fromEntries(Object.entries(fields).filter((e): e is [string, string] => e[1] !== null))
          const gone = Object.keys(fields).filter((f) => fields[f] === null && f in raw)
          let multi = db.multi()
          if (Object.keys(set).length) multi = multi.hSet(key, set)
          if (gone.length) multi = multi.hDel(key, gone)
          if (Object.keys(set).length || gone.length) await multi.exec()
          for (const f of gone) delete raw[f]
          return readData({ ...raw, ...set })
        } finally {
          await db.unwatch().catch(() => {})
        }
      })
    } catch (error) {
      if (!(error instanceof WatchError) || attempt === 4) throw error
    }
  }
  throw new Error('保存冲突，请重试。')
}

export const change = (user: string, op: Change) => changeData(user, (data, now) => applyChange(data, op, now))
