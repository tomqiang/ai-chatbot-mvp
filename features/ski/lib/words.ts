// 日记里可以点的选项。单独放，页面和统计都用。
export const TERRAIN = { green: '绿道', blue: '蓝道', black: '黑道', park: '公园', tree: '树林' } as const
// 数趟数时每趟选的难度。双黑在日记的「雪道」里算黑道。
export const LEVELS = { green: '绿道', blue: '蓝道', black: '黑道', double: '双黑' } as const
export type Level = keyof typeof LEVELS
export const SNOW = { powder: '粉雪', groomed: '压雪', packed: '硬实', ice: '冰', wet: '湿重', spring: '春雪', mixed: '杂雪' } as const
export const VISIBILITY = { clear: '清楚', flat: '光线平', fog: '有雾', snowing: '下雪' } as const
export const CROWDS = { few: '人少', some: '一般', many: '人多' } as const
export type Terrain = keyof typeof TERRAIN
export type Snow = keyof typeof SNOW
export type Visibility = keyof typeof VISIBILITY
export type Crowds = keyof typeof CROWDS
export const keys = <T extends object>(o: T) => Object.keys(o) as [keyof T & string, ...(keyof T & string)[]]

export function hoursText(minutes: number) {
  const h = minutes / 60
  return `${Number.isInteger(h) ? h : h.toFixed(1)} 小时`
}
