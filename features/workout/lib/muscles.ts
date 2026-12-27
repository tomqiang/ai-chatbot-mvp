import { MUSCLE_IDS, MUSCLES, type MuscleId, type MuscleSplit } from './constants'
import { isStrength } from './kind'
import type { Entry, Settings } from './schema'

// Sets per muscle for one week, for the body diagram on the weekly summary.
// All in code, no AI: each gym set counts one set for the muscles an exercise
// mainly works and half a set for the ones it helps. Bouldering and golf have
// no sets, so each session counts a fixed amount, marked as an estimate.

const split = (primary: MuscleId[], secondary: MuscleId[] = []): MuscleSplit => ({ primary, secondary })

// The built-in table, by the exercise names in the default list.
export const DEFAULT_MUSCLE_MAP: Record<string, MuscleSplit> = {
  深蹲: split(['quads', 'glutes'], ['adductors', 'lowerBack']),
  前蹲: split(['quads'], ['glutes', 'abs']),
  卧推: split(['chest'], ['frontDelt', 'triceps']),
  上斜卧推: split(['chest', 'frontDelt'], ['triceps']),
  哑铃卧推: split(['chest'], ['frontDelt', 'triceps']),
  硬拉: split(['hamstrings', 'glutes', 'lowerBack'], ['traps', 'forearms', 'quads']),
  罗马尼亚硬拉: split(['hamstrings', 'glutes'], ['lowerBack', 'forearms']),
  推举: split(['frontDelt', 'sideDelt'], ['triceps', 'traps']),
  引体向上: split(['lats'], ['biceps', 'upperBack', 'forearms']),
  杠铃划船: split(['lats', 'upperBack'], ['biceps', 'rearDelt', 'lowerBack']),
  高位下拉: split(['lats'], ['biceps', 'upperBack']),
  坐姿划船: split(['upperBack', 'lats'], ['biceps', 'rearDelt']),
  腿举: split(['quads', 'glutes'], ['adductors']),
  弓步蹲: split(['quads', 'glutes'], ['hamstrings', 'adductors']),
  二头弯举: split(['biceps'], ['forearms']),
  双杠臂屈伸: split(['triceps', 'chest'], ['frontDelt']),
  俯卧撑: split(['chest'], ['triceps', 'frontDelt', 'abs']),
  平板支撑: split(['abs'], ['obliques']),
}

// For exercises added later, guessed from words in the name. The first rule
// that matches wins, so the narrower words come first.
const NAME_RULES: [RegExp, MuscleSplit][] = [
  [/举腿|leg raise|卷腹|crunch|仰卧起坐|sit.?up/i, split(['abs'], ['obliques'])],
  [/侧平举|lateral raise/i, split(['sideDelt'])],
  [/面拉|face pull|反向飞鸟|reverse fly|俯身飞鸟/i, split(['rearDelt'], ['upperBack'])],
  [/飞鸟|夹胸|fly|crossover/i, split(['chest'])],
  [/腿弯举|leg curl/i, split(['hamstrings'])],
  [/腿屈伸|leg extension/i, split(['quads'])],
  [/提踵|calf/i, split(['calves'])],
  [/臀推|臀桥|hip thrust|glute bridge/i, split(['glutes'], ['hamstrings'])],
  [/内收|adduct/i, split(['adductors'])],
  [/耸肩|shrug/i, split(['traps'])],
  [/三头|tricep|下压|pushdown|skull/i, split(['triceps'])],
  [/腕弯举|(wrist|forearm).*curl/i, split(['forearms'])],
  [/弯举|curl/i, split(['biceps'], ['forearms'])],
  [/划船|\brows?\b/i, split(['lats', 'upperBack'], ['biceps', 'rearDelt'])],
  [/下拉|引体|pull.?up|chin.?up|pull.?down/i, split(['lats'], ['biceps', 'upperBack'])],
  [/蹲|squat|lunge/i, split(['quads', 'glutes'], ['adductors'])],
  [/硬拉|deadlift/i, split(['hamstrings', 'glutes', 'lowerBack'], ['forearms'])],
  // "press" alone says little: legs, chest and shoulders all have one
  [/腿举|leg press/i, split(['quads', 'glutes'], ['adductors'])],
  [/推举|肩推|(shoulder|overhead|military|arnold).*press/i, split(['frontDelt', 'sideDelt'], ['triceps'])],
  [/卧推|推胸|(bench|chest|incline|decline|floor).*press|\bbench\b(?!.*dip)|俯卧撑|push.?up/i, split(['chest'], ['frontDelt', 'triceps'])],
  [/press/i, split(['frontDelt', 'sideDelt'], ['triceps'])],
  [/握力|grip|farmer/i, split(['forearms'], ['traps'])],
]

// A gym record that only says what was trained ("练了腿"): words to muscles.
const SESSION_RULES: [RegExp, MuscleId[]][] = [
  [/全身/, ['chest', 'lats', 'quads', 'glutes', 'hamstrings', 'frontDelt', 'abs']],
  [/腿|下肢|leg/i, ['quads', 'hamstrings', 'glutes', 'calves']],
  [/上肢/, ['chest', 'lats', 'frontDelt', 'biceps', 'triceps']],
  [/胸|chest/i, ['chest', 'triceps']],
  [/背|back/i, ['lats', 'upperBack', 'biceps']],
  [/肩|shoulder/i, ['frontDelt', 'sideDelt', 'rearDelt']],
  [/手臂|胳膊|arm/i, ['biceps', 'triceps', 'forearms']],
  [/核心|腹|core|abs/i, ['abs', 'obliques']],
  [/臀|glute/i, ['glutes']],
]
const SESSION_SETS = 3

// One bouldering day or one golf day, in sets. Counted once per day, since a
// day's climbing is often saved as one record per route (one per photo).
const CLIMB_SETS: [MuscleId, number][] = [
  ['forearms', 4],
  ['lats', 4],
  ['upperBack', 2],
  ['biceps', 2],
  ['abs', 2],
]
const GOLF_SETS: [MuscleId, number][] = [
  ['obliques', 2],
  ['abs', 1],
  ['glutes', 1],
]

export type MuscleSource = 'gym' | 'climb' | 'golf'

export interface MuscleItem {
  label: string // what was done: an exercise name, 抱石, 高尔夫
  sets: number // as counted for this muscle
  rawSets: number | null // sets done, when it counted half
  role: 'primary' | 'secondary' | 'estimate'
  source: MuscleSource
}

export interface MuscleWeek {
  sets: Record<MuscleId, number>
  items: Record<MuscleId, MuscleItem[]>
  unmapped: string[] // gym exercises with no muscles known
  trained: number // muscles with any sets
}

export function musclesFor(name: string, settings: Settings): MuscleSplit | null {
  const own = settings.exercises.find((ex) => ex.name === name)?.muscles
  if (own) return own
  if (DEFAULT_MUSCLE_MAP[name]) return DEFAULT_MUSCLE_MAP[name]
  for (const [re, m] of NAME_RULES) if (re.test(name)) return m
  return null
}

export function muscleName(id: MuscleId): string {
  return MUSCLES.find((m) => m.id === id)?.name ?? id
}

export function muscleWeek(entries: Entry[], settings: Settings): MuscleWeek {
  const sets = Object.fromEntries(MUSCLE_IDS.map((id) => [id, 0])) as Record<MuscleId, number>
  const items = Object.fromEntries(MUSCLE_IDS.map((id) => [id, [] as MuscleItem[]])) as Record<MuscleId, MuscleItem[]>
  const unmapped = new Set<string>()

  const add = (id: MuscleId, label: string, n: number, raw: number | null, role: MuscleItem['role'], source: MuscleSource) => {
    sets[id] += n
    const same = items[id].find((x) => x.label === label && x.role === role)
    if (same) {
      same.sets += n
      if (raw !== null) same.rawSets = (same.rawSets ?? 0) + raw
    } else {
      items[id].push({ label, sets: n, rawSets: raw, role, source })
    }
  }

  const golfDays = new Set<string>()
  const climbDays = new Set<string>()
  for (const e of entries) {
    if (e.sport === 'gym') {
      const g = e.gym
      if (g.session) {
        const hit = new Set<MuscleId>()
        for (const [re, ids] of SESSION_RULES) if (re.test(g.exercise)) ids.forEach((id) => hit.add(id))
        // 滑雪和拉伸不是力量训练，不催着去勾肌群
        if (hit.size === 0 && isStrength(e)) unmapped.add(g.exercise)
        for (const id of hit) add(id, g.exercise, SESSION_SETS, null, 'estimate', 'gym')
        continue
      }
      const n = g.sets.length
      if (n === 0) continue
      const m = musclesFor(g.exercise, settings)
      if (!m) {
        unmapped.add(g.exercise)
        continue
      }
      for (const id of m.primary) add(id, g.exercise, n, null, 'primary', 'gym')
      for (const id of m.secondary) if (!m.primary.includes(id)) add(id, g.exercise, n / 2, n, 'secondary', 'gym')
    } else if (e.sport === 'climb') {
      climbDays.add(e.date)
    } else if (e.sport === 'golf') {
      golfDays.add(e.date)
    }
  }
  for (let i = 0; i < climbDays.size; i++) for (const [id, n] of CLIMB_SETS) add(id, '抱石', n, null, 'estimate', 'climb')
  for (let i = 0; i < golfDays.size; i++) for (const [id, n] of GOLF_SETS) add(id, '高尔夫', n, null, 'estimate', 'golf')

  for (const id of MUSCLE_IDS) items[id].sort((a, b) => b.sets - a.sets)
  return { sets, items, unmapped: [...unmapped], trained: MUSCLE_IDS.filter((id) => sets[id] > 0).length }
}

// 0 = not trained, then 1–2, 3–5, 6–8, 9+ sets.
export function muscleLevel(sets: number): 0 | 1 | 2 | 3 | 4 {
  if (sets <= 0) return 0
  if (sets < 3) return 1
  if (sets < 6) return 2
  if (sets < 9) return 3
  return 4
}

// Groups of muscles that were all left untrained, for a plain hint.
export const MUSCLE_AREAS: { name: string; ids: MuscleId[] }[] = [
  { name: '腿', ids: ['quads', 'hamstrings', 'adductors', 'calves'] },
  { name: '胸', ids: ['chest'] },
  { name: '背', ids: ['lats', 'upperBack', 'traps', 'lowerBack'] },
  { name: '肩', ids: ['frontDelt', 'sideDelt', 'rearDelt'] },
  { name: '手臂', ids: ['biceps', 'triceps', 'forearms'] },
  { name: '核心', ids: ['abs', 'obliques'] },
]
