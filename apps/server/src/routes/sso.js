import { Router } from 'express'
import { prisma, CLIENT_URL } from '../config.js'
import { isIpAllowed } from '../middleware/auth.js'
import { normalizePhone } from '../services/ippanel.js'
import { createSignupIntent, signupBeginUrl } from '../services/sso.js'
import {
  oidcConfig,
  oidcConfigured,
  pkce,
  randomToken,
  authorizeUrl,
  exchangeCode,
  verifyIdToken,
  endSessionUrl,
} from '../services/oidc.js'
import { setSessionCookies, clearSessionCookies, readCookie, issueToken, setAfterSignOut, SSO_ID_TOKEN_COOKIE } from '../lib/session.js'
import { requestOrigin, siteOriginOrNull, safeNext } from '../lib/site.js'
import { handoffUrl } from './handoff.js'

/**
 * Student sign-in, through the KiaWosch SSO.
 *
 *   GET /api/auth/sso/start?next=/checkout   → the SSO's sign-in page
 *   GET /api/auth/sso/callback               ← the SSO, with a code
 *   GET /api/auth/sso/logout?hint=<id_token> → the SSO's end-session
 *
 * The SSO checks the phone by SMS code. A number with no account may register
 * there only because `start` hands it a sign-up intent this server minted (see
 * createSignupIntent), by way of the SSO's /api/sign-up/begin. The callback turns the SSO's answer into this site's own
 * session, finding or creating the local account, and sets it as an HttpOnly
 * cookie (lib/session.js) — the browser never holds the token in script reach.
 */
const router = Router()

const FLOW_TTL_MS = 10 * 60_000

const SILENT_MISSES = new Set(['login_required', 'consent_required', 'interaction_required', 'account_selection_required'])

// Back to the sign-in page of the domain the sign-in started on, when known.
const fail = (res, code, origin = CLIENT_URL) => res.redirect(`${origin}/login?error=${code}`)

router.get('/start', async (req, res) => {
  // The site runs on more than one domain (config.js SITE_ORIGINS), but the SSO
  // returns to one (SSO_REDIRECT_URI). The callback carries the session back here.
  const origin = requestOrigin(req)
  if (!oidcConfigured()) return fail(res, 'sso_unconfigured', origin)
  try {
    const { verifier, challenge } = pkce()
    const state = randomToken()
    // Housekeeping: flows abandoned on the SSO's page are never consumed.
    await prisma.ssoLoginFlow.deleteMany({ where: { expiresAt: { lt: new Date() } } })
    await prisma.ssoLoginFlow.create({
      data: { state, codeVerifier: verifier, next: safeNext(req.query.next), origin, expiresAt: new Date(Date.now() + FLOW_TTL_MS) },
    })
    // `prompt=login` ("a different number" at checkout) makes the SSO show its
    // sign-in screen even when it already has a session here. `prompt=none` is the
    // header's silent try: signed in at the SSO (e.g. in the panel) comes back signed
    // in here, otherwise straight back with an error the callback swallows.
    const prompt = ['login', 'none'].includes(req.query.prompt) ? req.query.prompt : undefined
    const authorize = await authorizeUrl(state, challenge, { prompt })
    // With an intent the browser stops at the SSO's /api/sign-up/begin first, which
    // keeps it in a cookie there and continues to `authorize`. Without one,
    // existing accounts still sign in; only a new number cannot register.
    // A silent try registers no one, so it needs none.
    const intent = prompt === 'none' ? null : await createSignupIntent(oidcConfig().clientId)
    res.redirect(intent ? signupBeginUrl(intent, authorize) : authorize)
  } catch (e) {
    console.error('[SSO] could not start sign-in:', e.message)
    fail(res, 'sso_failed', origin)
  }
})

/**
 * The local account for an SSO identity: by subject first; else an account with
 * the same phone and no subject yet, which is then linked (accounts made before
 * the SSO, or while it was not configured); else a new one. A new row holds only
 * the subject: name and phone stay at the SSO (lib/sso-account.js withIdentity).
 */
export async function localUserFor(claims) {
  const bySub = await prisma.user.findUnique({ where: { ssoId: claims.sub } })
  if (bySub) return bySub

  const phone = normalizePhone(claims.phoneNumber) || null
  if (phone) {
    // Only a row never linked: a linked row's phone column is a frozen old value,
    // and the number may belong to someone else by now.
    const byPhone = await prisma.user.findFirst({ where: { phone, ssoId: null } })
    if (byPhone) return prisma.user.update({ where: { id: byPhone.id }, data: { ssoId: claims.sub } })
  }

  return prisma.user.create({ data: { name: '', ssoId: claims.sub, role: 'USER' } })
}

router.get('/callback', async (req, res) => {
  const { code, state, error } = req.query
  if (typeof state !== 'string') return fail(res, error ? 'sso_denied' : 'sso_invalid_callback')

  // Single use: whichever request deletes the row owns the flow. A replayed
  // callback, or a state this server never issued, finds nothing.
  const flow = await prisma.ssoLoginFlow.findUnique({ where: { state } })
  const { count } = flow ? await prisma.ssoLoginFlow.deleteMany({ where: { state } }) : { count: 0 }
  const live = flow && count === 1 && flow.expiresAt >= new Date()
  // The domain the sign-in started on; this callback may be on another one.
  const here = requestOrigin(req)
  const origin = siteOriginOrNull(flow?.origin) || here

  // Only a `prompt=none` try gets these: no SSO session, so back to the page, signed out.
  if (live && SILENT_MISSES.has(error)) return res.redirect(`${origin}${flow.next || '/'}`)
  if (error) return fail(res, 'sso_denied', origin)
  if (typeof code !== 'string') return fail(res, 'sso_invalid_callback', origin)
  if (!live) return fail(res, 'sso_expired', origin)

  try {
    const tokens = await exchangeCode(code, flow.codeVerifier)
    if (!tokens.id_token) throw new Error('token response carried no id_token')
    const claims = await verifyIdToken(tokens.id_token)
    const user = await localUserFor(claims)

    // The site admin signs in at /admin with a password; an admin row reached
    // through the SSO still has to come from an allowed address.
    if (user.role === 'ADMIN' && !(await isIpAllowed(req))) return fail(res, 'ip_not_allowed', origin)

    // Signed in on this (the callback's) domain, and, when the sign-in started on
    // another of the site's domains, there too through a one-time hand-off.
    const sessionToken = issueToken(user)
    setSessionCookies(res, user, tokens.id_token, sessionToken)
    // Back to this site, signing in or registering alike: to the page the
    // sign-in started from (the header's «ورود» passes it), else the home page.
    // The student panel is reached from «پنل کاربری» and signs in by itself,
    // the SSO session having just been opened.
    const next = user.role === 'ADMIN' ? '/admin' : flow.next || '/'
    if (origin === here) return res.redirect(`${origin}${next}`)
    res.redirect(await handoffUrl(origin, sessionToken, tokens.id_token, next))
  } catch (e) {
    console.error('[SSO] sign-in callback failed:', e.message)
    fail(res, 'sso_failed', origin)
  }
})

/**
 * End the SSO session too, so the next person on a shared computer is not signed
 * straight back in. `next`, a path on this site, else the home page, is where it ends:
 * directly when central logout does not apply (a panel password sign-in), else after
 * the SSO, which returns to the home page, through a short-lived cookie (proxy.js).
 */
router.get('/logout', async (req, res) => {
  const hint = readCookie(req, SSO_ID_TOKEN_COOKIE)
  const next = safeNext(req.query.next) || '/'
  clearSessionCookies(res)
  const central = await endSessionUrl(hint)
  if (!central) return res.redirect(`${requestOrigin(req)}${next}`)
  if (next !== '/') setAfterSignOut(res, next)
  res.redirect(central)
})

/**
 * The Panel's sign-out lands here after the SSO's end-session: the SSO does not tell
 * other apps a session ended, so this site's own cookies would otherwise outlive it.
 * The destination is fixed, so a crafted link cannot send anyone elsewhere.
 */
router.get('/signed-out', (req, res) => {
  clearSessionCookies(res)
  res.redirect(`${process.env.NEXT_PUBLIC_USER_PANEL_URL || 'https://panel.kiawosch.com'}/login`)
})

export default router
