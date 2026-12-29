import { NextResponse, type NextRequest } from 'next/server'
import { sportsCookie, sportsHandle, sportsPath } from '@/features/watch/web'
import { getToken } from 'next-auth/jwt'
import { isAllowedToken, needsSiteSession, siteLoginRequired } from '@/features/website-lab/auth/access'

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl
  // Only middleware may mark a request as scoped to the iPhone sports pages.
  if (request.headers.has('x-bubu-sports')) return new NextResponse(null, { status: 403 })

  // 跨站请求不许打 API：挡住诱导点击触发的 GET 副作用和跨站写请求。
  // 同源 fetch 的 sec-fetch-site 是 same-origin；cron 有自己的密钥且不带这个头。
  // 只有 Google 登录完跳回的 callback 除外：它本来就是跨站 GET，挡掉就谁也
  // 登不进来，next-auth 用 state 防伪造。其余 /api/auth/（signout、signin、
  // session 等）照常挡跨站，不给它们开一整片口子。
  const callback = pathname === '/api/auth/callback/google' && (request.method === 'GET' || request.method === 'HEAD')
  const guarded = pathname.startsWith('/api/') && !callback
  if (guarded && request.headers.get('sec-fetch-site') === 'cross-site') {
    return NextResponse.json({ error: '跨站请求已被拒绝。' }, { status: 403 })
  }
  if (guarded && request.method !== 'GET' && request.method !== 'HEAD') {
    const origin = request.headers.get('origin')
    if (origin && origin !== request.nextUrl.origin) {
      return NextResponse.json({ error: '跨站请求已被拒绝。' }, { status: 403 })
    }
  }
  // These exact routes validate short-lived native credentials. Consent still needs a browser session.
  if (['/api/watch/token', '/api/watch/bootstrap', '/api/watch/sessions', '/api/watch/history'].includes(pathname)) return NextResponse.next()
  if (!needsSiteSession(pathname) || !siteLoginRequired()) return NextResponse.next()

  const token = await getToken({ req: request, secret: process.env.NEXTAUTH_SECRET })
  if (isAllowedToken(token)) return NextResponse.next()

  if (!request.headers.has('next-action') && sportsPath(pathname, request.method)
      && await sportsHandle(request.cookies.get(sportsCookie)?.value)) {
    const scoped = new Headers(request.headers)
    scoped.set('x-bubu-sports', '1')
    return NextResponse.next({ request: { headers: scoped } })
  }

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
