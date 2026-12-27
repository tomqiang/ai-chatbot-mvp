import { z } from 'zod'
import { CLUBS } from '@/features/workout/lib/constants'
import { DateString } from '@/shared/lib/dateString'
import { HOME_ZONE, validZone } from './dates'
import { METRIC_IDS, METRICS } from './metrics'
import { AREA_IDS, FAMILIES, GOLF_AREAS, PLAN_KINDS, REASONS } from './names'

// 运动教练自己只存这些：档案、计划、每天的身体状态、对建议的反馈、目标、挥杆和练习的关联。
// 打了几场球、滑了几天雪、练了什么，一律以各个 app 里的记录为准，这里不复制。

export * from './names'
export { DateString }
export const Time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, '时间不对')
const text = (max: number) => z.string().trim().max(max).default('')
const Id = z.string().uuid('编号不对')

const Kind = z.enum(PLAN_KINDS)

// ---- 档案 ----
// 全都可以不填。没填的地方只用记录说话，不猜。
const perWeek = z.number().int().min(0).max(14).nullable().default(null)
const dollars = z.number().min(0).max(2000).nullable().default(null)
const driveMinutes = z.number().int().min(10).max(300).nullable().default(null)
const minutes = z.number().int().min(10).max(720).nullable().default(null)

export const Profile = z.object({
  setup: z.enum(['new', 'done', 'skipped']).default('new'),
  timezone: z.string().max(60).refine(validZone, '没有这个时区').default(HOME_ZONE),
  home: text(120), // 出发地，空着就用滑雪里填的
  days: z.array(z.number().int().min(0).max(6)).max(7).default([]), // 0 = 周日；空 = 没填，哪天都行
  times: z.array(z.enum(['morning', 'afternoon', 'evening'])).max(3).default([]),
  minutes, // 平时一次有多久
  priorities: z.array(z.enum(FAMILIES)).max(4).default([]), // 最看重的在前
  outdoors: z.enum(['outdoor', 'indoor', 'any']).default('any'),
  homeCard: z.boolean().default(true), // 首页要不要那一小块
  askBody: z.boolean().default(true), // 要不要问身体状态
  golf: z
    .object({
      level: text(60),
      target: z.number().int().min(60).max(150).nullable().default(null),
      courses: z.array(z.string().max(40)).max(10).default([]),
      ranges: text(120),
      tee: text(30),
      practiceMinutes: minutes,
      practicePerWeek: perWeek,
      roundsPerWeek: perWeek,
      improve: z.array(z.enum(GOLF_AREAS)).max(8).default([]),
      budget: dollars,
      maxDrive: driveMinutes,
      indoor: z.boolean().default(false), // 下雨时有没有室内能练
    })
    .default({}),
  ski: z
    .object({
      board: z.enum(['ski', 'snowboard']).nullable().default(null),
      level: z.enum(['new', 'green', 'blue', 'black']).nullable().default(null),
      terrain: z.array(z.enum(['green', 'blue', 'black', 'park', 'tree'])).max(5).default([]),
      areas: z.array(z.enum(AREA_IDS)).max(5).default([]),
      goalDays: z.number().int().min(1).max(200).nullable().default(null),
      goal: text(200),
      minutes,
      time: z.enum(['day', 'night', 'any']).default('any'),
      snow: z.array(z.enum(['powder', 'groomed', 'spring'])).max(3).default([]),
      maxDrive: driveMinutes,
    })
    .default({}),
  gym: z
    .object({
      goal: text(200),
      schedule: text(200),
      equipment: text(200),
      like: text(200),
      avoid: z.array(z.string().trim().min(1).max(60)).max(30).default([]),
      perWeek,
      minutes,
    })
    .default({}),
})
export type Profile = z.infer<typeof Profile>
export const EMPTY_PROFILE: Profile = Profile.parse({})

// ---- 身体状态：每天一份，全都可以不填 ----
const five = z.number().int().min(1).max(5).nullable().default(null)
export const Checkin = z.object({
  date: DateString,
  overall: five, // 5 = 很好
  legs: five, // 5 = 很累
  arms: five, // 5 = 很累
  sleep: five, // 5 = 睡得很好
  minutes: z.number().int().min(0).max(1440).nullable().default(null), // 今天有多少时间
  pain: z.boolean().default(false),
  at: z.string().max(40).default(''),
})
export type Checkin = z.infer<typeof Checkin>

// ---- 练习 ----
export const Club = z.enum(CLUBS)
export const PracticeBlock = z.object({
  id: z.string().min(1).max(40),
  title: z.string().trim().min(1).max(60),
  minutes: z.number().int().min(1).max(240),
  balls: z.number().int().min(0).max(300).nullable().default(null),
  club: Club.nullable().default(null),
  target: text(200), // 要做到什么
  measure: text(200), // 怎么量
  finish: text(200), // 做到什么算完成
  baseline: text(200), // 之前是多少；没有就空着
  swing: z.boolean().default(false), // 顺手录一段挥杆
  done: z.boolean().default(false),
  hit: z.number().int().min(0).max(300).nullable().default(null), // 达标几次
  of: z.number().int().min(0).max(300).nullable().default(null), // 一共试了几次
  note: text(300),
})
export type PracticeBlock = z.infer<typeof PracticeBlock>

export const Practice = z.object({
  focus: z.string().max(40),
  why: text(300),
  round: z.string().uuid().nullable().default(null), // 从哪一场来的
  blocks: z.array(PracticeBlock).min(1).max(10),
  feel: z.enum(['better', 'same', 'worse']).nullable().default(null),
  keep: text(300), // 管用的
  drop: text(300), // 不管用的
})
export type Practice = z.infer<typeof Practice>

// ---- 计划 ----
export const PlanStatus = z.enum(['suggested', 'planned', 'in_progress', 'completed', 'skipped', 'cancelled'])
export type PlanStatus = z.infer<typeof PlanStatus>

const planFields = {
  date: DateString,
  start: Time.nullable().default(null),
  minutes: z.number().int().min(5).max(1440).nullable().default(null),
  kind: Kind,
  title: z.string().trim().min(1).max(80),
  focus: text(200),
  note: text(500),
  course: z.string().max(40).nullable().default(null),
  holes: z.union([z.literal(9), z.literal(18)]).nullable().default(null),
  area: z.enum(AREA_IDS).nullable().default(null),
  skills: z.array(z.string().max(40)).max(12).default([]),
}
export const PlanInput = z.object({ id: Id, ...planFields, practice: Practice.nullable().default(null), locked: z.boolean().default(false), status: PlanStatus.default('planned') })
export type PlanInput = z.infer<typeof PlanInput>

export const Plan = PlanInput.extend({
  origin: z.enum(['user', 'coach']).default('user'),
  activity: z.string().max(120).nullable().default(null), // 完成后对上的那条记录，写法见 activity.ts
  unlinked: z.array(z.string().max(120)).max(20).default([]), // 用户说过「不是这条」的
  reason: text(200), // 为什么跳过
  kept: text(200), // 天气变了但点过「保留原计划」，记下当时的原因，情况没变就不再问
  createdAt: z.string().max(40),
  updatedAt: z.string().max(40),
  rev: z.number().int().min(1).default(1),
})
export type Plan = z.infer<typeof Plan>

/** 用户定下来的，教练不能自己改。 */
export const confirmed = (p: Plan) => p.locked || p.status === 'planned' || p.status === 'in_progress'
export const open = (p: Plan) => p.status === 'planned' || p.status === 'in_progress'

// ---- 对建议的反馈 ----
export const Feedback = z.object({
  date: DateString,
  kind: Kind,
  action: z.enum(['accept', 'dismiss']),
  reason: z.enum(REASONS).nullable().default(null),
  note: text(200),
  at: z.string().max(40).default(''),
})
export type Feedback = z.infer<typeof Feedback>

// ---- 挥杆和练习的关联 ----
export const SwingLink = z.object({
  swing: z.string().min(8).max(64),
  to: z.string().max(120).nullable(), // 哪条活动；null = 用户说过不要关联
  plan: Id.nullish(), // 哪次练习计划里录的，练完会自动接上那条记录
  round: z.string().max(120).nullish(), // 练完以后打的哪一场
  objective: text(120),
  at: z.string().max(40).default(''),
})
export type SwingLink = z.infer<typeof SwingLink>

// ---- 小实验：改一处，前后各打一组，自己看管不管用 ----
const count = z.number().int().min(0).max(200).default(0)
export const ShotGroup = z.object({
  left: count,
  straight: count,
  right: count,
  carry: z.array(z.number().min(1).max(500)).max(60).default([]), // 有测距的话，每一球的落点
  swing: z.string().max(64).nullable().default(null), // 挥杆分析里的哪一组
  note: text(200), // 自己的感觉
})
export type ShotGroup = z.infer<typeof ShotGroup>
export const Experiment = z.object({
  id: Id,
  date: DateString,
  club: Club,
  goal: z.string().trim().min(1, '写一下想试出什么').max(120),
  change: text(200), // 这次改哪一处
  unit: z.enum(['yd', 'm']).default('yd'),
  a: ShotGroup.default({}),
  b: ShotGroup.default({}),
  result: z.enum(['worked', 'not', 'unclear']).nullable().default(null),
  keep: text(300),
  plan: Id.nullable().default(null), // 哪次练习里做的
  rev: z.number().int().min(0).default(0),
  at: z.string().max(40).default(''),
})
export type Experiment = z.infer<typeof Experiment>

// ---- 目标 ----
const goalFields = z.object({
  id: Id,
  metric: z.enum(METRIC_IDS),
  target: z.number().min(0).max(1000),
  title: text(80), // 只有自己定的要写
  skill: z.string().max(40).nullable().default(null),
  deadline: DateString.nullable().default(null),
  active: z.boolean().default(true),
  doneAt: DateString.nullable().default(null), // 只有自己定的才自己打勾
  rev: z.number().int().min(0).default(0),
})
export const Goal = goalFields.extend({
  baseline: z.number().nullable().default(null), // 定目标那天是多少，服务器量的
  createdAt: z.string().max(40).default(''),
})
export type Goal = z.infer<typeof Goal>
export const GoalInput = goalFields.superRefine((g, ctx) => {
  const m = METRICS[g.metric]
  if (g.metric === 'own' ? !g.title : g.target < m.min || g.target > m.max) ctx.addIssue({ code: 'custom', message: g.metric === 'own' ? '写一下是什么目标' : `目标要在 ${m.min} 到 ${m.max} 之间` })
  if (g.metric === 'ski-skill' && !g.skill) ctx.addIssue({ code: 'custom', message: '选一个技能' })
})
export type GoalInput = z.infer<typeof GoalInput>

// ---- AI 写过的，数据没变就用存的 ----
export const AiNote = z.object({ key: z.string().max(40), text: z.string().max(1200), at: z.string().max(40), question: z.string().max(200).default('') })
export type AiNote = z.infer<typeof AiNote>

// ---- 页面能发来的改动 ----
export const PlanPatch = z
  .object({
    date: DateString,
    start: Time.nullable(),
    minutes: z.number().int().min(5).max(1440).nullable(),
    title: z.string().trim().min(1).max(80),
    focus: z.string().trim().max(200),
    note: z.string().trim().max(500),
    course: z.string().max(40).nullable(),
    holes: z.union([z.literal(9), z.literal(18)]).nullable(),
    area: z.enum(AREA_IDS).nullable(),
    skills: z.array(z.string().max(40)).max(12),
    locked: z.boolean(),
    status: PlanStatus,
    reason: z.string().trim().max(200),
    practice: Practice.nullable(),
    kept: z.string().trim().max(200),
  })
  .partial()
export type PlanPatch = z.infer<typeof PlanPatch>

export const Change = z.discriminatedUnion('action', [
  z.object({ action: z.literal('profile'), profile: Profile }),
  z.object({ action: z.literal('skip-setup') }),
  z.object({ action: z.literal('checkin'), checkin: Checkin.omit({ at: true }) }),
  z.object({ action: z.literal('plan'), plan: PlanInput, coach: z.boolean().default(false) }),
  z.object({ action: z.literal('patch'), id: Id, patch: PlanPatch, rev: z.number().int().min(1).optional() }),
  z.object({ action: z.literal('unplan'), id: Id }),
  // 接受调整：旧的取消、新的排上，一步做完
  z.object({ action: z.literal('adjust'), id: Id, rev: z.number().int().min(1), why: z.string().trim().max(200), plan: PlanInput }),
  // 把几条建议一起排上
  z.object({ action: z.literal('plans'), plans: z.array(PlanInput).min(1).max(14) }),
  z.object({ action: z.literal('goal'), goal: GoalInput }),
  z.object({ action: z.literal('drop-goal'), id: Id }),
  z.object({ action: z.literal('match'), id: Id, activity: z.string().max(120).nullable() }), // null = 断开
  z.object({ action: z.literal('feedback'), feedback: Feedback.omit({ at: true }) }),
  z.object({ action: z.literal('link'), link: SwingLink.omit({ at: true }) }),
  // 练完：写进健身记录（或者接上今天已经记过的那条），计划算完成
  z.object({ action: z.literal('finish'), id: Id, minutes: z.number().int().min(1).max(720), practice: Practice, record: z.string().max(120).nullable().default(null), place: text(80) }),
  z.object({ action: z.literal('experiment'), experiment: Experiment.omit({ at: true }) }),
  z.object({ action: z.literal('drop-experiment'), id: Id }),
  z.object({ action: z.literal('unlink'), swing: z.string().min(8).max(64) }),
])
export type Change = z.infer<typeof Change>
