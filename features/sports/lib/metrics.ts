import type { Family } from './names'

// 能定的目标。页面和服务器都用，不带 zod。
export const METRIC_IDS = ['golf-score', 'golf-average', 'golf-three-putt', 'golf-fairway', 'golf-green', 'golf-drive', 'golf-courses', 'ski-days', 'ski-hours', 'ski-areas', 'ski-skill', 'gym-week', 'days-week', 'practice-month', 'own'] as const
export type Metric = (typeof METRIC_IDS)[number]

export interface MetricInfo {
  family: Family | 'all'
  name: string
  say: (target: number) => string
  unit: string
  min: number
  max: number
  down?: boolean // 越小越好
  rate?: boolean // 百分比这类，从定目标那天的数算起
}
export const METRICS: Record<Metric, MetricInfo> = {
  'golf-score': { family: 'golf', name: '打破多少杆', say: (n) => `打破 ${n + 1}`, unit: '杆', min: 60, max: 149, down: true },
  'golf-average': { family: 'golf', name: '最近 5 场平均', say: (n) => `18 洞平均降到 ${n}`, unit: '杆', min: 60, max: 150, down: true },
  'golf-three-putt': { family: 'golf', name: '少三推', say: (n) => `每 18 洞三推不超过 ${n} 次`, unit: '次', min: 0, max: 18, down: true },
  'golf-fairway': { family: 'golf', name: '上球道', say: (n) => `上球道到 ${n}%`, unit: '%', min: 1, max: 100, rate: true },
  'golf-green': { family: 'golf', name: '标准杆上果岭', say: (n) => `标准杆上果岭到 ${n}%`, unit: '%', min: 1, max: 100, rate: true },
  'golf-drive': { family: 'golf', name: '开球不偏', say: (n) => `1号木 ${n}% 偏不到 15 码`, unit: '%', min: 1, max: 100, rate: true },
  'golf-courses': { family: 'golf', name: '打过几个球场', say: (n) => `打过 ${n} 个球场`, unit: '个', min: 1, max: 200 },
  'ski-days': { family: 'ski', name: '滑几天', say: (n) => `这个雪季滑 ${n} 天`, unit: '天', min: 1, max: 200 },
  'ski-hours': { family: 'ski', name: '滑几小时', say: (n) => `这个雪季滑 ${n} 小时`, unit: '小时', min: 1, max: 1000 },
  'ski-areas': { family: 'ski', name: '去过几个区', say: (n) => `这个雪季去过 ${n} 个区`, unit: '个', min: 1, max: 5 },
  'ski-skill': { family: 'ski', name: '练好一个技能', say: () => '练好一个技能', unit: '', min: 1, max: 4 },
  'gym-week': { family: 'gym', name: '每周健身', say: (n) => `每周健身 ${n} 次`, unit: '次', min: 1, max: 14 },
  'days-week': { family: 'all', name: '每周动几天', say: (n) => `每周动 ${n} 天`, unit: '天', min: 1, max: 7 },
  'practice-month': { family: 'all', name: '每月练高尔夫', say: (n) => `每月练高尔夫 ${n} 次`, unit: '次', min: 1, max: 31 },
  own: { family: 'all', name: '自己定的', say: () => '', unit: '', min: 0, max: 1 },
}
