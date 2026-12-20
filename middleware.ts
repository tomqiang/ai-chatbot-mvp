import { NextResponse, type NextRequest } from 'next/server'
import { getToken } from 'next-auth/jwt'
import { isAllowedToken, storyLoginRequired } from '@/features/website-lab/auth/access'

// The story app, the workout tracker, 动漫日语, the 烬灯 game, 连连看, 双人审讯室, 暗网潜行 (pages, their APIs, the game's static files,
// and the LLM logs) need the same Google sign-in and invitation list as Website Lab. Signing in once
// covers all of them.
export async function middleware(request: NextRequest) {
  if (!storyLoginRequired()) return NextResponse.next()
  const token = await getToken({ req: request, secret: process.env.NEXTAUTH_SECRET })
  if (isAllowedToken(token)) return NextResponse.next()

  const { pathname, search } = request.nextUrl
  if (pathname.startsWith('/api/')) {
    return NextResponse.json({ error: '请先登录。' }, { status: 401 })
  }
  const login = new URL('/login', request.url)
  login.searchParams.set('callbackUrl', pathname + search)
  return NextResponse.redirect(login)
}

export const config = {
  matcher: [
    '/apps/cottage/:path*',
    '/api/cottage/:path*',
    '/apps/story/:path*',
    '/story/:path*',
    '/api/story/:path*',
    '/api/stories',
    '/api/logs/:path*',
    '/api/debug/:path*',
    '/api/admin/:path*',
    '/apps/workout/:path*',
    '/api/workout/:path*',
    '/api/account/owner',
    '/apps/adventure/:path*',
    '/api/adventure/:path*',
    '/apps/ashlight',
    '/apps/japanese/:path*',
    '/audio/japanese/:path*',
    '/api/japanese/:path*',
    '/games/ashlight/:path*',
    '/apps/interrogation/:path*',
    '/api/interrogation/:path*',
    '/apps/zeroday/:path*',
    '/api/zeroday/:path*',
    '/apps/lianliankan/:path*',
    '/api/lianliankan/:path*',
  ],
}
