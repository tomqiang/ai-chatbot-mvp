import type { AppId } from '@/shared/apps'

// 每个游戏几个人、用什么玩。只写真的支持的：加一项之前先在游戏里找到那个按钮。
export interface GameInfo {
  solo?: boolean // 一个人也能玩（含和电脑对战）
  coop?: boolean // 两个人合作
  versus?: boolean // 两个人对战
  sameScreen?: boolean // 两个人共用一台
  online?: boolean // 各用一台
  touch?: boolean // 手机、平板手指能玩
  gamepad?: boolean
}

export const GAMES: Partial<Record<AppId, GameInfo>> = {
  ashlight: { solo: true, touch: true, gamepad: true },
  'animal-bomb-party': { solo: true, coop: true, versus: true, sameScreen: true, online: true },
  'animal-gold-miners': { coop: true, sameScreen: true, online: true, touch: true },
  toyshop: { coop: true, sameScreen: true, online: true, touch: true },
  maze: { coop: true, versus: true, sameScreen: true, online: true, touch: true, gamepad: true },
  zeroday: { coop: true, sameScreen: true, online: true, touch: true },
  interrogation: { coop: true, sameScreen: true, online: true, touch: true },
  'eraser-flick': { solo: true, versus: true, sameScreen: true, online: true, touch: true },
  'desk-brawl': { solo: true, versus: true, sameScreen: true, online: true, touch: true, gamepad: true },
  lianliankan: { solo: true, touch: true },
  playground: { solo: true, touch: true },
}

export const GAME_FILTERS = [
  { id: 'solo', name: '单人' },
  { id: 'coop', name: '双人合作' },
  { id: 'versus', name: '双人对战' },
  { id: 'sameScreen', name: '同屏' },
  { id: 'online', name: '联机' },
  { id: 'touch', name: '手机可玩' },
] as const
export type GameFilter = (typeof GAME_FILTERS)[number]['id']

export function gamesWith(filter: GameFilter): AppId[] {
  return (Object.keys(GAMES) as AppId[]).filter((id) => GAMES[id]?.[filter])
}

/** 一行说清楚几个人、怎么玩、用什么。 */
export function gameLine(id: AppId): string {
  const g = GAMES[id]
  if (!g) return ''
  const who = [g.solo && '单人', g.coop && '合作', g.versus && '对战'].filter(Boolean).join('、')
  const how = [g.sameScreen && '同屏', g.online && '联机'].filter(Boolean).join('、')
  const what = g.touch ? (g.gamepad ? '触屏、手柄都行' : '触屏能玩') : '要键盘'
  return [who, how, what].filter(Boolean).join(' · ')
}
