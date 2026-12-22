import { NextResponse, type NextRequest } from 'next/server'
import { getToken } from 'next-auth/jwt'
import { isAllowedToken, needsSiteSession, siteLoginRequired } from '@/features/website-lab/auth/access'

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl

  // 跨站请求不许打 API：挡住诱导点击触发的 GET 副作用和跨站写请求。
  // 同源 fetch 的 sec-fetch-site 是 same-origin；cron 有自己的密钥且不带这个头。
  // /api/auth/ 除外：Google 登录完跳回 /api/auth/callback/google 本来就是跨站请求，
  // 挡掉就谁也登不进来；next-auth 自己用 state 和 CSRF token 防跨站。
  const guarded = pathname.startsWith('/api/') && !pathname.startsWith('/api/auth/')
  if (guarded && request.headers.get('sec-fetch-site') === 'cross-site') {
    return NextResponse.json({ error: '跨站请求已被拒绝。' }, { status: 403 })
  }
  if (guarded && request.method !== 'GET' && request.method !== 'HEAD') {
    const origin = request.headers.get('origin')
    if (origin && origin !== request.nextUrl.origin) {
      return NextResponse.json({ error: '跨站请求已被拒绝。' }, { status: 403 })
    }
  }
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

// Cover new pages, apps, games and APIs automatically. _next/image is covered
// too: otherwise the image optimizer would serve public/ pictures without a
// session. Only static chunks stay open so the login screen can load.
export const config = {
  matcher: ['/((?!_next/static/|_next/webpack-hmr$).*)'],
}
