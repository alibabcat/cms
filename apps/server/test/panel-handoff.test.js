/**
 * GET /api/auth/panel: the site's "my panel" link. An OTP-signed-in user is signed
 * into the panel in one step through an SSO sign-in ticket (services/sso.js
 * createSignInTicket); everyone else is sent to the panel or its login.
 *
 * The SSO is a fake fetch; User is an in-memory fake of prisma. The route runs on a
 * real express app on a free port.
 *
 * Run: pnpm test (apps/server)
 */
process.env.JWT_SECRET ||= 'test'
process.env.SSO_BASE_URL = 'http://sso.test'
process.env.SSO_PROVISIONING_API_KEY = 'prov-key'
delete process.env.NEXT_PUBLIC_USER_PANEL_URL

const { test, beforeEach } = await import('node:test')
const assert = (await import('node:assert/strict')).default
const express = (await import('express')).default
const jwt = (await import('jsonwebtoken')).default
const { prisma, JWT_SECRET } = await import('../src/config.js')
const { SESSION_COOKIE, SSO_ID_TOKEN_COOKIE } = await import('../src/lib/session.js')
const authRoutes = (await import('../src/routes/auth.js')).default

const realFetch = globalThis.fetch
const PANEL = 'https://panel.kiawosch.com'

let users, ticketStatus, requests
Object.defineProperty(prisma, 'user', {
  configurable: true,
  value: { findUnique: async ({ where }) => users.find((u) => u.id === where.id) || null },
})
Object.defineProperty(prisma, 'setting', { configurable: true, value: { findUnique: async () => null } })

function fakeFetch(url, init = {}) {
  url = String(url)
  requests.push({ method: init.method || 'GET', url, body: init.body ? JSON.parse(init.body) : null })
  const reply = (status, data) => ({ ok: status < 400, status, json: async () => data })
  if (url.endsWith('/api/provisioning/sign-in-tickets')) {
    return ticketStatus === 200 ? reply(200, { success: true, ticket: 'tick-1', expiresAt: 'x' }) : reply(ticketStatus, { success: false })
  }
  return reply(404, {})
}

beforeEach(() => {
  users = [
    { id: 1, role: 'USER', ssoId: 'sub-1' },
    { id: 2, role: 'USER', ssoId: null },
    { id: 3, role: 'ADMIN', ssoId: null },
  ]
  ticketStatus = 200
  requests = []
  globalThis.fetch = fakeFetch
})

const sign = (id, role, via) => jwt.sign({ id, role, ...(via ? { via } : {}) }, JWT_SECRET, { expiresIn: '1h' })
// An SSO session also carries the id_token, whose `sub` must be the user's.
const idToken = (sub) => `h.${Buffer.from(JSON.stringify({ sub })).toString('base64url')}.s`

async function hit(cookies) {
  const app = express()
  app.use('/api/auth', authRoutes)
  const server = app.listen(0)
  try {
    const cookie = Object.entries(cookies || {}).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('; ')
    const res = await realFetch(`http://127.0.0.1:${server.address().port}/api/auth/panel`, { redirect: 'manual', headers: cookie ? { cookie } : {} })
    return { status: res.status, location: res.headers.get('location') }
  } finally {
    server.close()
  }
}

test('no session redirects to the panel', async () => {
  const r = await hit()
  assert.equal(r.status, 302)
  assert.equal(r.location, PANEL)
})

test('sso session goes straight to panel login', async () => {
  const r = await hit({ [SESSION_COOKIE]: sign(1, 'USER'), [SSO_ID_TOKEN_COOKIE]: idToken('sub-1') })
  assert.equal(r.status, 302)
  assert.equal(r.location, `${PANEL}/login?sso=1`)
  assert.equal(requests.some((q) => q.url.includes('sign-in-tickets')), false)
})

test('otp session redirects through a sign-in ticket', async () => {
  const r = await hit({ [SESSION_COOKIE]: sign(1, 'USER', 'otp') })
  assert.equal(r.status, 302)
  const loc = new URL(r.location)
  assert.equal(loc.host, 'sso.test')
  assert.equal(loc.pathname, '/api/sign-in/ticket')
  assert.equal(loc.searchParams.get('t'), 'tick-1')
  // The panel's address registered in the SSO, whatever NEXT_PUBLIC_USER_PANEL_URL says.
  assert.equal(loc.searchParams.get('to'), 'https://panel.kiawosch.com/login?sso=1')
  const asked = requests.find((q) => q.url.endsWith('/api/provisioning/sign-in-tickets'))
  assert.deepEqual(asked.body, { userId: 'sub-1' })
})

test('otp session without an sso account goes to panel login', async () => {
  const r = await hit({ [SESSION_COOKIE]: sign(2, 'USER', 'otp') })
  assert.equal(r.location, `${PANEL}/login`)
})

test('ticket failure falls back to panel login', async () => {
  ticketStatus = 500
  const r = await hit({ [SESSION_COOKIE]: sign(1, 'USER', 'otp') })
  assert.equal(r.status, 302)
  assert.equal(r.location, `${PANEL}/login`)
})

test('admin otp session is not possible but an admin sso session works', async () => {
  const sso = await hit({ [SESSION_COOKIE]: sign(3, 'ADMIN') })
  assert.equal(sso.location, `${PANEL}/login?sso=1`)
})
