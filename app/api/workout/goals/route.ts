import { randomUUID } from 'crypto'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { badRequest, withUser } from '@/features/workout/lib/api'
import { DateString, GoalInput, type Goal } from '@/features/workout/lib/schema'
import { MAX_GOALS, checkGoals, getGoals, saveGoals } from '@/features/workout/lib/storage'

export const dynamic = 'force-dynamic'

// GET ?today=YYYY-MM-DD -> every goal with where it stands
export async function GET(request: Request) {
  return withUser(async (user) => {
    const today = DateString.safeParse(new URL(request.url).searchParams.get('today'))
    if (!today.success) return badRequest('日期格式不对。')
    const { progress, hits } = await checkGoals(user, today.data)
    return NextResponse.json({ goals: progress, hits: hits.map((h) => h.goal.id) })
  })
}

const AddRequest = z.object({ goal: GoalInput, today: DateString })

// POST {goal, today} -> add a goal
export async function POST(request: Request) {
  return withUser(async (user) => {
    const body = AddRequest.parse(await request.json().catch(() => null))
    const goals = await getGoals(user)
    if (goals.length >= MAX_GOALS) return badRequest(`最多 ${MAX_GOALS} 个目标，先删掉一个。`)
    const goal = { ...body.goal, id: randomUUID(), createdAt: new Date().toISOString(), achievedAt: null } as Goal
    await saveGoals(user, [...goals, goal])
    const { progress } = await checkGoals(user, body.today)
    return NextResponse.json({ goals: progress })
  })
}

// DELETE ?id=...&today=YYYY-MM-DD -> remove a goal
export async function DELETE(request: Request) {
  return withUser(async (user) => {
    const url = new URL(request.url)
    const id = url.searchParams.get('id') ?? ''
    const today = DateString.safeParse(url.searchParams.get('today'))
    if (!id || !today.success) return badRequest('缺少目标或日期。')
    const goals = await getGoals(user)
    await saveGoals(user, goals.filter((g) => g.id !== id))
    const { progress } = await checkGoals(user, today.data)
    return NextResponse.json({ goals: progress })
  })
}
