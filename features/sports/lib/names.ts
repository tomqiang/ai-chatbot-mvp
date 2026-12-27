// 名字和种类。单独放，页面只要名字时不用带上 zod。
export const SPORT_TYPES = ['gym', 'golf_round', 'golf_range', 'golf_practice', 'swing_analysis', 'ski', 'climbing', 'recovery', 'custom'] as const
export type SportType = (typeof SPORT_TYPES)[number]
export const PLAN_KINDS = ['gym', 'golf_round', 'golf_practice', 'swing_analysis', 'ski', 'climbing', 'recovery', 'rest', 'custom'] as const
export type PlanKind = (typeof PLAN_KINDS)[number]

export const KIND_NAME: Record<PlanKind | SportType, string> = {
  gym: '健身',
  golf_round: '下场打球',
  golf_range: '高尔夫练习',
  golf_practice: '高尔夫练习',
  swing_analysis: '挥杆分析',
  ski: '滑雪',
  climbing: '抱石',
  recovery: '轻松活动',
  rest: '休息',
  custom: '其他活动',
}

export const AREA_IDS = ['west', 'central', 'silverfir', 'east', 'alpental'] as const
export const FAMILIES = ['golf', 'ski', 'gym', 'climb'] as const
export type Family = (typeof FAMILIES)[number]
export const FAMILY_NAME: Record<Family, string> = { golf: '高尔夫', ski: '滑雪', gym: '健身', climb: '抱石' }
export const GOLF_AREAS = ['driver', 'penalty', 'approach', 'short', 'putting', 'three-putt', 'management', 'big-number'] as const

export const REASONS = ['tired', 'time', 'weather', 'dislike', 'did', 'pain', 'other'] as const
export type FeedbackReason = (typeof REASONS)[number]
export const REASON_NAME: Record<FeedbackReason, string> = {
  tired: '今天累',
  time: '没时间',
  weather: '天气不合适',
  dislike: '最近不想练这个',
  did: '刚练过',
  pain: '有地方疼',
  other: '别的原因',
}
