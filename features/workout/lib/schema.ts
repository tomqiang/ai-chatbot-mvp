import { z } from 'zod'
import { DateString } from '@/shared/lib/dateString'
import { AREAS, type AreaId } from '@/features/ski/lib/pass'
import { ANGLES, CLUBS, DEFAULT_GYMS, GRADES, MAX_IMAGES, MAX_PHOTO_CHARS, MUSCLE_IDS } from './constants'

// The saved shapes. Every number may be empty: the AI leaves out what you
// didn't say, and the card asks you to fill it in.
const num = z.number().finite().nullable()
// 不能为负的量（重量、距离、球速……）和计数（次数、球数、尝试数）。
const nonNeg = z.number().finite().min(0).nullable()
const count = z.number().int().min(0).nullable()

export const WeightUnit = z.enum(['lb', 'kg'])
export type WeightUnit = z.infer<typeof WeightUnit>
export const DistanceUnit = z.enum(['yd', 'm'])
export type DistanceUnit = z.infer<typeof DistanceUnit>

export const GymSet = z.object({ reps: count, weight: nonNeg })
export type GymSet = z.infer<typeof GymSet>

export const GymData = z.object({
  exercise: z.string().trim().min(1).max(60),
  sets: z.array(GymSet).max(50),
  weightUnit: WeightUnit,
  // Only what was trained ("腿", "上肢"), no sets: exercise holds that word,
  // sets is empty, and it stays out of the per-exercise stats and records.
  session: z.boolean().optional(),
})
export type GymData = z.infer<typeof GymData>

export const GolfShot = z.object({
  carry: nonNeg,
  total: nonNeg,
  ballSpeed: nonNeg, // mph
  launch: num, // degrees
  spin: nonNeg, // rpm
  offline: num, // left (-) / right (+), same unit as distance
  // From Toptracer-style screens. Height and curve are in feet when distance is
  // in yards, in metres when distance is in metres. Older entries lack these.
  height: nonNeg.optional(), // highest point of the flight
  hangTime: nonNeg.optional(), // seconds in the air
  curve: num.optional(), // how far the ball bent in the air: left (-) / right (+)
})
export type GolfShot = z.infer<typeof GolfShot>

export const GolfData = z.discriminatedUnion('mode', [
  z.object({
    mode: z.literal('range'),
    club: z.enum(CLUBS),
    shots: z.array(GolfShot).max(200),
    distanceUnit: DistanceUnit,
  }),
  z.object({
    mode: z.literal('round'),
    score: count,
    holes: z.union([z.literal(9), z.literal(18)]).nullable(),
    course: z.string().trim().max(80).nullable(),
  }),
  // A practice session with no numbers per shot: how many balls, where, which
  // clubs. Counts for practice days and ball totals, never for club distances.
  z.object({
    mode: z.literal('session'),
    balls: count,
    place: z.string().trim().max(80).nullable(),
    clubs: z.array(z.enum(CLUBS)).max(16),
  }),
])
export type GolfData = z.infer<typeof GolfData>

export const ClimbProblem = z.object({
  project: z.string().trim().max(48).optional(),
  grade: z.enum(GRADES).nullable(),
  attempts: count,
  sent: z.boolean().nullable(),
  angle: z.enum(ANGLES).nullable(),
  // Hold or tag colour. At a gym with colour circuits it stands for a range of
  // grades when no V grade is given; otherwise it is only a label.
  color: z.string().trim().max(12).nullable().optional(),
})
export type ClimbProblem = z.infer<typeof ClimbProblem>

export const ClimbData = z.object({
  problems: z.array(ClimbProblem).max(100),
  gym: z.string().trim().max(60).nullable().optional(), // which gym; empty = the home gym
})
export type ClimbData = z.infer<typeof ClimbData>

// 滑雪：趟数、难度、落差和区域只存在滑雪日记里，一天一份（features/ski/lib/storage.ts）。
// 这个样子只在页面和接口之间用，不会原样写进数据库。
const runs200 = z.number().int().min(0).max(200)
export const SkiData = z.object({
  area: z.enum(AREAS.map((a) => a.id) as [AreaId, ...AreaId[]]).nullable(),
  runs: runs200.nullable(), // 一共几趟，包括没分难度的
  levels: z.object({ green: runs200, blue: runs200, black: runs200, double: runs200 }).partial(),
  vertical: z.number().int().min(0).max(100000).nullable(), // 英尺，和滑雪日记一样
})
export type SkiData = z.infer<typeof SkiData>

const base = {
  note: z.string().trim().max(300).nullable().optional(),
  minutes: z.number().finite().min(0).max(1440).nullable().optional(), // how long, when said
}

export const EntryBody = z.discriminatedUnion('sport', [
  z.object({ sport: z.literal('gym'), gym: GymData, ...base }),
  z.object({ sport: z.literal('golf'), golf: GolfData, ...base }),
  z.object({ sport: z.literal('climb'), climb: ClimbData, ...base }),
  z.object({ sport: z.literal('ski'), ski: SkiData, ...base }),
])
export type EntryBody = z.infer<typeof EntryBody>
export type SkiBody = Extract<EntryBody, { sport: 'ski' }>
/** 数据库里真的会有的样子：滑雪存成健身条目，见 kind.ts。 */
export type StoredBody = Exclude<EntryBody, { sport: 'ski' }>

export { DateString }

interface EntryMeta {
  id: string
  date: string // YYYY-MM-DD, the user's local day
  sequence?: number
  createdAt: string
  updatedAt?: string
  raw: string // what was typed, kept so it can be read again later
  source: 'text' | 'image' | 'manual'
  // a bouldering route photo, kept in the private Blob store
  photo?: { url: string; pathname: string } | null
}
export type StoredEntry = StoredBody & EntryMeta
// diary: 这条滑雪连着滑雪日记里的那天
export type Entry = EntryBody & EntryMeta & { diary?: boolean }

export const SaveRequest = z.object({
  delivery: z.object({ id: z.string().uuid(), owner: z.string().length(32), at: z.string().datetime() }).optional(),
  date: DateString,
  raw: z.string().max(4000),
  source: z.enum(['text', 'image', 'manual']),
  entries: z.array(EntryBody).min(1).max(20),
  // 这天已经记过滑雪时：update 按这次的改，add 是又滑了一场，加上去
  ski: z.enum(['update', 'add']).default('update'),
  // Names the user confirmed while saving: a new exercise, or a name that
  // should count as an existing one from now on.
  newExercises: z.array(z.string().trim().min(1).max(60)).max(20).default([]),
  aliases: z.array(z.object({ alias: z.string().trim().min(1).max(60), to: z.string().trim().min(1).max(60) })).max(20).default([]),
  // route photos to keep: each goes with the entry at that position in entries
  photos: z
    .array(
      z.object({
        entry: z.number().int().min(0).max(19),
        image: z.string().max(MAX_PHOTO_CHARS).regex(/^data:image\/jpeg;base64,/),
      })
    )
    .max(MAX_IMAGES)
    .default([]),
})
export type SaveRequest = z.infer<typeof SaveRequest>

export const Circuit = z.object({ color: z.string().trim().min(1).max(12), min: z.enum(GRADES), max: z.enum(GRADES) })
export const ClimbGym = z.object({ name: z.string().trim().min(1).max(60), circuits: z.array(Circuit).max(20) })

export const UpdateRequest = z.object({ date: DateString, entry: EntryBody })

export const Settings = z.object({
  weightUnit: WeightUnit,
  distanceUnit: DistanceUnit,
  exercises: z
    .array(
      z.object({
        name: z.string().min(1).max(60),
        aliases: z.array(z.string().max(60)).max(40),
        // Which muscles it works, when the user set it; otherwise the built-in table.
        muscles: z.object({ primary: z.array(z.enum(MUSCLE_IDS)).max(18), secondary: z.array(z.enum(MUSCLE_IDS)).max(18) }).optional(),
      })
    )
    .max(300),
  // Climbing gyms and their colour circuits; the first one is the home gym.
  gyms: z.array(ClimbGym).max(20).default(DEFAULT_GYMS),
})
export type Settings = z.infer<typeof Settings>

// One draft card on the log page, before it is saved.
export type Draft = EntryBody & {
  key: string
  // A gym name the AI couldn't match to the list; the user picks new or an existing one.
  unknownExercise?: string | null
  // Golf: the AI could not tell which club; the card asks.
  clubMissing?: boolean
  // How the user answered the unknown-name question.
  resolution?: 'new' | { aliasOf: string }
  // 滑雪：这天已经记过时，用户选的是改掉还是加上去
  skiMode?: 'update' | 'add' | null
  // Which of the uploaded pictures (0-based) this card was read from.
  imageIndex?: number | null
}

export interface ParseResponse {
  drafts: Draft[]
  dayOffset: number // 0 today, -1 yesterday, ...
  unparsed: string | null
}

// A goal, checked in code against the saved entries.
//   gym:   lift this weight for at least this many reps
//   carry: this club's average carry over the last 30 days
//   climb: send a problem at this grade (a colour counts by its middle grade)
//   days:  practice this many days a week (any sport); it comes round each week
const goalBase = {
  achievedAt: DateString.nullable().optional(), // day it was first reached; for days, the latest week's
}
export const GoalInput = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('gym'), exercise: z.string().trim().min(1).max(60), weight: z.number().finite().positive().max(2000), reps: z.number().int().min(1).max(100), unit: WeightUnit }),
  z.object({ kind: z.literal('carry'), club: z.enum(CLUBS), distance: z.number().finite().positive().max(500), unit: DistanceUnit }),
  z.object({ kind: z.literal('climb'), grade: z.enum(GRADES) }),
  z.object({ kind: z.literal('days'), days: z.number().int().min(1).max(7) }),
])
export type GoalInput = z.infer<typeof GoalInput>
export const Goal = z.intersection(GoalInput, z.object({ id: z.string().min(1).max(60), createdAt: z.string().max(40), ...goalBase }))
export type Goal = z.infer<typeof Goal>
