/**
 * Signing in on both of the site's domains (kiawosch.com and kiawosch.co): the
 * hand-off (routes/handoff.js) carries a session from one to the other, single use,
 * and only ever to one of the site's own domains.
 *
 * SessionHandoff is an in-memory fake of prisma. The routes run on a real express
 * app on a free port; the domain asked for is sent as X-Forwarded-Host, as the
 * website's /api rewrite does.
 *
 * Run: pnpm test (apps/server)
 */
process.env.JWT_SECRET ||= 'test'
process.env.CLIENT_URL = 'https://kiawosch.co'
process.env.SITE_ORIGINS = 'https://kiawosch.com,https://kiawosch.co'

const { test, beforeEach, after } = await import('node:test')
const assert = (await import('node:assert/strict')).default
const express = (await import('express')).default
const jwt = (await import('jsonwebtoken')).default
const { prisma, JWT_SECRET } = await import('../src/config.js')
const { SESSION_COOKIE, SSO_ID_TOKEN_COOKIE } = await import('../src/lib/session.js')
const { requestOrigin } = await import('../src/lib/site.js')
const handoffRoutes = (await import('../src/routes/handoff.js')).default

let rows
Object.defineProperty(prisma, 'sessionHandoff', {
  configurable: true,
  value: {
    create: async ({ data }) => (rows.push({ ...data }), data),
    findUnique: async ({ where }) => rows.find((r) => r.code === where.code) || null,
    deleteMany: async ({ where }) => {
      const before = rows.length
      rows = rows.filter((r) => !(where.code ? r.code === where.code : r.expiresAt < where.expiresAt.lt))
      return { count: before - rows.length }
    },
  },
})
beforeEach(() => { rows = [] })

const session = jwt.sign({ id: 7, role: 'USER' }, JWT_SECRET, { expiresIn: '1h' })

const app = express()
app.use('/api/auth/handoff', handoffRoutes)
// fetch refuses some ports ("bad port"); a fixed range clear of them.
const server = await new Promise((resolve) => {
  const tryPort = (port) => {
    const s = app.listen(port, '127.0.0.1', () => resolve(s)).on('error', () => tryPort(port + 1))
  }
  tryPort(47000 + Math.floor(Math.random() * 1000))
})
after(() => server.close())

async function hit(path, { host, cookies } = {}) {
  {
    const headers = {}
    if (host) headers['x-forwarded-host'] = host
    const cookie = Object.entries(cookies || {}).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('; ')
    if (cookie) headers.cookie = cookie
    const res = await fetch(`http://127.0.0.1:${server.address().port}${path}`, { redirect: 'manual', headers })
    return { status: res.status, location: res.headers.get('location'), cookies: res.headers.getSetCookie() }
  }
}

const go = (next) => `/api/auth/handoff/go?to=${encodeURIComponent('https://kiawosch.co')}&next=${encodeURIComponent(next)}`

test('origin: the forwarded host picks one of the site domains, anything else is CLIENT_URL', () => {
  assert.equal(requestOrigin({ headers: { 'x-forwarded-host': 'kiawosch.com' } }), 'https://kiawosch.com')
  assert.equal(requestOrigin({ headers: { host: 'KIAWOSCH.CO' } }), 'https://kiawosch.co')
  assert.equal(requestOrigin({ headers: { 'x-forwarded-host': 'evil.example' } }), 'https://kiawosch.co')
})

test('signed in on .com, checkout on .co arrives signed in, with the same session', async () => {
  const out = await hit(go('/checkout?course=5'), { host: 'kiawosch.com', cookies: { [SESSION_COOKIE]: session, [SSO_ID_TOKEN_COOKIE]: 'idt' } })
  assert.equal(out.status, 302)
  const url = new URL(out.location)
  assert.equal(url.origin, 'https://kiawosch.co')
  assert.equal(url.pathname, '/api/auth/handoff')
  assert.equal(url.searchParams.get('next'), '/checkout?course=5')
  assert.equal(out.location.includes(session), false, 'the session never appears in the URL')

  const back = await hit(`${url.pathname}${url.search}`, { host: 'kiawosch.co' })
  assert.equal(back.location, '/checkout?course=5')
  assert.ok(back.cookies.some((c) => c.startsWith(`${SESSION_COOKIE}=${encodeURIComponent(session)};`) && /HttpOnly/i.test(c)))
  assert.ok(back.cookies.some((c) => c.startsWith(`${SSO_ID_TOKEN_COOKIE}=idt;`)))

  // Single use: the same link again signs no one in.
  const again = await hit(`${url.pathname}${url.search}`, { host: 'kiawosch.co' })
  assert.equal(again.location, '/checkout?course=5')
  assert.equal(again.cookies.length, 0)
})

test('signed out, go sends the browser straight to the other domain', async () => {
  const out = await hit(go('/checkout'), { host: 'kiawosch.com' })
  assert.equal(out.location, 'https://kiawosch.co/checkout')
  assert.equal(rows.length, 0)
})

test('go never leaves the site: an unknown target or a full URL as next stays here', async () => {
  const evil = await hit(`/api/auth/handoff/go?to=${encodeURIComponent('https://evil.example')}&next=/x`, {
    host: 'kiawosch.com',
    cookies: { [SESSION_COOKIE]: session },
  })
  assert.equal(evil.location, '/x')
  const url = await hit(`/api/auth/handoff/go?to=${encodeURIComponent('https://kiawosch.co')}&next=${encodeURIComponent('//evil.example')}`, { host: 'kiawosch.com' })
  assert.equal(url.location, 'https://kiawosch.co/')
})

test('an expired or unknown code opens the page signed out', async () => {
  rows.push({ code: 'old', sessionToken: session, ssoIdToken: null, expiresAt: new Date(Date.now() - 1000) })
  const old = await hit('/api/auth/handoff?code=old&next=/checkout', { host: 'kiawosch.co' })
  assert.equal(old.location, '/checkout')
  assert.equal(old.cookies.length, 0)
  const none = await hit('/api/auth/handoff?code=nope&next=/', { host: 'kiawosch.co' })
  assert.equal(none.cookies.length, 0)
})
