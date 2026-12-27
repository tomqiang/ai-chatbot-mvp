import type { AppId } from '@/shared/apps'
import type { PlanKind, SportType } from './names'

// 每种运动的颜色和图标。tint 是按钮和图标的亮色，上面放深色字；deep 是上半屏的底色。
export interface Look {
  tint: string
  deep: string
  icon: AppId
}
const GYM: Look = { tint: '#ff9f5a', deep: '#7d441d', icon: 'workout' }
const GOLF: Look = { tint: '#5ad69a', deep: '#17603f', icon: 'golf' }
const REST: Look = { tint: '#a9bccd', deep: '#35475a', icon: 'workout' }

export const LOOK: Record<PlanKind | SportType, Look> = {
  gym: GYM,
  golf_round: GOLF,
  golf_range: GOLF,
  golf_practice: GOLF,
  swing_analysis: { tint: '#ffd08a', deep: '#6b4f1e', icon: 'swing' },
  ski: { tint: '#7fb8ff', deep: '#1f4f9a', icon: 'ski' },
  climbing: { tint: '#a78bfa', deep: '#46368a', icon: 'climb' },
  recovery: REST,
  rest: REST,
  custom: REST,
}
