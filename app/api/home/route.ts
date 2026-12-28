import { NextResponse } from 'next/server'
import { withUser, badRequest } from '@/features/workout/lib/api'
import { DEFAULT_PREFS, parseChanges, serverTimes } from '@/shared/lib/homePrefs'
import { saveHome } from '@/shared/lib/homeStore'

export const dynamic = 'force-dynamic'

// 首页怎么摆，按登录的账号存。{ prefs: null } 是恢复默认。
export async function PUT(request: Request) {
  return withUser(async (user) => {
    const text = await request.text()
    if (text.length > 4000) return badRequest('内容太长了。')
    let body: { prefs?: unknown; at?: unknown; now?: unknown } | null = null
    try {
      body = JSON.parse(text)
    } catch {
      // 下面一起说
    }
    if (!body || typeof body !== 'object' || (body.prefs !== null && typeof body.prefs !== 'object')) return badRequest('没看懂要存什么。')
    // 更新前就开着的页面，恢复默认送的是 null
    const changes = body.prefs === null ? DEFAULT_PREFS : parseChanges(body.prefs)
    if (!changes) return badRequest('首页设置格式不正确。')
    const prefs = await saveHome(user, changes, serverTimes(changes, body.at, body.now, Date.now()))
    return NextResponse.json({ ok: true, prefs })
  })
}
