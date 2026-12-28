import { OUTCOMES, type OutcomeId } from './outcomes'

export interface Plan {
  title: string
  yierPlan: string
  bubuPlan: string
  bias: number
  bestOf3: boolean
  allowDiscuss: boolean
}
export interface Past {
  at: number
  title: string
  outcome: OutcomeId
  plan: string // 听谁的，那个人的方案；再聊聊就是空的
}

const text = (v: unknown) => (typeof v === 'string' ? v.slice(0, 500) : '')

export function parsePlan(v: unknown): Plan | null {
  const p = v as Partial<Plan> | null
  if (!p || typeof p !== 'object') return null
  return {
    title: text(p.title),
    yierPlan: text(p.yierPlan),
    bubuPlan: text(p.bubuPlan),
    bias: typeof p.bias === 'number' && p.bias >= 0 && p.bias <= 100 ? p.bias : 50,
    bestOf3: p.bestOf3 === true,
    allowDiscuss: p.allowDiscuss !== false,
  }
}

export function parsePast(v: unknown): Past[] {
  if (!Array.isArray(v)) return []
  return v
    .filter((p) => p && typeof p.at === 'number' && Object.hasOwn(OUTCOMES, p.outcome))
    .map((p) => ({ at: p.at, title: text(p.title), outcome: p.outcome, plan: text(p.plan) }))
    .slice(0, 8)
}
