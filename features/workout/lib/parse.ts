import { z } from 'zod'
import { getOpenAI } from '@/features/story/llm/client'
import { ANGLES, CLUB_HINTS, CLUBS, GRADES, HOLD_COLORS } from './constants'
import { circuitLabel, findGym } from './climb'
import { parseDay } from './dates'
import { convertDistance, convertWeight, round, toSmallUnit } from './units'
import { matchExercise } from './storage'
import { isSki } from './kind'
import { AREAS } from '@/features/ski/lib/pass'
import { EMPTY_SKI, LEVEL_IDS, mergeSki, tidy } from './ski'
import type { Draft, Settings, SkiBody, SkiData } from './schema'
import { recordAiUsage } from '@/shared/lib/aiUsage'
import { modelFromEnv } from '@/shared/lib/aiModel'

// Turns what the user typed (or a launch monitor screenshot, or a photo of a
// bouldering route) into draft cards.
// The AI only fills in fixed fields; it never invents numbers, and all unit
// conversion and maths happens here in code.

export const WORKOUT_MODEL = modelFromEnv('WORKOUT_MODEL')

// coach / analysis 可单独指定模型（低频，可升档）；不设就跟 WORKOUT_MODEL，
// 默认仍是 gpt-6-luna。parse 保持 WORKOUT_MODEL，不随它们变。
export function workoutCoachModel(): string {
  return modelFromEnv('WORKOUT_COACH_MODEL', WORKOUT_MODEL)
}
export function workoutAnalysisModel(): string {
  return modelFromEnv('WORKOUT_ANALYSIS_MODEL', WORKOUT_MODEL)
}

const n = { type: ['number', 'null'] }
const s = { type: ['string', 'null'] }

const AREA_IDS = AREAS.map((a) => a.id)

// Flat shape for Structured Outputs (strict mode needs every field listed).
const JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['entries', 'dayOffset', 'unparsed'],
  properties: {
    dayOffset: { type: 'integer', description: '0 = today. -1 if the user says yesterday, -2 for the day before, etc.' },
    unparsed: { ...s, description: 'Any part of the input that is not a workout and was not used, else null.' },
    entries: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['sport', 'image', 'exercise', 'exerciseKnown', 'focus', 'sets', 'weightUnit', 'golfMode', 'club', 'shots', 'distanceUnit', 'speedUnit', 'heightUnit', 'score', 'holes', 'course', 'balls', 'place', 'clubs', 'gym', 'problems', 'ski', 'minutes', 'note'],
        properties: {
          sport: { type: 'string', enum: ['gym', 'golf', 'climb', 'ski'] },
          image: { type: ['integer', 'null'], description: 'number of the picture (1 = first) this entry was read from, null if it comes only from the text' },
          exercise: { ...s, description: 'gym only: the matching name from the exercise list, or the name as the user wrote it if none matches' },
          exerciseKnown: { type: 'boolean', description: 'gym only: true if exercise is taken from the list' },
          focus: { ...s, description: 'gym only, when no exercise is named: what was trained, in the user\'s words (腿, 上肢, 胸和背), else null' },
          sets: {
            type: 'array',
            description: 'gym only: one item per set. "3 sets of 8 at 185" = three items.',
            items: { type: 'object', additionalProperties: false, required: ['reps', 'weight'], properties: { reps: n, weight: n } },
          },
          weightUnit: { type: ['string', 'null'], enum: ['lb', 'kg', null], description: 'the unit the user or picture used for weight, null if not stated' },
          golfMode: {
            type: ['string', 'null'],
            enum: ['range', 'round', 'session', null],
            description: 'range = practice shots with numbers for each shot, one club; round = a played round; session = practice with no numbers per shot (only a ball count, place, clubs or time)',
          },
          club: { type: ['string', 'null'], enum: [...CLUBS, null] },
          shots: {
            type: 'array',
            description: 'golf range only: one item per shot, read exactly as shown',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['carry', 'total', 'ballSpeed', 'launch', 'spin', 'offline', 'height', 'hangTime', 'curve'],
              properties: {
                carry: n,
                total: n,
                ballSpeed: n,
                launch: { ...n, description: 'launch angle in degrees' },
                spin: { ...n, description: 'total/back spin in rpm' },
                offline: { ...n, description: 'side distance from the target line where the ball finished: left negative, right positive' },
                height: { ...n, description: 'apex / max height / HEIGHT, in heightUnit' },
                hangTime: { ...n, description: 'hang time / flight time in seconds' },
                curve: { ...n, description: 'CURVE: how far the ball bent in the air, in heightUnit: left negative, right positive. Not the same as offline.' },
              },
            },
          },
          distanceUnit: { type: ['string', 'null'], enum: ['yd', 'm', null] },
          speedUnit: { type: ['string', 'null'], enum: ['mph', 'kmh', 'ms', null] },
          heightUnit: { type: ['string', 'null'], enum: ['ft', 'yd', 'm', null], description: 'unit of height and curve as shown (Toptracer uses FT), null if not shown' },
          score: { ...n, description: 'golf round only: total strokes' },
          holes: { type: ['integer', 'null'], enum: [9, 18, null] },
          course: s,
          balls: { ...n, description: 'golf session only: total number of balls hit' },
          place: { ...s, description: 'golf session only: where (Topgolf, 练习场 name), else null' },
          clubs: { type: 'array', description: 'golf session only: clubs the user says they used', items: { type: 'string', enum: [...CLUBS] } },
          gym: { ...s, description: 'climb only: the climbing gym if the user names one, else null' },
          problems: {
            type: 'array',
            description: 'climb only: one item per boulder problem',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['grade', 'color', 'attempts', 'sent', 'angle'],
              properties: {
                grade: { type: ['string', 'null'], enum: [...GRADES, null], description: 'V grade only when the user says one or a tag shows one' },
                color: { type: ['string', 'null'], enum: [...HOLD_COLORS, null], description: 'hold or tag colour if said or clearly shown (粉色/pink = 粉), else null' },
                attempts: n,
                sent: { type: ['boolean', 'null'], description: 'true if topped/sent/flashed, false if not, null if not said' },
                angle: { type: ['string', 'null'], enum: [...ANGLES, null] },
              },
            },
          },
          ski: {
            type: ['object', 'null'],
            description: 'ski (skiing or snowboarding) only, else null',
            additionalProperties: false,
            required: ['area', 'runs', 'green', 'blue', 'black', 'double', 'vertical', 'verticalUnit'],
            properties: {
              area: { type: ['string', 'null'], enum: [...AREA_IDS, null], description: 'base area at The Summit at Snoqualmie, only if said or shown' },
              runs: { ...n, description: 'total number of runs, only if a total is said or shown' },
              green: { ...n, description: 'green / 绿道 / 初级道 runs' },
              blue: { ...n, description: 'blue / 蓝道 / 中级道 runs' },
              black: { ...n, description: 'black / 黑道 / 高级道 runs' },
              double: { ...n, description: 'double black / 双黑 runs' },
              vertical: { ...n, description: 'total vertical descent of the day (VERTICAL, 落差), not the tallest run, not the distance' },
              verticalUnit: { type: ['string', 'null'], enum: ['ft', 'm', null] },
            },
          },
          minutes: { ...n, description: 'how long the session lasted, in minutes, only if said (1 hour = 60), else null' },
          note: { ...s, description: 'short note the user added (feeling, pain, technique), else null' },
        },
      },
    },
  },
}

const AiShot = z.object({
  carry: z.number().nullable(),
  total: z.number().nullable(),
  ballSpeed: z.number().nullable(),
  launch: z.number().nullable(),
  spin: z.number().nullable(),
  offline: z.number().nullable(),
  height: z.number().nullable(),
  hangTime: z.number().nullable(),
  curve: z.number().nullable(),
})
const AiEntry = z.object({
  sport: z.enum(['gym', 'golf', 'climb', 'ski']),
  image: z.number().int().nullable(),
  exercise: z.string().nullable(),
  exerciseKnown: z.boolean(),
  focus: z.string().nullable(),
  sets: z.array(z.object({ reps: z.number().nullable(), weight: z.number().nullable() })),
  weightUnit: z.enum(['lb', 'kg']).nullable(),
  golfMode: z.enum(['range', 'round', 'session']).nullable(),
  club: z.enum(CLUBS).nullable(),
  shots: z.array(AiShot),
  distanceUnit: z.enum(['yd', 'm']).nullable(),
  speedUnit: z.enum(['mph', 'kmh', 'ms']).nullable(),
  heightUnit: z.enum(['ft', 'yd', 'm']).nullable(),
  score: z.number().nullable(),
  holes: z.union([z.literal(9), z.literal(18)]).nullable(),
  course: z.string().nullable(),
  balls: z.number().nullable(),
  place: z.string().nullable(),
  clubs: z.array(z.enum(CLUBS)),
  gym: z.string().nullable(),
  problems: z.array(
    z.object({
      grade: z.enum(GRADES).nullable(),
      color: z.enum(HOLD_COLORS).nullable(),
      attempts: z.number().nullable(),
      sent: z.boolean().nullable(),
      angle: z.enum(ANGLES).nullable(),
    })
  ),
  ski: z
    .object({
      area: z.string().nullable(),
      runs: z.number().nullable(),
      green: z.number().nullable(),
      blue: z.number().nullable(),
      black: z.number().nullable(),
      double: z.number().nullable(),
      vertical: z.number().nullable(),
      verticalUnit: z.enum(['ft', 'm']).nullable(),
    })
    .nullable()
    .default(null),
  minutes: z.number().nullable(),
  note: z.string().nullable(),
})
export const AiResult = z.object({ entries: z.array(AiEntry).max(20), dayOffset: z.number().int(), unparsed: z.string().nullable() })
type AiAnswer = z.infer<typeof AiResult>

function systemPrompt(settings: Settings): string {
  const list = settings.exercises.map((ex) => (ex.aliases.length ? `${ex.name} (${ex.aliases.join(', ')})` : ex.name)).join('; ')
  const gyms = (settings.gyms ?? [])
    .map((g, i) => `${g.name}${i === 0 ? ' (home gym)' : ''}: ${g.circuits.length ? g.circuits.map(circuitLabel).join(', ') : 'uses V grades'}`)
    .join('; ')
  return [
    'You turn a person\'s workout log (Chinese or English text, a screenshot from a golf launch monitor or a ski tracking app, or a photo of a bouldering route) into structured data.',
    'Rules:',
    '1. Only record what is written or shown. Never guess or fill in a number that is missing: use null. Do not do any unit conversion; copy numbers as given and report the unit in the unit fields.',
    '2. Sports: gym (strength training), golf (range practice with one club per entry, or a played round), climb (bouldering), ski (skiing or snowboarding: 滑雪, 单板, 双板; never record it as gym).',
    '3. Gym: one entry per exercise. Expand "3组 8个 185磅" into three sets of {reps 8, weight 185}. If sets have different numbers, list each. If weight is not given (or it is bodyweight), weight = null. If the number of sets is not given, make one set.',
    `4. Gym exercise names must come from this list when they mean the same movement (match names and aliases, Chinese or English): ${list}. Then exerciseKnown = true. If nothing matches, write the name as the user did and exerciseKnown = false.`,
    `5. Golf clubs must be one of: ${CLUBS.join(', ')}. Hints: ${CLUB_HINTS}. A screenshot with a table of shots, or a Toptracer/Topgolf screen showing one shot (CARRY, BALL SPEED, HANG TIME, HEIGHT, CURVE), = golfMode "range", one item in shots per row/shot. Skip average/summary rows. Leave a field null when the screen does not show it. If the screenshot shows several clubs, make one entry per club.`,
    '6. Climbing: one entry for the session, one item in problems per problem (but see rule 10 for several route photos). "flash" = sent with attempts 1. Wall angles: slab 斜板, vertical 垂直, overhang 仰角/外倾, roof 屋檐.',
    `6b. Climbing grades: put a V grade (VB, V0...V17) in grade only when the user says one or a tag shows one. Put a hold or tag colour the user says ("粉色两条", "the pink one") in color, as one of: ${HOLD_COLORS.join(' ')}. Gyms: ${gyms || 'none saved'}. At a gym with colour circuits the colour is the grade, so leave grade null unless a V grade is also said; at other gyms the colour is only a label next to the V grade. Set gym when the user names a gym, else null.`,
    '7. For fields that do not belong to the entry\'s sport use null or an empty list; exerciseKnown = false when not gym.',
    '8. If the input has nothing about a workout, return an empty entries list and put the text in unparsed.',
    '9. A photo of a climbing wall or route = sport climb, one item in problems per route the text talks about (usually one). Take the grade only from the text or from a V-scale grade printed on a visible tag; a hold colour alone is not a grade, so grade = null, but put a clearly visible hold colour in color when the text does not say one. Set angle from how the wall looks (slab, vertical, overhang, roof) when it is clear, else null. Attempts and sent come only from the text, never from the picture.',
    '10. There may be several pictures, numbered in the order given (1, 2, 3...). Set image on each entry to the number of the picture it was read from. Several photos of climbing routes = one climb entry per photo, each with its own image number; the text may refer to them in order ("第一条 3 次完成，第二条没上去"), or say one thing for all. Several launch monitor screenshots or photos of a range screen: read each one and put shots hit with the same club into one entry (one item in shots per picture/shot); if no club is shown or said for any of them, treat them as the same club. Set image to the first picture of that entry.',
    '11. Practice with no numbers for each shot or set is still a workout. Golf with only a ball count, a place, clubs or a time ("在 Topgolf 打了 100 球") = golfMode "session" with balls, place, clubs and minutes; never make empty shots. Gym with no named exercise ("练了一小时腿") = exercise null, focus = what was trained, sets empty. Climbing with no single problems ("抱石两小时") = problems empty. Put the time in minutes for any entry when it is said.',
    '12. Mixed golf input ("打了 100 球，7号铁这 6 球 carry 150 ...") = range entries for the shots that have numbers, plus one golf session entry for the whole practice with the total ball count as given (do not subtract the detailed shots). Add that session entry only when a total ball count or a time for the whole practice is said; shots with numbers alone are just range entries.',
    '13. Skiing: one entry for the day with everything in ski. "3 个小时，6 次绿道，2 次蓝道" = minutes 180, green 6, blue 2, runs null (no total was said). "滑了 8 趟" = runs 8 with the levels null. 次, 趟, 圈 and "runs" all count runs. Never guess a difficulty that is not said. area: West / Summit West = west, Central = central, Silver Fir = silverfir, East = east, Alpental = alpental; another resort: area null and the place in note. A screenshot of a ski app (Slopes and the like): runs, vertical with its unit, area if the place shows it, and the total time in minutes ("2h 6m" = 126); ignore distance, top speed, tallest run and lift counts.',
  ].join('\n')
}

export class ParseError extends Error {}

// The model can't know the user's date. With it, "12/20" or "last weekend" gets the right dayOffset.
function todayLine(today?: string): string {
  if (!today) return ''
  const weekday = parseDay(today).toLocaleDateString('en-US', { weekday: 'long' })
  return `\n\nToday is ${today} (${weekday}) for the user. If the text names another day, count dayOffset back from today.`
}

// Uses the Responses API with Structured Outputs: the model's reply has to
// match JSON_SCHEMA exactly, and zod checks it again before we use it.
async function callModel(settings: Settings, text: string, images: string[], today?: string): Promise<z.infer<typeof AiResult>> {
  const content: Array<{ type: 'input_text'; text: string } | { type: 'input_image'; image_url: string; detail: 'auto' }> = []
  content.push({ type: 'input_text', text: text.trim() || (images.length > 1 ? '(no text; read the pictures)' : '(no text; read the picture)') })
  images.forEach((url, i) => {
    if (images.length > 1) content.push({ type: 'input_text', text: `Picture ${i + 1}:` })
    content.push({ type: 'input_image', image_url: url, detail: 'auto' })
  })

  const response = await getOpenAI().responses.create({
    model: WORKOUT_MODEL,
    instructions: systemPrompt(settings) + todayLine(today),
    input: [{ role: 'user', content }],
    reasoning: { effort: 'low' },
    max_output_tokens: 6000,
    // Workout logs and photos are personal: don't keep them on OpenAI's side.
    store: false,
    text: {
      format: { type: 'json_schema', name: 'workout_log', strict: true, schema: JSON_SCHEMA as Record<string, unknown> },
    },
  })
  await recordAiUsage(WORKOUT_MODEL, response.usage)
  if (response.status === 'incomplete') {
    throw new ParseError(response.incomplete_details?.reason === 'max_output_tokens' ? '输出被截断' : 'AI 没有读完')
  }
  const raw = response.output_text
  if (!raw) throw new ParseError('AI 没有返回内容')
  return AiResult.parse(JSON.parse(raw))
}

const KMH_PER_MPH = 1.609344
const MS_PER_MPH = 0.44704

function speedToMph(value: number | null, unit: 'mph' | 'kmh' | 'ms' | null): number | null {
  if (value === null) return null
  if (unit === 'kmh') return round(value / KMH_PER_MPH)
  if (unit === 'ms') return round(value / MS_PER_MPH)
  return value
}

export function toDrafts(result: AiAnswer, settings: Settings, imageCount: number): Draft[] {
  const drafts: Draft[] = []
  // 滑雪一天一份：说成几段的（上午 3 趟、下午 5 趟）加在一张卡上
  const addSki = (key: string, body: SkiBody, imageIndex: number | null) => {
    const at = drafts.findIndex((d) => d.sport === 'ski')
    const old = drafts[at]
    if (old?.sport !== 'ski') drafts.push({ key, ...body, imageIndex })
    else drafts[at] = { ...old, ...mergeSki(old, body, 'add') }
  }
  result.entries.forEach((e, i) => {
    const key = `d${Date.now()}-${i}`
    const note = e.note?.trim().slice(0, 300) || null
    const at = e.image === null ? null : e.image - 1
    const imageIndex = at !== null && at >= 0 && at < imageCount ? at : imageCount === 1 && e.sport === 'climb' ? 0 : null
    const minutes = e.minutes !== null && e.minutes > 0 ? Math.min(1440, round(e.minutes, 0)) : null
    const gymRaw = e.sport === 'gym' ? e.exercise?.trim() || '' : ''
    const gymKnown = gymRaw ? matchExercise(settings.exercises, gymRaw) : null
    // AI 偶尔还是会把滑雪说成健身，按名字认回来
    const called = e.focus?.trim() || gymRaw || '-'
    if (e.sport === 'ski' || (e.sport === 'gym' && e.sets.length === 0 && isSki({ sport: 'gym', gym: { exercise: called, sets: [], weightUnit: 'lb', session: true } }))) {
      addSki(key, { sport: 'ski', note, minutes, ski: skiData(e.ski) }, imageIndex)
    } else if (e.sport === 'gym' && e.sets.length === 0 && (!gymKnown || e.focus?.trim())) {
      // Only what was trained, no sets ("练了一小时腿").
      drafts.push({
        key,
        sport: 'gym',
        note,
        minutes,
        gym: { exercise: (e.focus?.trim() || gymRaw || '力量训练').slice(0, 60), sets: [], weightUnit: settings.weightUnit, session: true },
        unknownExercise: null,
        imageIndex,
      })
    } else if (e.sport === 'gym') {
      const raw = gymRaw
      const known = gymKnown
      const from = e.weightUnit ?? settings.weightUnit
      drafts.push({
        key,
        sport: 'gym',
        note,
        minutes,
        gym: {
          exercise: (known?.name ?? raw ?? '').slice(0, 60),
          weightUnit: settings.weightUnit,
          // A known exercise with no numbers ("今天做了深蹲") gets one empty set to fill in.
          sets: e.sets.length
            ? e.sets.slice(0, 50).map((set) => ({
                reps: set.reps === null ? null : Math.max(0, Math.round(set.reps)),
                weight: set.weight === null ? null : Math.max(0, round(convertWeight(set.weight, from, settings.weightUnit))),
              }))
            : [{ reps: null, weight: null }],
        },
        unknownExercise: known || !raw ? null : raw,
        imageIndex,
      })
    } else if (e.sport === 'golf') {
      const isRound = e.golfMode === 'round' || (e.golfMode === null && e.score !== null && e.shots.length === 0)
      const isSession = !isRound && (e.golfMode === 'session' || e.shots.length === 0)
      if (isRound) {
        drafts.push({ key, sport: 'golf', note, minutes, golf: { mode: 'round', score: e.score === null ? null : Math.max(0, Math.round(e.score)), holes: e.holes, course: e.course?.trim().slice(0, 80) || null }, imageIndex })
      } else if (isSession) {
        const clubs = [...new Set([...e.clubs, ...(e.club ? [e.club] : [])])]
        drafts.push({
          key,
          sport: 'golf',
          note,
          minutes,
          golf: { mode: 'session', balls: e.balls === null ? null : Math.max(0, Math.round(e.balls)), place: e.place?.trim().slice(0, 80) || null, clubs },
          imageIndex,
        })
      } else {
        const from = e.distanceUnit ?? settings.distanceUnit
        const d = (v: number | null) => (v === null ? null : round(convertDistance(v, from, settings.distanceUnit)))
        // heightUnit 没说时跟截图的距离单位走，不跟设置走：米制截图的高度是米。
        const small = (v: number | null) => (v === null ? null : round(toSmallUnit(v, e.heightUnit ?? (from === 'm' ? 'm' : 'ft'), settings.distanceUnit)))
        drafts.push({
          key,
          sport: 'golf',
          note,
          minutes,
          golf: {
            mode: 'range',
            club: e.club ?? '7号铁',
            distanceUnit: settings.distanceUnit,
            shots: e.shots.slice(0, 200).map((shot) => ({
              carry: d(shot.carry),
              total: d(shot.total),
              ballSpeed: speedToMph(shot.ballSpeed, e.speedUnit),
              launch: shot.launch,
              spin: shot.spin,
              offline: d(shot.offline),
              height: small(shot.height),
              hangTime: shot.hangTime,
              curve: small(shot.curve),
            })),
          },
          // the club was not stated: the card asks for it
          clubMissing: e.club === null,
          imageIndex,
        })
      }
    } else {
      // Keep the saved spelling of a gym the user already has.
      const said = e.gym?.trim().slice(0, 60) || null
      const gym = said ? findGym(settings, said)?.name ?? said : null
      drafts.push({ key, sport: 'climb', note, minutes, climb: { problems: e.problems.slice(0, 100).map((pr) => ({ ...pr, attempts: pr.attempts === null ? null : Math.max(0, Math.round(pr.attempts)) })), gym }, imageIndex })
    }
  })
  return mergeRange(drafts)
}

const FEET_PER_M = 1 / 0.3048
function skiData(s: z.infer<typeof AiEntry>['ski']): SkiData {
  if (!s) return EMPTY_SKI
  const whole = (v: number | null, max: number) => (v === null || v < 0 ? null : Math.min(max, Math.round(v)))
  return tidy({
    area: AREA_IDS.find((a) => a === s.area) ?? null,
    runs: whole(s.runs, 200),
    levels: Object.fromEntries(LEVEL_IDS.map((l) => [l, whole(s[l], 200) ?? 0])) as SkiData['levels'],
    vertical: whole(s.vertical === null ? null : s.verticalUnit === 'm' ? s.vertical * FEET_PER_M : s.vertical, 100000),
  })
}

// Range shots with the same club (or all with no club given) go on one card,
// even when they were read from different pictures.
function mergeRange(drafts: Draft[]): Draft[] {
  const out: Draft[] = []
  const byClub = new Map<string, number>()
  for (const d of drafts) {
    if (d.sport === 'golf' && d.golf.mode === 'range') {
      const club = d.clubMissing ? '?' : d.golf.club
      const at = byClub.get(club)
      const first = at === undefined ? null : out[at]
      if (first && first.sport === 'golf' && first.golf.mode === 'range') {
        out[at!] = {
          ...first,
          golf: { ...first.golf, shots: [...first.golf.shots, ...d.golf.shots].slice(0, 200) },
          note: [first.note, d.note].filter(Boolean).join('；').slice(0, 300) || null,
          // 同一次练习的几张卡合并：时长取最大的那个，不相加也不丢。
          minutes: Math.max(first.minutes ?? 0, d.minutes ?? 0) || null,
        }
        continue
      }
      byClub.set(club, out.length)
    }
    out.push(d)
  }
  return out
}

export async function parseWorkout(
  settings: Settings,
  text: string,
  images: string[],
  today?: string
): Promise<{ drafts: Draft[]; dayOffset: number; unparsed: string | null }> {
  let lastError: unknown
  // Try twice: a second answer usually fixes a malformed first one.
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const result = await callModel(settings, text, images, today)
      const dayOffset = Math.max(-30, Math.min(0, result.dayOffset))
      return { drafts: toDrafts(result, settings, images.length), dayOffset, unparsed: result.unparsed?.trim() || null }
    } catch (error) {
      lastError = error
      // Problems on OpenAI's side (bad key, model name, network) won't fix themselves.
      if (!(error instanceof ParseError) && !(error instanceof z.ZodError) && !(error instanceof SyntaxError)) break
    }
  }
  throw lastError
}
