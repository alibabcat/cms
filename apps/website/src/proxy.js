import { NextResponse } from 'next/server'

/**
 * Two jobs, by path:
 *
 * /checkout and /payment: the site is served on kiawosch.com, but checkout and payment
 * run on kiawosch.co (the domain the payment gateway knows). A visit to either on
 * kiawosch.com is sent on to the same path and query on kiawosch.co. Only the hosts in
 * MAIN_HOSTS are forwarded, so localhost and kiawosch.co itself are served as they are.
 * CHECKOUT_ORIGIN is read at runtime (the proxy runs on the Node.js runtime), so it can
 * be changed without a rebuild.
 *
 * / (the home page): where the SSO returns after a sign-out that ended there. When the
 * API left a page to go back to (kw_after_signout, apps/server/src/lib/session.js),
 * the visitor is sent on to it once and the cookie is dropped.
 *
 * /test and everything under it: a sandbox (app/(site)/test/layout.jsx). Crawlers and
 * other bots that say so in their User-Agent get a bare 404, on every host.
 */
const MAIN_HOSTS = new Set(['kiawosch.com', 'www.kiawosch.com'])
const CHECKOUT_ORIGIN = (process.env.CHECKOUT_ORIGIN || 'https://kiawosch.co').replace(/\/+$/, '')

// Search engines, SEO and ad crawlers, link-preview fetchers, AI crawlers and the usual
// scripted clients.
const BOT_UA =
  /bot|crawl|spider|slurp|scrap|fetch|preview|archiver|facebookexternalhit|embedly|quora link|whatsapp|telegram|discord|skype|mediapartners|adsbot|lighthouse|pagespeed|headlesschrome|phantomjs|python-requests|python-urllib|aiohttp|httpx|curl|wget|go-http-client|okhttp|java\/|libwww|axios|node-fetch|undici|gptbot|chatgpt|claude|anthropic|perplexity|bytespider|ccbot|semrush|ahrefs|mj12|dotbot|yandex|baidu|bingpreview|petalbot|seznam/i

function isSandbox(pathname) {
  return pathname === '/test' || pathname.startsWith('/test/')
}

const AFTER_SIGN_OUT_COOKIE = 'kw_after_signout'
// A path on this site only: never `//host` or `/\host`, which browsers read as another site.
const isSitePath = (v) => typeof v === 'string' && v.startsWith('/') && !v.startsWith('//') && !v.startsWith('/\\') && v !== '/'

export function proxy(request) {
  const { pathname, search } = request.nextUrl

  if (pathname === '/') {
    const back = request.cookies.get(AFTER_SIGN_OUT_COOKIE)?.value
    if (!back) return NextResponse.next()
    let target = null
    try {
      target = isSitePath(decodeURIComponent(back)) ? new URL(decodeURIComponent(back), request.url) : null
    } catch {
      target = null
    }
    const res = target && target.origin === request.nextUrl.origin ? NextResponse.redirect(target, 307) : NextResponse.next()
    res.cookies.delete(AFTER_SIGN_OUT_COOKIE)
    return res
  }

  if (isSandbox(pathname)) {
    const ua = request.headers.get('user-agent') || ''
    if (!ua || BOT_UA.test(ua)) {
      return new NextResponse('Not found', {
        status: 404,
        headers: { 'X-Robots-Tag': 'noindex, nofollow, noarchive', 'Cache-Control': 'no-store' },
      })
    }
    return NextResponse.next()
  }

  // Behind Traefik the public host is in X-Forwarded-Host; Host may be the container's.
  const host = (request.headers.get('x-forwarded-host') || request.headers.get('host') || '')
    .split(',')[0]
    .trim()
    .toLowerCase()
    .replace(/:\d+$/, '')
  if (!MAIN_HOSTS.has(host)) return NextResponse.next()

  // Through the API's hand-off (apps/server/src/routes/handoff.js) on this domain, so
  // a visitor signed in here arrives at checkout signed in there; signed out, it
  // sends them straight on. Temporary, so browsers don't cache it if the domains change.
  const handoff = new URL('/api/auth/handoff/go', request.url)
  handoff.searchParams.set('to', CHECKOUT_ORIGIN)
  handoff.searchParams.set('next', `${pathname}${search}`)
  return NextResponse.redirect(handoff, 307)
}

export const config = {
  matcher: ['/', '/checkout', '/checkout/:path*', '/payment', '/payment/:path*', '/test', '/test/:path*'],
}
