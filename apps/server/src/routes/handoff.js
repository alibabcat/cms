import { Router } from 'express'
import jwt from 'jsonwebtoken'
import { prisma, JWT_SECRET } from '../config.js'
import { SESSION_COOKIE, SSO_ID_TOKEN_COOKIE, readCookie, setSessionFromTokens } from '../lib/session.js'
import { requestOrigin, siteOriginOrNull, safeNext } from '../lib/site.js'
import { randomToken } from '../services/oidc.js'

/**
 * Carrying a sign-in between the site's domains (config.js SITE_ORIGINS).
 *
 * The site is served on kiawosch.com and checkout on kiawosch.co. Cookies belong to
 * one domain, so a session on one is unknown to the other. A hand-off carries it:
 *
 *   GET /api/auth/handoff/go?to=<origin>&next=/checkout  (on the domain signed in)
 *     → <origin>/api/auth/handoff?code=…&next=/checkout  (on the other domain)
 *     → /checkout there, signed in
 *
 * The code is random, single use and lives two minutes; the session itself never
 * appears in a URL. Signed out, `go` sends the browser straight on, so a link
 * through it works for everyone. The SSO sign-in uses the same second step to come
 * back to the domain it started on (routes/sso.js).
 */
const router = Router()

const HANDOFF_TTL_MS = 2 * 60_000

/** A one-time URL on `origin` that signs the browser in there with these tokens. */
export async function handoffUrl(origin, sessionToken, ssoIdToken, next) {
  await prisma.sessionHandoff.deleteMany({ where: { expiresAt: { lt: new Date() } } })
  const code = randomToken()
  await prisma.sessionHandoff.create({
    data: { code, sessionToken, ssoIdToken: ssoIdToken || null, expiresAt: new Date(Date.now() + HANDOFF_TTL_MS) },
  })
  const url = new URL('/api/auth/handoff', origin)
  url.searchParams.set('code', code)
  url.searchParams.set('next', safeNext(next) || '/')
  return url.toString()
}

router.get('/go', async (req, res) => {
  const next = safeNext(req.query.next) || '/'
  const to = siteOriginOrNull(req.query.to)
  // Not one of the site's own domains, or this one: stay here.
  if (!to || to === requestOrigin(req)) return res.redirect(next)

  const sessionToken = readCookie(req, SESSION_COOKIE)
  let signedIn = false
  if (sessionToken) {
    try {
      jwt.verify(sessionToken, JWT_SECRET)
      signedIn = true
    } catch {}
  }
  if (!signedIn) return res.redirect(`${to}${next}`)

  try {
    res.redirect(await handoffUrl(to, sessionToken, readCookie(req, SSO_ID_TOKEN_COOKIE), next))
  } catch (e) {
    // Without the hand-off the page still opens there, only signed out.
    console.error('[handoff] could not hand the session over:', e.message)
    res.redirect(`${to}${next}`)
  }
})

router.get('/', async (req, res) => {
  const next = safeNext(req.query.next) || '/'
  const { code } = req.query
  if (typeof code !== 'string' || !code) return res.redirect(next)

  // Single use: whichever request deletes the row owns it.
  const row = await prisma.sessionHandoff.findUnique({ where: { code } })
  const { count } = row ? await prisma.sessionHandoff.deleteMany({ where: { code } }) : { count: 0 }
  if (row && count === 1 && row.expiresAt >= new Date()) {
    setSessionFromTokens(res, row.sessionToken, row.ssoIdToken)
  }
  // Used or expired: the page opens signed out, and the visitor signs in as usual.
  res.redirect(next)
})

export default router
