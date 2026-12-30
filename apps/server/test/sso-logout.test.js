/**
 * GET /api/auth/sso/logout: signing out here also ends the SSO session, and a
 * session with no SSO behind it (a panel password) goes to `next` instead.
 *
 * The SSO's discovery document is a fake fetch; the route runs on a real express app.
 *
 * Run: pnpm test (apps/server)
 */
process.env.JWT_SECRET ||= 'test'
process.env.SSO_ISSUER = 'http://sso.test/api/auth'
process.env.SSO_CLIENT_ID = 'cms'
process.env.SSO_CLIENT_SECRET = 'secret'
process.env.SSO_REDIRECT_URI = 'http://site.test/api/auth/sso/callback'
process.env.SSO_POST_LOGOUT_REDIRECT = 'http://site.test/'

const { test } = await import('node:test')
const assert = (await import('node:assert/strict')).default
const express = (await import('express')).default
const { CLIENT_URL } = await import('../src/config.js')
const { SESSION_COOKIE, SSO_ID_TOKEN_COOKIE } = await import('../src/lib/session.js')
const ssoRoutes = (await import('../src/routes/sso.js')).default

const realFetch = globalThis.fetch
globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ end_session_endpoint: 'http://sso.test/api/auth/oauth2/end-session' }) })

const idToken = `h.${Buffer.from(JSON.stringify({ sub: 'sub-1', sid: 'sid-1' })).toString('base64url')}.s`

async function logout(query, cookie) {
  const app = express()
  app.use('/api/auth/sso', ssoRoutes)
  const server = app.listen(0)
  try {
    const res = await realFetch(`http://127.0.0.1:${server.address().port}/api/auth/sso/logout${query}`, { redirect: 'manual', headers: { cookie } })
    const setCookies = res.headers.getSetCookie()
    return {
      location: res.headers.get('location'),
      cleared: setCookies.filter((c) => /Expires=Thu, 01 Jan 1970/i.test(c)).map((c) => c.split('=')[0]),
      set: Object.fromEntries(setCookies.filter((c) => !/Expires=Thu, 01 Jan 1970/i.test(c)).map((c) => c.split(';')[0].split('='))),
    }
  } finally {
    server.close()
  }
}

test('an SSO sign-in is ended at the SSO, whatever `next` says', async () => {
  const r = await logout('?next=/admin/login', `${SESSION_COOKIE}=x; ${SSO_ID_TOKEN_COOKIE}=${idToken}`)
  const url = new URL(r.location)
  assert.equal(url.origin + url.pathname, 'http://sso.test/api/auth/oauth2/end-session')
  assert.equal(url.searchParams.get('id_token_hint'), idToken)
  assert.equal(url.searchParams.get('post_logout_redirect_uri'), 'http://site.test/')
  assert.deepEqual(r.cleared.sort(), [SESSION_COOKIE, SSO_ID_TOKEN_COOKIE].sort())
})

test('a password sign-in goes to `next`, only ever on this site', async () => {
  const cookie = `${SESSION_COOKIE}=x`
  assert.equal((await logout('?next=/admin/login', cookie)).location, `${CLIENT_URL}/admin/login`)
  assert.equal((await logout('?next=//evil.test', cookie)).location, `${CLIENT_URL}/`)
  assert.equal((await logout('', cookie)).location, `${CLIENT_URL}/`)
})

test('after the SSO, `next` is kept in a short-lived cookie for the home page to send on', async () => {
  const sso = `${SESSION_COOKIE}=x; ${SSO_ID_TOKEN_COOKIE}=${idToken}`
  const { AFTER_SIGN_OUT_COOKIE } = await import('../src/lib/session.js')
  assert.equal(decodeURIComponent((await logout('?next=/admin/login', sso)).set[AFTER_SIGN_OUT_COOKIE]), '/admin/login')
  assert.equal((await logout('?next=//evil.test', sso)).set[AFTER_SIGN_OUT_COOKIE], undefined)
  assert.equal((await logout('', sso)).set[AFTER_SIGN_OUT_COOKIE], undefined)
})
