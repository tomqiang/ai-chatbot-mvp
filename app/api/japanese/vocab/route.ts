import { NextResponse } from 'next/server'
import { withUser } from '@/features/workout/lib/api'
import { getVocab, saveVocabCard, VocabUpdate } from '@/features/japanese/lib/storage'

export const dynamic = 'force-dynamic'

// 听词每个词的记忆状态，按登录的 Google 账号分开存。打分时只发这一个词。
export async function GET() {
  return withUser(async (user) => NextResponse.json({ cards: await getVocab(user) }))
}

export async function POST(request: Request) {
  return withUser(async (user) => {
    const body = VocabUpdate.parse(await request.json().catch(() => null))
    return NextResponse.json({ card: await saveVocabCard(user, body) })
  })
}
