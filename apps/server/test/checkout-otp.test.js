/**
 * Checkout's sign-in by SMS code (services/otp.js, routes/otp.js) and the session
 * it makes (lib/session.js setOtpSession / ssoSignInAlive).
 *
 * The SSO and IPPanel are a fake fetch; OtpCode, User and Setting are in-memory
 * fakes of prisma. The routes run on a real express app on a free port.
 *
 * Run: pnpm test (apps/server)
 */
process.env.JWT_SECRET ||= 'test'
process.env.SSO_BASE_URL = 'http://sso.test'
process.env.SSO_PROVISIONING_API_KEY = 'prov-key'
process.env.SSO_PROVISIONING_PASSWORDLESS_API_KEY = 'pwless-key'
process.env.IPPANEL_API_KEY = 'ipp'
process.env.IPPANEL_SENDER = '3000'
process.env.IPPANEL_PATTERN_CODE = 'pat'

const { test, beforeEach } = await import('node:test')
const assert = (await import('node:assert/strict')).default
const express = (await import('express')).default
const jwt = (await import('jsonwebtoken')).default
const { prisma, JWT_SECRET } = await import('../src/config.js')
const { issueOtp, checkOtp, consumeOtp, resetOtpLimits } = await import('../src/services/otp.js')
const { ssoSignInAlive, SESSION_COOKIE } = await import('../src/lib/session.js')
const otpRoutes = (await import('../src/routes/otp.js')).default

const realFetch = globalThis.fetch

// ---------- in-memory prisma ----------
let codes, users, nextId
const match = (row, where) => Object.entries(where).every(([k, v]) => {
  if (v && typeof v === 'object' && 'gte' in v) return new Date(row[k]) >= v.gte
  return row[k] === v
})
const latest = (rows) => rows.sort((a, b) => b.createdAt - a.createdAt || b.id - a.id)[0] || null
Object.defineProperty(prisma, 'otpCode', {
  configurable: true,
  value: {
    findFirst: async ({ where }) => latest(codes.filter((r) => match(r, where))),
    count: async ({ where }) => codes.filter((r) => match(r, where)).length,
    updateMany: async ({ where, data }) => {
      const hit = codes.filter((r) => match(r, where))
      hit.forEach((r) => Object.assign(r, data))
      return { count: hit.length }
    },
    update: async ({ where, data }) => Object.assign(codes.find((r) => r.id === where.id), data),
    create: async ({ data }) => {
      const row = { id: nextId++, used: false, attempts: 0, createdAt: new Date(now), ...data }
      codes.push(row)
      return row
    },
  },
})
Object.defineProperty(prisma, 'user', {
  configurable: true,
  value: {
    findUnique: async ({ where }) => users.find((u) => (where.ssoId ? u.ssoId === where.ssoId : u.id === where.id)) || null,
    findFirst: async ({ where }) => users.find((u) => match(u, where)) || null,
    update: async ({ where, data }) => Object.assign(users.find((u) => u.id === where.id), data),
    create: async ({ data }) => {
      const row = { id: nextId++, phone: null, ...data }
      users.push(row)
      return row
    },
  },
})
Object.defineProperty(prisma, 'setting', { configurable: true, value: { findUnique: async () => null } })

// ---------- fake SSO + IPPanel ----------
let now, sms, requests, ssoAccounts, ssoDown
function fakeFetch(url, init = {}) {
  url = String(url)
  const method = init.method || 'GET'
  const body = init.body ? JSON.parse(init.body) : null
  requests.push({ method, url, body })
  const reply = (status, data) => ({ ok: status < 400, status, json: async () => data })
  if (url.includes('ippanel')) {
    sms.push({ to: body.recipients[0], code: body.params.code })
    return reply(200, { meta: { status: true }, data: { message_id: 1 } })
  }
  if (ssoDown) throw new Error('ECONNREFUSED')
  if (url.includes('/api/provisioning/lookup')) {
    const phone = new URL(url).searchParams.get('phoneNumber')
    const account = ssoAccounts.find((a) => a.phone === phone)
    return account ? reply(200, { found: true, user: { id: account.id } }) : reply(404, { found: false })
  }
  if (method === 'POST' && url.endsWith('/api/provisioning/users')) {
    ssoAccounts.push({ id: `sub-new-${ssoAccounts.length}`, phone: body.phoneNumber })
    return reply(201, { created: true })
  }
  const verified = url.match(/\/api\/provisioning\/users\/([^/]+)\/phone-verified$/)
  if (verified) {
    const account = ssoAccounts.find((a) => a.id === decodeURIComponent(verified[1]))
    return account?.phone === body.phoneNumber ? reply(200, { success: true }) : reply(409, { success: false })
  }
  throw new Error(`unexpected ${method} ${url}`)
}

beforeEach(() => {
  codes = []; users = []; nextId = 1; sms = []; requests = []; ssoDown = false
  ssoAccounts = [{ id: 'sub-old', phone: '09121112233' }]
  now = Date.parse('2026-12-07T10:00:00Z')
  resetOtpLimits()
  globalThis.fetch = fakeFetch
})

const PHONE = '09121112233'
const lastCode = () => sms.at(-1).code
const wrong = (code) => String((Number(code) + 1) % 1_000_000).padStart(6, '0')

// ---------- request ----------
test('request: an invalid number is refused and nothing is sent', async () => {
  const r = await issueOtp('12345', '1.1.1.1', now)
  assert.equal(r.status, 400)
  assert.equal(sms.length, 0)
})

test('request: texts a 6-digit code, stores only its hash, accepts Persian digits', async () => {
  const r = await issueOtp('۰۹۱۲۱۱۱۲۲۳۳', '1.1.1.1', now)
  assert.equal(r.ok, true)
  assert.equal(r.resendIn, 60)
  assert.match(lastCode(), /^\d{6}$/)
  assert.equal(sms[0].to, PHONE)
  assert.notEqual(codes[0].code, lastCode())
})

test('request: a second code within 60 s is refused; after it, the older code stops working', async () => {
  await issueOtp(PHONE, '1.1.1.1', now)
  const first = lastCode()
  const again = await issueOtp(PHONE, '1.1.1.1', now + 30_000)
  assert.equal(again.status, 429)
  assert.equal(again.resendIn, 30)
  await issueOtp(PHONE, '1.1.1.1', now + 61_000)
  if (first !== lastCode()) assert.equal((await checkOtp(PHONE, first, now + 62_000)).ok, false)
  assert.equal((await checkOtp(PHONE, lastCode(), now + 62_000)).ok, true)
})

test('request: at most 5 codes per number per hour, and 20 per IP', async () => {
  for (let i = 0; i < 5; i++) assert.equal((await issueOtp(PHONE, '1.1.1.1', now + i * 61_000)).ok, true)
  assert.equal((await issueOtp(PHONE, '1.1.1.1', now + 5 * 61_000)).status, 429)

  resetOtpLimits()
  for (let i = 0; i < 20; i++) assert.equal((await issueOtp(`0912000${String(i).padStart(4, '0')}`, '2.2.2.2', now)).ok, true)
  assert.equal((await issueOtp('09129999999', '2.2.2.2', now)).status, 429)
  assert.equal((await issueOtp('09129999999', '3.3.3.3', now)).ok, true)
})

// ---------- check ----------
test('check: the fifth wrong code burns it, so even the right one then fails', async () => {
  await issueOtp(PHONE, '1.1.1.1', now)
  const code = lastCode()
  for (let i = 0; i < 4; i++) assert.equal((await checkOtp(PHONE, wrong(code), now)).message, 'کد اشتباه است')
  assert.match((await checkOtp(PHONE, wrong(code), now)).message, /تعداد تلاش/)
  assert.equal((await checkOtp(PHONE, code, now)).ok, false)
})

test('check: a code older than 5 minutes is refused', async () => {
  await issueOtp(PHONE, '1.1.1.1', now)
  assert.equal((await checkOtp(PHONE, lastCode(), now + 5 * 60_000 + 1)).ok, false)
})

test('check: a code is single-use; of two quick verifies only one consumes it', async () => {
  await issueOtp(PHONE, '1.1.1.1', now)
  const a = await checkOtp(PHONE, lastCode(), now)
  const b = await checkOtp(PHONE, lastCode(), now)
  const wins = await Promise.all([consumeOtp(a.rowId), consumeOtp(b.rowId)])
  assert.deepEqual(wins.sort(), [false, true])
  assert.equal((await checkOtp(PHONE, lastCode(), now)).ok, false)
})

// ---------- verify route ----------
async function withServer(fn) {
  const app = express()
  app.use(express.json())
  app.use('/api/auth/otp', otpRoutes)
  const server = app.listen(0)
  const base = `http://127.0.0.1:${server.address().port}/api/auth/otp`
  try {
    return await fn((path, body) => realFetch(`${base}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }))
  } finally {
    server.close()
  }
}
const sessionOf = (res) => {
  const cookie = res.headers.getSetCookie().find((c) => c.startsWith(`${SESSION_COOKIE}=`))
  return cookie ? { cookie, payload: jwt.verify(decodeURIComponent(cookie.split(';')[0].split('=')[1]), JWT_SECRET) } : null
}

test('verify: an existing SSO account signs into its linked local row, creates no account, marks the phone verified', async () => {
  users.push({ id: 50, ssoId: 'sub-old', role: 'USER', phone: null })
  now = Date.now()
  await issueOtp(PHONE, '1.1.1.1')
  await withServer(async (post) => {
    const res = await post('/verify', { phone: PHONE, code: lastCode() })
    assert.equal(res.status, 200)
    const session = sessionOf(res)
    assert.equal(session.payload.id, 50)
    assert.equal(session.payload.via, 'otp')
    assert.match(session.cookie, /Max-Age=43200/)
    assert.match(session.cookie, /HttpOnly/)
  })
  assert.equal(users.length, 1)
  assert.equal(requests.some((r) => r.method === 'POST' && r.url.endsWith('/api/provisioning/users')), false)
  assert.ok(requests.some((r) => r.url.endsWith('/users/sub-old/phone-verified') && r.body.phoneNumber === PHONE))
})

test('verify: a new number gets an SSO account and a new local row', async () => {
  now = Date.now()
  await issueOtp('09350001122', '1.1.1.1')
  await withServer(async (post) => {
    const res = await post('/verify', { phone: '09350001122', code: lastCode() })
    assert.equal(res.status, 200)
    assert.equal(sessionOf(res).payload.id, users[0].id)
  })
  const create = requests.find((r) => r.method === 'POST' && r.url.endsWith('/api/provisioning/users'))
  assert.equal(create.body.phoneNumber, '09350001122')
  assert.equal(users[0].ssoId, 'sub-new-1')
})

test('verify: an SSO outage gives 502 and no session, and the same code works once the SSO is back', async () => {
  now = Date.now()
  await issueOtp(PHONE, '1.1.1.1')
  await withServer(async (post) => {
    ssoDown = true
    const down = await post('/verify', { phone: PHONE, code: lastCode() })
    assert.equal(down.status, 502)
    assert.equal(sessionOf(down), null)
    ssoDown = false
    const up = await post('/verify', { phone: PHONE, code: lastCode() })
    assert.equal(up.status, 200)
    const replay = await post('/verify', { phone: PHONE, code: lastCode() })
    assert.equal(replay.status, 400)
  })
})

test('verify: a wrong code gives 400 and no session', async () => {
  now = Date.now()
  await issueOtp(PHONE, '1.1.1.1')
  await withServer(async (post) => {
    const res = await post('/verify', { phone: PHONE, code: wrong(lastCode()) })
    assert.equal(res.status, 400)
    assert.equal(sessionOf(res), null)
  })
})

test('verify: the admin account never signs in by SMS code', async () => {
  users.push({ id: 7, ssoId: 'sub-old', role: 'ADMIN' })
  now = Date.now()
  await issueOtp(PHONE, '1.1.1.1')
  await withServer(async (post) => {
    const res = await post('/verify', { phone: PHONE, code: lastCode() })
    assert.equal(res.status, 403)
    assert.equal(sessionOf(res), null)
  })
})

// ---------- session ----------
test('session: with no SSO id_token, only an OTP session (or the admin) counts', async () => {
  const req = { headers: { cookie: '' } }
  const student = { id: 1, role: 'USER', ssoId: 'sub-1' }
  assert.equal(await ssoSignInAlive(req, student, { id: 1, via: 'otp' }), true)
  assert.equal(await ssoSignInAlive(req, student, { id: 1 }), false)
  assert.equal(await ssoSignInAlive(req, student), false)
  assert.equal(await ssoSignInAlive(req, { id: 2, role: 'ADMIN' }), true)
})
