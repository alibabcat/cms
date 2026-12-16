import { NextResponse } from 'next/server'

/**
 * The site is served on kiawosch.com, but checkout and payment run on kiawosch.co
 * (the domain the payment gateway knows). A visit to /checkout or /payment on
 * kiawosch.com is sent on to the same path and query on kiawosch.co.
 *
 * Only the hosts in MAIN_HOSTS are forwarded, so localhost and kiawosch.co itself
 * are served as they are. CHECKOUT_ORIGIN is read at runtime (the proxy runs on the
 * Node.js runtime), so it can be changed without a rebuild.
 */
const MAIN_HOSTS = new Set(['kiawosch.com', 'www.kiawosch.com'])
const CHECKOUT_ORIGIN = (process.env.CHECKOUT_ORIGIN || 'https://kiawosch.co').replace(/\/+$/, '')

export function proxy(request) {
  // Behind Traefik the public host is in X-Forwarded-Host; Host may be the container's.
  const host = (request.headers.get('x-forwarded-host') || request.headers.get('host') || '')
    .split(',')[0]
    .trim()
    .toLowerCase()
    .replace(/:\d+$/, '')
  if (!MAIN_HOSTS.has(host)) return NextResponse.next()

  const { pathname, search } = request.nextUrl
  // Through the API's hand-off (apps/server/src/routes/handoff.js) on this domain, so
  // a visitor signed in here arrives at checkout signed in there; signed out, it
  // sends them straight on. Temporary, so browsers don't cache it if the domains change.
  const handoff = new URL('/api/auth/handoff/go', request.url)
  handoff.searchParams.set('to', CHECKOUT_ORIGIN)
  handoff.searchParams.set('next', `${pathname}${search}`)
  return NextResponse.redirect(handoff, 307)
}

export const config = {
  matcher: ['/checkout', '/checkout/:path*', '/payment', '/payment/:path*'],
}
