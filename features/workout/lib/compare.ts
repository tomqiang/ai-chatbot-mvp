import type { Entry, DistanceUnit } from './schema'
import { convertDistance, round, smallToDistance } from './units'
import { groupSessions } from './sessions'

export function golfVisits(all: Entry[], club: string, unit: DistanceUnit) {
  const days = new Map<string, Entry[]>()
  for (const e of all) {
    if (e.sport !== 'golf') continue
    const group = days.get(e.date) ?? []
    group.push(e)
    days.set(e.date, group)
  }
  return [...days.values()]
    .flatMap((day) => groupSessions(day))
    .flatMap((session) => {
      const shots = session.entries.flatMap((e) => {
        if (e.sport !== 'golf' || e.golf.mode !== 'range' || e.golf.club !== club) return []
        const from = e.golf.distanceUnit
        return e.golf.shots.flatMap((x) =>
          x.carry == null
            ? []
            : [
                {
                  carry: convertDistance(x.carry, from, unit),
                  side:
                    x.offline != null
                      ? convertDistance(x.offline, from, unit)
                      : x.curve != null
                        ? smallToDistance(x.curve, from, unit)
                        : null,
                  estimated: x.offline == null && x.curve != null,
                },
              ]
        )
      })
      if (!shots.length) return []
      const sorted = shots.map((x) => x.carry).sort((a, b) => a - b)
      const n = sorted.length
      const median = round((sorted[Math.floor((n - 1) / 2)] + sorted[Math.floor(n / 2)]) / 2)
      const avg = sorted.reduce((sum, x) => sum + x, 0) / n
      const spread = n < 2 ? null : round(Math.sqrt(sorted.reduce((sum, x) => sum + (x - avg) ** 2, 0) / n))
      const first = session.entries[0]
      return [{ key: first.id, date: first.date, time: first.createdAt, shots, median, spread }]
    })
    .sort((a, b) => b.date.localeCompare(a.date) || b.time.localeCompare(a.time))
}
