import { identity, reply } from '@/features/watch/auth'
import { getSettings, library, listEntries } from '@/features/workout/lib/storage'
import { ownerKey } from '@/features/workout/lib/auth'
import { getLines } from '@/features/climb/lib/storage'
import { getData } from '@/features/sports/lib/storage'
import { getRounds, getWant } from '@/features/golf/lib/storage'
import { addDays } from '@/features/workout/lib/dates'
import { todayInSeattle } from '@/features/ski/lib/pass'
import { COURSES } from '@/public/golf/courses.mjs'
import { CLUBS } from '@/features/workout/lib/constants'

export const dynamic = 'force-dynamic'
export async function GET(req: Request) {
  const user = await identity(req)
  if (!user) return reply({ error: '请登录' }, 401)
  const today = todayInSeattle()
  const [settings, lines, routines, sports, entries, want, rounds] = await Promise.all([
    getSettings(user), getLines(user), library(user, 'routines'), getData(user),
    listEntries(user, addDays(today, -60), today), getWant(user), getRounds(user),
  ])
  const recent = entries.reverse().flatMap(e => {
    if (e.sport !== 'gym' || e.gym.session) return []
    const last = e.gym.sets.at(-1)
    return last?.reps ? [{ id: e.id, time: Date.parse(e.createdAt)/1000, exercise: e.gym.exercise, unit: e.gym.weightUnit, weight: last.weight, reps: last.reps, rest: 90 }] : []
  }).slice(0,30)
  const preferred = new Set([...want, ...rounds.slice(0,5).map(r => r.course)])
  const courses = COURSES.map(c => ({ id:c.id, name:c.name, lat:c.lat, lon:c.lon, pars:c.pars ?? null,
    tees:(c.tees ?? []).map(t => String(t[0])) })).sort((a,b) => Number(preferred.has(b.id))-Number(preferred.has(a.id)))
  return reply({ owner:ownerKey(user), plans:sports.plans.filter(p => p.date === today && ['planned','in_progress'].includes(p.status)).map(p => p.title),
    gyms:settings.gyms.map(g => g.name), projects:lines.filter(l => !l.gone).slice(0,40).map(l => ({
      id:l.id,name:l.name,gym:l.gym,grade:l.grade,color:l.color,holds:l.holds.map(h => h.id),
    })), courses, exercises:settings.exercises.map(e => e.name), routines:routines.slice(0,20), recent, clubs:CLUBS, unit:settings.weightUnit })
}
