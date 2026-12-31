import { NextResponse } from 'next/server'
import { editOther, editSki, removeEntry } from '@/features/ski/lib/fromWorkout'
import { SkiError } from '@/features/ski/lib/storage'
import { withUser } from '@/features/workout/lib/api'
import { deletePhoto } from '@/features/workout/lib/photos'
import { findRecords } from '@/features/workout/lib/records'
import { UpdateRequest, type StoredBody } from '@/features/workout/lib/schema'
import { skiOf } from '@/features/workout/lib/ski'
import { deleteAnalysis, getEntry, getSettings, listUpTo } from '@/features/workout/lib/storage'

export const dynamic = 'force-dynamic'

export async function PUT(request: Request, { params }: { params: { id: string } }) {
  return withUser(async (user) => {
    const body = UpdateRequest.parse(await request.json().catch(() => null))
    const ski = skiOf(body.entry)
    let entry
    try {
      entry = ski ? await editSki(user, params.id, body.date, ski) : await editOther(user, params.id, body.date, body.entry as StoredBody)
    } catch (error) {
      if (error instanceof SkiError) return NextResponse.json({ error: error.message }, { status: 422 })
      throw error
    }
    if (!entry) return NextResponse.json({ error: '这条记录已经不在了。' }, { status: 404 })
    const [all, settings] = await Promise.all([listUpTo(user, entry.date), getSettings(user)])
    return NextResponse.json({ entry, records: findRecords(all, settings)[entry.id] ?? [] })
  })
}

export async function DELETE(_request: Request, { params }: { params: { id: string } }) {
  return withUser(async (user) => {
    const entry = await getEntry(user, params.id)
    await removeEntry(user, params.id)
    await deleteAnalysis(user, params.id)
    if (entry?.photo) await deletePhoto(entry.photo)
    return NextResponse.json({ ok: true })
  })
}
