import { NextRequest, NextResponse } from 'next/server'
import { clearAllData } from '@/app/lib/admin/clearAllData'
import { secretsMatch } from '@/shared/lib/secrets'

export async function POST(request: NextRequest) {
  try {
    // Validate admin secret header
    const adminSecret = process.env.ADMIN_CLEAR_SECRET
    const providedSecret = request.headers.get('x-admin-secret')

    if (!adminSecret) {
      return NextResponse.json(
        { error: '清空功能还没配置好。' },
        { status: 500 }
      )
    }

    if (!secretsMatch(providedSecret, adminSecret)) {
      return NextResponse.json(
        { error: '没有权限。' },
        { status: 403 }
      )
    }

    // Parse and validate request body
    let body
    try {
      body = await request.json()
    } catch (error) {
      return NextResponse.json(
        { error: '请求格式不对。' },
        { status: 400 }
      )
    }

    // Validate confirmText
    if (body.confirmText !== 'DELETE') {
      return NextResponse.json(
        { error: '确认文字不对，没有清空。' },
        { status: 400 }
      )
    }

    // Perform clear operation
    const result = await clearAllData()

    if (!result.ok) {
      // Check if it's a lock conflict
      if (result.error?.includes('in progress')) {
        return NextResponse.json(
          { error: result.error },
          { status: 409 }
        )
      }
      return NextResponse.json(
        { error: result.error || 'Failed to clear data' },
        { status: 500 }
      )
    }

    return NextResponse.json({
      ok: true,
      deleted: result.deleted,
      tookMs: result.tookMs,
    })
  } catch (error) {
    console.error('Error in clear-all endpoint:', error)
    return NextResponse.json(
      { error: '服务器暂时出了点问题，请稍后再试。' },
      { status: 500 }
    )
  }
}
