import { NextResponse } from 'next/server'
import { z } from 'zod'
import { withUser } from '@/features/workout/lib/api'
import { getVocab, removeVocabCard, saveVocabCard, VocabUpdate, WordId } from '@/features/japanese/lib/storage'

export const dynamic = 'force-dynamic'

const VocabRemove = z.object({ id: WordId, remove: z.literal(true), at: z.number().int().nonnegative() })

// 听词每个词的记忆状态，按登录的 Google 账号分开存。打分时只发这一个词。
export async function GET() {
  return withUser(async (user) => NextResponse.json({ cards: await getVocab(user) }))
}

export async function POST(request: Request) {
  return withUser(async (user) => {
    const json = await request.json().catch(() => null)
    const remove = VocabRemove.safeParse(json)
    if (remove.success) {
      await removeVocabCard(user, remove.data.id, remove.data.at)
      return NextResponse.json({ removed: remove.data.id })
    }
    const body = VocabUpdate.parse(json)
    return NextResponse.json({ card: await saveVocabCard(user, body) })
  })
}
