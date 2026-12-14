import { NextResponse, type NextRequest } from 'next/server'
import { getToken } from 'next-auth/jwt'
import { isAllowedToken, storyLoginRequired } from '@/features/website-lab/auth/access'

// The story app and the workout tracker (pages, their APIs, and the LLM logs) need the same Google
// sign-in and invitation list as Website Lab. Signing in once covers both.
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
    '/apps/story/:path*',
    '/story/:path*',
    '/api/story/:path*',
    '/api/stories',
    '/api/logs/:path*',
    '/api/debug/:path*',
    '/api/admin/:path*',
    '/apps/workout/:path*',
    '/api/workout/:path*',
  ],
}
