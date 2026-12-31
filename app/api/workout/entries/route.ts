import { NextResponse } from 'next/server'
import { badRequest, withUser } from '@/features/workout/lib/api'
import { ownerKey } from '@/features/workout/lib/auth'
import { savePhoto } from '@/features/workout/lib/photos'
import { findRecords, pickRecords } from '@/features/workout/lib/records'
import { DateString, SaveRequest, type Entry } from '@/features/workout/lib/schema'
import { splitSki } from '@/features/workout/lib/ski'
import { saveSki } from '@/features/ski/lib/fromWorkout'
import { SkiError } from '@/features/ski/lib/storage'
import { addEntries, checkGoals, getSettings, learnExercises, listUpTo, previousLoggedDay } from '@/features/workout/lib/storage'

export const dynamic = 'force-dynamic'

// GET ?from=YYYY-MM-DD&to=YYYY-MM-DD  -> entries in that range, the records
// they set, and the newest earlier day that has entries (for "load older").
export async function GET(request: Request) {
  return withUser(async (user) => {
    const url = new URL(request.url)
    const from = DateString.safeParse(url.searchParams.get('from'))
    const to = DateString.safeParse(url.searchParams.get('to'))
    if (!from.success || !to.success) return badRequest('日期格式不对。')
    const [all, older, settings] = await Promise.all([listUpTo(user, to.data), previousLoggedDay(user, from.data), getSettings(user)])
    const entries = all.filter((e) => e.date >= from.data)
    const records = pickRecords(findRecords(all, settings), entries.map((e) => e.id))
    return NextResponse.json({ entries, older, records })
  })
}

export async function POST(request: Request) {
  return withUser(async (user) => {
    const body = SaveRequest.parse(await request.json().catch(() => null))
    if (body.delivery && (body.delivery.owner !== ownerKey(user) || body.photos.length)) return badRequest('请切换回记录时的账号。')
    // 滑雪写进滑雪日记，一天一份；一次交上来几条就先合成一条。别的照旧。
    const { ski, others, names } = splitSki(body.entries)
    await learnExercises(user, body.newExercises.filter((n) => !names.includes(n)), body.aliases)
    // keep each route photo with its entry; if the photo store fails, save the
    // entries anyway and say so
    const wanted = body.photos.filter((p, i, all) => others.some((o) => o.at === p.entry) && all.findIndex((q) => q.entry === p.entry) === i)
    const saved = await Promise.allSettled(wanted.map((p) => savePhoto(user, p.image)))
    const photos = new Map<number, Awaited<ReturnType<typeof savePhoto>>>()
    let failed = 0
    saved.forEach((r, i) => {
      const at = others.findIndex((o) => o.at === wanted[i].entry)
      if (r.status === 'fulfilled') photos.set(at, r.value)
      else {
        failed++
        console.error('Workout photo upload failed:', r.reason)
      }
    })
    const photoError = failed === 0 ? null : failed === wanted.length && failed === 1 ? '记录已保存，但照片没存上。' : `记录已保存，但有 ${failed} 张照片没存上。`
    const entries: Entry[] = others.length ? await addEntries(user, body.date, body.raw, body.source, others.map((o) => o.body), photos, body.delivery) : []
    if (ski) {
      try {
        const saved = await saveSki(user, body.date, ski, { mode: body.ski, raw: body.raw, source: body.source, delivery: body.delivery })
        if (saved) entries.push(saved)
      } catch (error) {
        if (error instanceof SkiError) return badRequest(error.message)
        throw error
      }
    }
    const [all, settings] = await Promise.all([listUpTo(user, body.date), getSettings(user)])
    const records = pickRecords(findRecords(all, settings), entries.map((e) => e.id))
    // goals this save reached; a goal check that fails must not fail the save
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' })
    const goalHits = await checkGoals(user, today)
      .then((r) => r.hits.map((h) => h.title))
      .catch((error) => {
        console.error('Workout goal check failed:', error)
        return [] as string[]
      })
    return NextResponse.json({ entries, records, photoError, goalHits })
  })
}
