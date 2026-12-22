import { NextRequest, NextResponse } from 'next/server'
import { secretsMatch } from '@/shared/lib/secrets'
import { getLogById } from '@/app/lib/logging/llmLogger'

// Check if admin key is required and valid
function checkAdminAccess(request: NextRequest): boolean {
  // In development, allow access without admin key
  if (process.env.NODE_ENV === 'development') {
    return true
  }

  // If ADMIN_KEY is set, require it
  const adminKey = process.env.ADMIN_KEY
  if (adminKey) {
    const providedKey = request.headers.get('x-admin-key')
    return secretsMatch(providedKey, adminKey)
  }

  // In production without ADMIN_KEY, deny access
  return false
}

export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    // Check access
    if (!checkAdminAccess(request)) {
      return NextResponse.json(
        // Not 401: the visitor is signed in, and 401 sends the page to the login screen.
        { error: process.env.ADMIN_KEY ? '管理员密钥不对。先在设置里填上再看日志。' : '看日志需要管理员密钥，网站还没有设置（环境变量 ADMIN_KEY）。' },
        { status: 403 }
      )
    }

    // Check if logging is enabled
    if (process.env.LOG_LLM !== 'true') {
      return NextResponse.json(
        { error: '日志没有打开（环境变量 LOG_LLM=true 才会记录）。' },
        { status: 403 }
      )
    }

    const { id } = params

    if (!id) {
      return NextResponse.json(
        { error: 'Log ID is required' },
        { status: 400 }
      )
    }

    // Get log
    const log = await getLogById(id)

    if (!log) {
      return NextResponse.json(
        { error: 'Log not found' },
        { status: 404 }
      )
    }

    return NextResponse.json(log)
  } catch (error) {
    console.error('Error fetching log:', error)
    return NextResponse.json(
      { error: 'Failed to fetch log' },
      { status: 500 }
    )
  }
}
