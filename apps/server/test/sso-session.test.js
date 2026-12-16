/**
 * Which browser sessions still count (lib/session.js ssoSignInAlive), and who a
 * signed-in user is (lib/sso-account.js withIdentity).
 *
 * The SSO is a fake fetch, the user table a fake prisma.user. What matters: an
 * SSO sign-in lasts only while the SSO session does, an outage does not sign
 * everyone out, and name and phone always come live from the SSO, never from
 * the local row, which is never written.
 *
 * Run: npm test (apps/server)
 */
process.env.JWT_SECRET ||= 'test'
process.env.SSO_BASE_URL = 'http://sso.test'
process.env.SSO_PROVISIONING_API_KEY = 'prov-key'
process.env.SSO_PROVISIONING_PASSWORDLESS_API_KEY = 'pwless-key'
// The phone rules below are production's; outside it any number counts (last test).
process.env.NODE_ENV = 'production'

const { test, beforeEach } = await import('node:test')
const assert = (await import('node:assert/strict')).default
const { prisma } = await import('../src/config.js')
const { ssoSignInAlive, SSO_ID_TOKEN_COOKIE } = await import('../src/lib/session.js')
const { withIdentity } = await import('../src/lib/sso-account.js')

let rows
Object.defineProperty(prisma, 'user', {
  configurable: true,
  value: {
    findUnique: async ({ where }) => rows.find((r) => (where.ssoId ? r.ssoId === where.ssoId : r.id === where.id)) || null,
    update: async ({ where, data }) => {
      const row = rows.find((r) => r.id === where.id)
      Object.assign(row, data)
      return { ...row }
    },
  },
})

let requests
/** routes: [[method, url-suffix or RegExp, status, body], ...]; first match wins. */
function sso(routes) {
  requests = []
  globalThis.fetch = async (url, init = {}) => {
    const method = init.method || 'GET'
    requests.push({ method, url: String(url), body: init.body ? JSON.parse(init.body) : null, key: init.headers?.['x-api-key'] })
    const hit = routes.find(([m, path]) => m === method && (path instanceof RegExp ? path.test(url) : String(url).includes(path)))
    if (!hit) throw new Error(`unexpected ${method} ${url}`)
    return { ok: hit[2] < 400, status: hit[2], json: async () => hit[3] }
  }
}
beforeEach(() => { rows = [] })

const idToken = (claims) => `h.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.s`
const withCookie = (token) => ({ headers: { cookie: token ? `${SSO_ID_TOKEN_COOKIE}=${encodeURIComponent(token)}` : '' } })
const student = { id: 1, role: 'USER', ssoId: 'sub-1' }

test('session: an SSO sign-in counts while the SSO session is active', async () => {
  sso([['GET', '/api/provisioning/sessions/sid-live?sub=sub-1', 200, { active: true }]])
  assert.equal(await ssoSignInAlive(withCookie(idToken({ sub: 'sub-1', sid: 'sid-live' })), student), true)
  assert.equal(requests[0].key, 'prov-key')
})

test('session: an ended SSO session signs the student out here', async () => {
  sso([['GET', '/sessions/sid-ended', 200, { active: false }]])
  assert.equal(await ssoSignInAlive(withCookie(idToken({ sub: 'sub-1', sid: 'sid-ended' })), student), false)
})

test('session: the SSO is asked once a minute per session, not per request', async () => {
  sso([['GET', '/sessions/sid-cached', 200, { active: true }]])
  const req = withCookie(idToken({ sub: 'sub-1', sid: 'sid-cached' }))
  await ssoSignInAlive(req, student)
  await ssoSignInAlive(req, student)
  assert.equal(requests.length, 1)
})

test('session: an SSO outage does not sign anyone out', async () => {
  globalThis.fetch = async () => { throw new Error('ECONNREFUSED') }
  assert.equal(await ssoSignInAlive(withCookie(idToken({ sub: 'sub-1', sid: 'sid-outage' })), student), true)
  sso([['GET', '/sessions/sid-500', 500, {}]])
  assert.equal(await ssoSignInAlive(withCookie(idToken({ sub: 'sub-1', sid: 'sid-500' })), student), true)
})

test('session: an id_token of another account does not count', async () => {
  sso([])
  assert.equal(await ssoSignInAlive(withCookie(idToken({ sub: 'someone-else', sid: 'x' })), student), false)
  assert.equal(requests.length, 0)
})

test('session: a password admin keeps its session beside a stale SSO id_token from this browser', async () => {
  sso([])
  const admin = { id: 9, role: 'ADMIN', ssoId: null }
  assert.equal(await ssoSignInAlive(withCookie(idToken({ sub: 'student-sub', sid: 'sid-ended' })), admin), true)
  assert.equal(await ssoSignInAlive(withCookie(idToken({ sub: 'student-sub', sid: 'sid-ended' })), { id: 3, role: 'EDITOR', ssoId: null }), true)
  assert.equal(requests.length, 0)
})

test('session: a sign-in without the SSO clears an earlier SSO id_token cookie', async () => {
  const { setSessionCookies } = await import('../src/lib/session.js')
  const cleared = []
  const set = []
  const res = { cookie: (name) => set.push(name), clearCookie: (name) => cleared.push(name) }
  setSessionCookies(res, { id: 9, role: 'ADMIN' })
  assert.deepEqual(cleared, [SSO_ID_TOKEN_COOKIE])
  assert.ok(!set.includes(SSO_ID_TOKEN_COOKIE))
  cleared.length = 0
  setSessionCookies(res, { id: 1, role: 'USER' }, 'id-token')
  assert.deepEqual(cleared, [])
  assert.ok(set.includes(SSO_ID_TOKEN_COOKIE))
})

test('session: without an SSO id_token only the admin counts', async () => {
  sso([])
  assert.equal(await ssoSignInAlive(withCookie(null), { ...student, role: 'ADMIN' }), true)
  assert.equal(await ssoSignInAlive(withCookie(null), student), false)
  assert.equal(requests.length, 0)
})


test('identity: name and phone come live from the SSO, never from the local row', async () => {
  // The row still carries old values from before; none of them may show.
  rows = [{ id: 10, role: 'USER', ssoId: 'sub-10', name: 'قدیمی', phone: '09120000010', phoneVerifiedAt: new Date() }]
  sso([['GET', '/lookup?sub=sub-10', 200, { found: true, user: { id: 'sub-10', name: 'جدید', phoneNumber: '00989129999910', phoneNumberVerified: true } }]])
  const user = await withIdentity(rows[0])
  assert.equal(user.phone, '09129999910')
  assert.equal(user.name, 'جدید')
  assert.equal(user.phoneVerified, true)
  // Nothing written back.
  assert.equal(rows[0].phone, '09120000010')
})

test('identity: not verified at the SSO, no SSO account, or SSO down: no verified phone', async () => {
  sso([['GET', '/lookup?sub=sub-3', 200, { found: true, user: { id: 'sub-3', phoneNumber: '00989120000003', phoneNumberVerified: false } }]])
  assert.equal((await withIdentity({ id: 3, role: 'USER', ssoId: 'sub-3' })).phoneVerified, false)

  const legacy = await withIdentity({ id: 4, role: 'USER', ssoId: null, name: 'قدیمی', phone: '09120000004' })
  assert.equal(legacy.phone, null)
  assert.equal(legacy.name, '')

  globalThis.fetch = async () => { throw new Error('ECONNREFUSED') }
  const down = await withIdentity({ id: 3, role: 'USER', ssoId: 'sub-3', phone: '09120000003', phoneVerifiedAt: new Date() })
  assert.equal(down.phoneVerified, false)
  assert.equal(down.phone, null)
})

test('identity: in development any number from the SSO counts', async () => {
  process.env.NODE_ENV = 'development'
  try {
    sso([['GET', '/lookup?sub=sub-5', 200, { found: true, user: { id: 'sub-5', phoneNumber: '09120000005', phoneNumberVerified: false } }]])
    assert.equal((await withIdentity({ id: 5, role: 'USER', ssoId: 'sub-5' })).phoneVerified, true)
  } finally {
    process.env.NODE_ENV = 'production'
  }
})

test('identity: the site admin keeps its own row', async () => {
  sso([])
  const admin = await withIdentity({ id: 1, role: 'ADMIN', ssoId: null, name: 'مدیر' })
  assert.equal(admin.name, 'مدیر')
  assert.equal(requests.length, 0)
})
