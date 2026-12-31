// Fixed lists the AI must pick from, so the same thing is always saved under
// the same name and the charts can group it.

export type Sport = 'gym' | 'golf' | 'climb' | 'ski'

export const SPORTS: { id: Sport; name: string; color: string }[] = [
  { id: 'gym', name: '健身', color: '#ff9f5a' },
  { id: 'golf', name: '高尔夫', color: '#5ad69a' },
  { id: 'climb', name: '抱石', color: '#a78bfa' },
  { id: 'ski', name: '滑雪', color: '#7fb8ff' },
]

export function sportName(sport: Sport): string {
  return SPORTS.find((s) => s.id === sport)?.name ?? sport
}

export function sportColor(sport: Sport): string {
  return SPORTS.find((s) => s.id === sport)?.color ?? '#7ee0c8'
}

export const CLUBS = [
  '1号木',
  '3号木',
  '5号木',
  '混合杆',
  '3号铁',
  '4号铁',
  '5号铁',
  '6号铁',
  '7号铁',
  '8号铁',
  '9号铁',
  'P杆',
  'A杆',
  'S杆',
  'L杆',
  '推杆',
] as const
export type Club = (typeof CLUBS)[number]

// Names people use for each club, given to the AI as hints.
export const CLUB_HINTS = '1号木=Driver/开球木/D; 3号木=3W/3 wood; 5号木=5W; 混合杆=Hybrid/铁木/H/4H; 7号铁=7i/7 iron/7铁; P杆=PW/pitching wedge; A杆=AW/GW/gap wedge/50度; S杆=SW/sand wedge/沙坑杆/56度; L杆=LW/lob wedge/60度; 推杆=Putter'

export const GRADES = ['VB', 'V0', 'V1', 'V2', 'V3', 'V4', 'V5', 'V6', 'V7', 'V8', 'V9', 'V10', 'V11', 'V12', 'V13', 'V14', 'V15', 'V16', 'V17'] as const
export type Grade = (typeof GRADES)[number]

export function gradeValue(grade: string): number {
  if (grade === 'VB') return -1
  const n = Number(grade.replace(/^V/i, ''))
  return Number.isFinite(n) ? n : -1
}

// A gym that grades by colour circuits: each colour covers a range of V grades.
export interface Circuit {
  color: string // short Chinese colour word: 黄, 红, 绿 ...
  min: Grade
  max: Grade
}
export interface ClimbGym {
  name: string
  circuits: Circuit[] // easiest first; empty for a gym that uses V grades
}

// Tom's home gym. The first gym in the list is the default one.
export const DEFAULT_GYMS: ClimbGym[] = [
  {
    name: 'Bouldering Project',
    circuits: [
      { color: '黄', min: 'VB', max: 'V0' },
      { color: '红', min: 'V0', max: 'V2' },
      { color: '绿', min: 'V1', max: 'V3' },
      { color: '紫', min: 'V2', max: 'V4' },
      { color: '橙', min: 'V3', max: 'V5' },
      { color: '黑', min: 'V4', max: 'V6' },
      { color: '蓝', min: 'V5', max: 'V7' },
      { color: '粉', min: 'V6', max: 'V8' },
      { color: '白', min: 'V8', max: 'V10' },
    ],
  },
]

// Colours that may be written on a hold or a tag, as the AI should name them.
export const HOLD_COLORS = ['黄', '红', '绿', '紫', '橙', '黑', '蓝', '粉', '白', '灰', '棕', '青'] as const

export const ANGLES = ['slab', 'vertical', 'overhang', 'roof'] as const
export type Angle = (typeof ANGLES)[number]
export const ANGLE_NAMES: Record<Angle, string> = {
  slab: '斜板',
  vertical: '垂直',
  overhang: '仰角',
  roof: '屋檐',
}

// Muscle groups on the weekly body diagram, front to back, top to bottom.
export const MUSCLES = [
  { id: 'chest', name: '胸' },
  { id: 'frontDelt', name: '前三角' },
  { id: 'sideDelt', name: '中三角' },
  { id: 'rearDelt', name: '后三角' },
  { id: 'traps', name: '斜方肌' },
  { id: 'upperBack', name: '菱形/上背' },
  { id: 'lats', name: '背阔肌' },
  { id: 'lowerBack', name: '下背' },
  { id: 'biceps', name: '二头' },
  { id: 'triceps', name: '三头' },
  { id: 'forearms', name: '前臂' },
  { id: 'abs', name: '腹直肌' },
  { id: 'obliques', name: '腹斜肌' },
  { id: 'glutes', name: '臀' },
  { id: 'quads', name: '股四头' },
  { id: 'hamstrings', name: '腘绳肌' },
  { id: 'adductors', name: '大腿内侧' },
  { id: 'calves', name: '小腿' },
] as const
export type MuscleId = (typeof MUSCLES)[number]['id']
export const MUSCLE_IDS = MUSCLES.map((m) => m.id) as [MuscleId, ...MuscleId[]]

// Which muscles an exercise works: primary ones count a full set per set,
// secondary ones half.
export interface MuscleSplit {
  primary: MuscleId[]
  secondary: MuscleId[]
}

export interface Exercise {
  name: string
  aliases: string[]
  // Set by the user in settings; without it the built-in table is used.
  muscles?: MuscleSplit
}

// Starting list of gym exercises; new ones are added when the user confirms.
export const DEFAULT_EXERCISES: Exercise[] = [
  { name: '深蹲', aliases: ['squat', 'back squat', '杠铃深蹲', '后蹲'] },
  { name: '前蹲', aliases: ['front squat'] },
  { name: '卧推', aliases: ['bench', 'bench press', '平板卧推', '杠铃卧推'] },
  { name: '上斜卧推', aliases: ['incline bench', 'incline press'] },
  { name: '哑铃卧推', aliases: ['db bench', 'dumbbell bench press'] },
  { name: '硬拉', aliases: ['deadlift', 'dl', '传统硬拉'] },
  { name: '罗马尼亚硬拉', aliases: ['rdl', 'romanian deadlift'] },
  { name: '推举', aliases: ['ohp', 'overhead press', '肩推', '站姿推举', 'military press'] },
  { name: '引体向上', aliases: ['pull up', 'pullup', 'pull-up', 'chin up', '引体'] },
  { name: '杠铃划船', aliases: ['barbell row', 'row', '划船', 'bent over row'] },
  { name: '高位下拉', aliases: ['lat pulldown', 'pulldown', '下拉'] },
  { name: '坐姿划船', aliases: ['seated row', 'cable row'] },
  { name: '腿举', aliases: ['leg press'] },
  { name: '弓步蹲', aliases: ['lunge', 'lunges', '箭步蹲'] },
  { name: '二头弯举', aliases: ['curl', 'bicep curl', '弯举'] },
  { name: '双杠臂屈伸', aliases: ['dip', 'dips', '臂屈伸'] },
  { name: '俯卧撑', aliases: ['push up', 'pushup', 'push-up'] },
  { name: '平板支撑', aliases: ['plank'] },
]

export const MAX_INPUT_CHARS = 2000
// Data URL length limit for an uploaded picture (after resizing in the browser).
export const MAX_IMAGE_CHARS = 3_000_000
// A route photo kept with an entry is shrunk further first (about 1200 px).
export const MAX_PHOTO_CHARS = 1_500_000
// Pictures sent together in one go. A request to the site can be at most
// 4.5 MB, so all pictures together stay under 4 million characters.
export const MAX_IMAGES = 6
export const MAX_TOTAL_IMAGE_CHARS = 4_000_000
