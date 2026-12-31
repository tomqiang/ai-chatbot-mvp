// Eval for the workout log parser (features/workout/lib/parse.ts).
//
// Runs every case in cases.json (and local/cases.json, if you made one)
// through the same parseWorkout the site uses, compares the result with the
// expected answer field by field, prints a report and saves it to results/.
//
//   npm run eval:workout                     all cases
//   npm run eval:workout -- --only climb     cases whose id contains "climb"
//   npm run eval:workout -- --repeat 3       run each case 3 times (how steady is it?)
//
// Needs OPENAI_API_KEY (read from .env.local if it is not set). Every case is
// one or two real API calls, billed to that key.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { extname, join } from 'path'
import { parseWorkout, WORKOUT_MODEL } from '@/features/workout/lib/parse'
import { DEFAULT_SETTINGS } from '@/features/workout/lib/storage'
import type { Draft } from '@/features/workout/lib/schema'

type Value = string | number | boolean | null
type Expected = Record<string, unknown>
interface Case {
  id: string
  input: string
  images?: string[] // file names in the same folder as the cases file
  expect: { dayOffset?: number; unparsed?: boolean; entries: Expected[] }
}
interface Check {
  path: string
  want: Value
  got: Value | undefined
  ok: boolean
}
interface CaseResult {
  id: string
  run: number
  ok: boolean
  checks: number
  passed: number
  failures: Check[]
  extraEntries: number
  error?: string
  ms: number
}

const DIR = join(process.cwd(), 'evals', 'workout-parse')
const TOLERANCE = 0.15 // numbers are rounded to 0.1 after unit conversion

function loadEnv() {
  if (process.env.OPENAI_API_KEY) return
  for (const name of ['.env.local', '.env']) {
    const file = join(process.cwd(), name)
    if (!existsSync(file)) continue
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
      if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '')
    }
  }
}

function loadCases(file: string): { cases: Case[]; dir: string } {
  if (!existsSync(file)) return { cases: [], dir: '' }
  const data = JSON.parse(readFileSync(file, 'utf8')) as { cases: Case[] }
  return { cases: data.cases, dir: join(file, '..') }
}

function imageDataUrl(file: string): string {
  const ext = extname(file).toLowerCase()
  const type = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg'
  return `data:${type};base64,${readFileSync(file).toString('base64')}`
}

function same(want: Value, got: Value | undefined): boolean {
  if (got === undefined) return false
  if (typeof want === 'number' && typeof got === 'number') return Math.abs(want - got) <= TOLERANCE
  return want === got
}

// What a draft looks like in the flat shape the expected answers use.
function flatten(d: Draft): Record<string, unknown> {
  const minutes = d.minutes ?? null
  if (d.sport === 'gym') {
    return { sport: 'gym', exercise: d.gym.exercise, unknown: Boolean(d.unknownExercise), session: Boolean(d.gym.session), sets: d.gym.sets, minutes }
  }
  if (d.sport === 'golf') {
    if (d.golf.mode === 'round') return { sport: 'golf', mode: 'round', score: d.golf.score, holes: d.golf.holes, course: d.golf.course, minutes }
    if (d.golf.mode === 'session') return { sport: 'golf', mode: 'session', balls: d.golf.balls, place: d.golf.place, clubs: d.golf.clubs, minutes }
    return { sport: 'golf', mode: 'range', club: d.clubMissing ? null : d.golf.club, shots: d.golf.shots, minutes }
  }
  if (d.sport === 'ski') return { sport: 'ski', ...d.ski, minutes }
  return { sport: 'climb', gym: d.climb.gym ?? null, problems: d.climb.problems.map((p) => ({ ...p, color: p.color ?? null })), minutes }
}

// Compare every field the expected answer lists. Lists must have the same length.
function compare(path: string, want: unknown, got: unknown, out: Check[]) {
  if (Array.isArray(want)) {
    const list = Array.isArray(got) ? got : []
    out.push({ path: `${path}.length`, want: want.length, got: list.length, ok: list.length === want.length })
    want.forEach((w, i) => compare(`${path}[${i}]`, w, list[i], out))
    return
  }
  if (want !== null && typeof want === 'object') {
    const obj = got !== null && typeof got === 'object' ? (got as Record<string, unknown>) : {}
    for (const [key, w] of Object.entries(want)) compare(path ? `${path}.${key}` : key, w, obj[key], out)
    return
  }
  const g = got === undefined ? undefined : (got as Value)
  out.push({ path, want: want as Value, got: g, ok: same(want as Value, g) })
}

// The model may list entries in another order: pair each expected entry with
// the best unused entry of the same kind.
function pair(expected: Expected[], actual: Record<string, unknown>[]): Array<Record<string, unknown> | null> {
  const used = new Set<number>()
  return expected.map((e) => {
    const kind = (a: Record<string, unknown>) => a.sport === e.sport && (e.mode === undefined || a.mode === e.mode)
    const key = (a: Record<string, unknown>) => (e.exercise !== undefined && a.exercise === e.exercise) || (e.club !== undefined && a.club === e.club)
    let at = actual.findIndex((a, i) => !used.has(i) && kind(a) && key(a))
    if (at < 0) at = actual.findIndex((a, i) => !used.has(i) && kind(a))
    if (at < 0) return null
    used.add(at)
    return actual[at]
  })
}

async function runCase(c: Case, dir: string, run: number): Promise<CaseResult> {
  const started = Date.now()
  const checks: Check[] = []
  let extraEntries = 0
  try {
    const images = (c.images ?? []).map((name) => imageDataUrl(join(dir, name)))
    const result = await parseWorkout(DEFAULT_SETTINGS, c.input, images)
    if (c.expect.dayOffset !== undefined) {
      checks.push({ path: 'dayOffset', want: c.expect.dayOffset, got: result.dayOffset, ok: result.dayOffset === c.expect.dayOffset })
    }
    if (c.expect.unparsed !== undefined) {
      const got = result.unparsed !== null
      checks.push({ path: 'unparsed', want: c.expect.unparsed, got, ok: got === c.expect.unparsed })
    }
    const actual = result.drafts.map(flatten)
    const paired = pair(c.expect.entries, actual)
    c.expect.entries.forEach((want, i) => {
      const got = paired[i]
      if (!got) checks.push({ path: `entries[${i}]`, want: String(want.sport), got: null, ok: false })
      else compare(`entries[${i}]`, want, got, checks)
    })
    extraEntries = Math.max(0, actual.length - paired.filter(Boolean).length)
  } catch (error) {
    return { id: c.id, run, ok: false, checks: 1, passed: 0, failures: [], extraEntries: 0, error: error instanceof Error ? error.message : String(error), ms: Date.now() - started }
  }
  const failures = checks.filter((x) => !x.ok)
  return {
    id: c.id,
    run,
    ok: failures.length === 0 && extraEntries === 0,
    checks: checks.length,
    passed: checks.length - failures.length,
    failures,
    extraEntries,
    ms: Date.now() - started,
  }
}

async function pool<T, R>(items: T[], limit: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length)
  let next = 0
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++
        out[i] = await work(items[i])
      }
    })
  )
  return out
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`)
  return i >= 0 ? process.argv[i + 1] : undefined
}

async function main() {
  loadEnv()
  if (!process.env.OPENAI_API_KEY) {
    console.error('没有 OPENAI_API_KEY：在 .env.local 里加上，或者 export 一下再跑。')
    process.exit(1)
  }
  const only = arg('only')
  const repeat = Math.max(1, Number(arg('repeat') ?? 1) || 1)

  const sets = [loadCases(join(DIR, 'cases.json')), loadCases(join(DIR, 'local', 'cases.json'))]
  const jobs = sets
    .flatMap((s) => s.cases.map((c) => ({ c, dir: s.dir })))
    .filter(({ c }) => !only || c.id.includes(only))
    .flatMap((job) => Array.from({ length: repeat }, (_, run) => ({ ...job, run })))
  if (jobs.length === 0) {
    console.error('没有要跑的样例。')
    process.exit(1)
  }

  console.log(`模型 ${WORKOUT_MODEL}，${jobs.length} 次解析…\n`)
  const started = Date.now()
  const results = await pool(jobs, 4, ({ c, dir, run }) => runCase(c, dir, run))

  for (const r of results) {
    const tag = repeat > 1 ? ` #${r.run + 1}` : ''
    if (r.error) {
      console.log(`✗ ${r.id}${tag}  出错：${r.error}`)
      continue
    }
    console.log(`${r.ok ? '✓' : '✗'} ${r.id}${tag}  ${r.passed}/${r.checks}  ${(r.ms / 1000).toFixed(1)}s`)
    for (const f of r.failures) console.log(`    ${f.path}: 应该是 ${JSON.stringify(f.want)}，得到 ${JSON.stringify(f.got ?? '缺少')}`)
    if (r.extraEntries > 0) console.log(`    多出 ${r.extraEntries} 条记录`)
  }

  const passedCases = results.filter((r) => r.ok).length
  const checks = results.reduce((n, r) => n + r.checks, 0)
  const passed = results.reduce((n, r) => n + r.passed, 0)
  const bySport = new Map<string, { ok: number; all: number }>()
  for (const r of results) {
    const sport = r.id.split('-')[0]
    const s = bySport.get(sport) ?? { ok: 0, all: 0 }
    s.all++
    if (r.ok) s.ok++
    bySport.set(sport, s)
  }
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 1000) / 10}%` : '–')

  console.log(`\n全对的样例 ${passedCases}/${results.length}（${pct(passedCases, results.length)}）`)
  console.log(`字段正确率 ${passed}/${checks}（${pct(passed, checks)}）`)
  console.log(`按类别：${[...bySport].map(([k, s]) => `${k} ${s.ok}/${s.all}`).join('，')}`)
  console.log(`用时 ${((Date.now() - started) / 1000).toFixed(1)}s`)

  const outDir = join(DIR, 'results')
  mkdirSync(outDir, { recursive: true })
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const file = join(outDir, `${stamp}.json`)
  writeFileSync(file, JSON.stringify({ model: WORKOUT_MODEL, at: new Date().toISOString(), repeat, passedCases, cases: results.length, passed, checks, results }, null, 2))
  console.log(`结果存在 ${file}`)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
