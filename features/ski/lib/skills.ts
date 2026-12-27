// 滑雪技能：练到哪一步全由自己说，不按练了几天自动升级，也不催着上更难的雪道。
import type { SkiDay, SkillRecord } from './storage'

export const SKILL_STATES = ['none', 'learning', 'can', 'steady', 'solid'] as const
export type SkillState = (typeof SKILL_STATES)[number]
export const STATE_NAME: Record<SkillState, string> = { none: '尚未开始', learning: '正在学习', can: '可以完成', steady: '比较稳定', solid: '已熟练' }

export type Board = 'ski' | 'snowboard'
export interface Skill {
  id: string
  name: string
  group: string
}
const make = (group: string, list: [string, string][]): Skill[] => list.map(([id, name]) => ({ id, name, group }))

const SKI: Skill[] = [
  ...make('基础', [
    ['gear', '熟悉装备'],
    ['balance', '平衡'],
    ['stop', '控制停下'],
    ['speed', '控制速度'],
    ['basic-turn', '基本转弯'],
  ]),
  ...make('中级', [
    ['parallel', '平行转弯'],
    ['edge', '换刃'],
    ['shape', '转弯形状'],
    ['pole', '点杖'],
    ['linked', '连续转弯'],
  ]),
  ...make('进阶', [
    ['carving', '刻滑'],
    ['short-turn', '小回转'],
    ['variable', '杂雪'],
    ['mogul', '蘑菇'],
    ['powder', '粉雪'],
  ]),
]
const SNOWBOARD: Skill[] = [
  ...make('基础', [
    ['sb-gear', '熟悉装备'],
    ['sb-skate', '单脚滑行'],
    ['sb-slip', '推坡'],
    ['sb-leaf', '落叶飘'],
    ['sb-stop', '控制停下'],
  ]),
  ...make('中级', [
    ['sb-toe', '前刃转弯'],
    ['sb-heel', '后刃转弯'],
    ['sb-linked', '连续换刃'],
    ['sb-speed', '控制速度'],
    ['sb-shape', '转弯形状'],
  ]),
  ...make('进阶', [
    ['sb-carving', '刻滑'],
    ['sb-switch', '反脚滑'],
    ['sb-variable', '杂雪'],
    ['sb-mogul', '蘑菇'],
    ['sb-powder', '粉雪'],
  ]),
]
const SETS: Record<Board, Skill[]> = { ski: SKI, snowboard: SNOWBOARD }
const ALL = new Map([...SKI, ...SNOWBOARD].map((s) => [s.id, s]))

type Records = Record<string, SkillRecord>
/** 这种板的技能，后面接自己加的。 */
export const skillsFor = (board: Board, records: Records): Skill[] => [
  ...SETS[board],
  ...Object.entries(records)
    .filter(([, r]) => r.custom && r.board === board)
    .map(([id, r]) => ({ id, name: r.custom!, group: '自己加的' })),
]
export const skillName = (id: string, records: Records): string => ALL.get(id)?.name ?? records[id]?.custom ?? '删掉的技能'
export const knownSkill = (id: string, records: Records) => ALL.has(id) || !!records[id]?.custom

export interface SkillFacts {
  days: number
  first: string | null
  last: string | null
}
/** 哪天练过，从日记里数，不另外存。 */
type Practised = Pick<SkiDay, 'date' | 'skills'>
export function skillFacts(id: string, days: Practised[]): SkillFacts {
  const list = days.filter((d) => d.skills?.includes(id)).map((d) => d.date).sort()
  return { days: list.length, first: list[0] ?? null, last: list.at(-1) ?? null }
}

/** 记日记时先给哪几个：想练的、最近练过的、正在学的，凑够六个。 */
export function quickSkills(board: Board, records: Records, days: Practised[], n = 6): Skill[] {
  const all = skillsFor(board, records)
  const recent = [...days].sort((a, b) => b.date.localeCompare(a.date)).flatMap((d) => d.skills ?? [])
  const rank = (s: Skill) => {
    const r = records[s.id]
    if (r?.goal) return 0
    const at = recent.indexOf(s.id)
    if (at >= 0) return 1 + at / 1000
    if (r?.state === 'learning' || r?.state === 'can') return 2
    return s.group === '中级' ? 3 : s.group === '基础' ? 4 : 5
  }
  return [...all].sort((a, b) => rank(a) - rank(b)).slice(0, n)
}
