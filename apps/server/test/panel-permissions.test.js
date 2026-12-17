/**
 * Who may open which /admin section (lib/roles.js permissionsOf, middleware/auth.js
 * allow): the admin everything, the older password roles their fixed sets, and a
 * «کاربر پنل» only what was ticked, only when linked to the SSO, never on checkout's
 * SMS-code session, and only from an address the panel's IP whitelist allows.
 *
 * Run: npm test (apps/server)
 */
process.env.JWT_SECRET ||= 'test'

const { test, beforeEach } = await import('node:test')
const assert = (await import('node:assert/strict')).default
const { prisma } = await import('../src/config.js')
const { permissionsOf, cleanPermissions, PERMISSION_KEYS } = await import('../src/lib/roles.js')
const { allow, panelPermissions } = await import('../src/middleware/auth.js')

let settings
Object.defineProperty(prisma, 'setting', {
  configurable: true,
  value: { findUnique: async ({ where }) => (settings[where.key] !== undefined ? { key: where.key, value: settings[where.key] } : null) },
})
beforeEach(() => {
  settings = {}
})

const panelUser = { id: 7, role: 'USER', ssoId: 'sub-7', permissions: ['orders', 'coupons', 'bogus'] }
const req = (user, extra = {}) => ({ user, headers: { 'x-forwarded-for': '203.0.113.9' }, socket: {}, ...extra })

/** Runs allow(...keys) and answers the status it sent, or 'next'. */
async function run(keys, r) {
  let out = null
  const res = { status: (code) => ({ json: () => (out = code) }) }
  await allow(...keys)(r, res, () => (out = 'next'))
  return out
}

test('the admin holds every permission; the password roles their fixed sets', () => {
  assert.deepEqual(permissionsOf({ role: 'ADMIN' }), PERMISSION_KEYS)
  assert.deepEqual(permissionsOf({ role: 'EDITOR' }), ['instructors', 'students'])
  assert.ok(!permissionsOf({ role: 'EDITOR' }).includes('publish'))
  assert.ok(permissionsOf({ role: 'ANALYST' }).includes('page-report'))
  assert.ok(!PERMISSION_KEYS.includes('instructor-report'))
})

test('a panel user holds only known ticked keys, and only when linked to the SSO', () => {
  assert.deepEqual(permissionsOf(panelUser), ['orders', 'coupons'])
  assert.deepEqual(permissionsOf({ ...panelUser, ssoId: null }), [])
  assert.deepEqual(permissionsOf({ role: 'USER', ssoId: 's', permissions: [] }), [])
  assert.deepEqual(cleanPermissions(['coupons', 'orders', 'orders', 1]), ['orders', 'coupons'])
})

test('allow lets a panel user into a ticked section and refuses the rest', async () => {
  assert.equal(await run(['orders'], req(panelUser)), 'next')
  assert.equal(await run(['articles'], req(panelUser)), 403)
  assert.equal(await run(['articles', 'coupons'], req(panelUser)), 'next')
  assert.equal(await run(['articles'], req({ role: 'ADMIN' })), 'next')
  assert.equal(await run(['orders'], req({ role: 'USER', ssoId: 's', permissions: [] })), 403)
})

test("checkout's SMS-code session opens no section", async () => {
  assert.equal(await run(['orders'], req(panelUser, { authVia: 'otp' })), 403)
  assert.deepEqual(await panelPermissions(req(panelUser, { authVia: 'otp' })), [])
})

test("the panel's IP whitelist applies to panel users signed in through the SSO", async () => {
  settings = { ipWhitelistEnabled: 'true', allowedIps: '198.51.100.1' }
  assert.equal(await run(['orders'], req(panelUser)), 403)
  settings.allowedIps = '198.51.100.1, 203.0.113.9'
  assert.equal(await run(['orders'], req(panelUser)), 'next')
})
