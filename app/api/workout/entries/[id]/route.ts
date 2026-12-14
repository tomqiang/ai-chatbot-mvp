import { NextResponse } from 'next/server'
import { withUser } from '@/features/workout/lib/api'
import { UpdateRequest } from '@/features/workout/lib/schema'
import { deleteEntry, updateEntry } from '@/features/workout/lib/storage'

export const dynamic = 'force-dynamic'

export async function PUT(request: Request, { params }: { params: { id: string } }) {
  return withUser(async (user) => {
    const body = UpdateRequest.parse(await request.json().catch(() => null))
    const entry = await updateEntry(user, params.id, body.date, body.entry)
    if (!entry) return NextResponse.json({ error: '这条记录已经不在了。' }, { status: 404 })
    return NextResponse.json({ entry })
  })
}

export async function DELETE(_request: Request, { params }: { params: { id: string } }) {
  return withUser(async (user) => {
    await deleteEntry(user, params.id)
    return NextResponse.json({ ok: true })
  })
}
