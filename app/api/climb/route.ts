import { NextResponse } from 'next/server'
import { withUser } from '@/features/workout/lib/api'
import { ownerKey } from '@/features/workout/lib/auth'
import { localDay, addDays } from '@/features/workout/lib/dates'
import { getSettings, listUpTo } from '@/features/workout/lib/storage'
import { projects } from '@/features/workout/lib/training'
import { Change } from '@/features/climb/lib/schema'
import { BusyError, changeLine, getLines, LineError, view } from '@/features/climb/lib/storage'

export const dynamic = 'force-dynamic'

// 所有的线，攀岩馆的颜色表，和健身记录里起过名、还没完成、这里还没有的路线。
export async function GET() {
  return withUser(async (user) => {
    const [lines, settings, entries] = await Promise.all([getLines(user), getSettings(user), listUpTo(user, addDays(localDay(), 1))])
    const home = settings.gyms[0]?.name ?? ''
    const key = (gym: string | null, name: string) => `${gym || home}\n${name}`.toLowerCase()
    const have = new Set(lines.map((l) => key(l.gym, l.name)))
    const known = projects(entries, settings)
      .filter((p) => !p.first && !have.has(key(p.gym, p.name)))
      .slice(0, 8)
      .map((p) => ({ name: p.name, gym: p.gym === home ? null : p.gym, attempts: p.attempts, photo: [...p.visits].reverse().find((v) => v.photo)?.photo ?? null }))
    return NextResponse.json({ owner: ownerKey(user), lines: lines.map(view), gyms: settings.gyms, known })
  })
}

export async function POST(request: Request) {
  return withUser(async (user) => {
    const change = Change.parse(await request.json().catch(() => null))
    try {
      const { line, warning } = await changeLine(user, change)
      return NextResponse.json({ line: line && view(line), warning })
    } catch (error) {
      // 只是正忙，不是记录有问题：浏览器会留着，过一会儿再存
      if (error instanceof BusyError) return NextResponse.json({ error: error.message }, { status: 503 })
      if (error instanceof LineError) return NextResponse.json({ error: error.message }, { status: 422 })
      throw error
    }
  })
}
