import { NextResponse } from 'next/server'
import { withUser } from '@/features/workout/lib/api'
import { deletePhoto } from '@/features/workout/lib/photos'
import { findRecords } from '@/features/workout/lib/records'
import { UpdateRequest } from '@/features/workout/lib/schema'
import { deleteAnalysis, deleteEntry, getEntry, getSettings, listUpTo, updateEntry } from '@/features/workout/lib/storage'

export const dynamic = 'force-dynamic'

export async function PUT(request: Request, { params }: { params: { id: string } }) {
  return withUser(async (user) => {
    const body = UpdateRequest.parse(await request.json().catch(() => null))
    const entry = await updateEntry(user, params.id, body.date, body.entry)
    if (!entry) return NextResponse.json({ error: '这条记录已经不在了。' }, { status: 404 })
    const [all, settings] = await Promise.all([listUpTo(user, entry.date), getSettings(user)])
    return NextResponse.json({ entry, records: findRecords(all, settings)[entry.id] ?? [] })
  })
}

export async function DELETE(_request: Request, { params }: { params: { id: string } }) {
  return withUser(async (user) => {
    const entry = await getEntry(user, params.id)
    await deleteEntry(user, params.id)
    await deleteAnalysis(user, params.id)
    if (entry?.photo) await deletePhoto(entry.photo)
    return NextResponse.json({ ok: true })
  })
}
