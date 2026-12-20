import { NextResponse, type NextRequest } from 'next/server'
import { getToken } from 'next-auth/jwt'
import { isAllowedToken, needsSiteSession, siteLoginRequired } from '@/features/website-lab/auth/access'

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl
  if (!needsSiteSession(pathname) || !siteLoginRequired()) return NextResponse.next()

  const token = await getToken({ req: request, secret: process.env.NEXTAUTH_SECRET })
  if (isAllowedToken(token)) return NextResponse.next()

  const headers = { 'Cache-Control': 'private, no-store' }
  if (pathname.startsWith('/api/')) {
    return NextResponse.json({ error: '请先登录。' }, { status: 401, headers })
  }
  const login = new URL('/login', request.url)
  if (pathname + search !== '/') login.searchParams.set('callbackUrl', pathname + search)
  return NextResponse.redirect(login, { headers })
}

// Cover new pages, apps, games and APIs automatically. Leave framework assets
// available so the login screen can load before the visitor has a session.
export const config = {
  matcher: ['/((?!_next/static/|_next/image$|_next/webpack-hmr$).*)'],
}
