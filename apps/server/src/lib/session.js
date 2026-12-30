import jwt from 'jsonwebtoken'
import { JWT_SECRET, CLIENT_URL } from '../config.js'
import { ssoSessionActive } from '../services/sso.js'
import { isPanelRole } from './roles.js'

/**
 * This site's session: a signed JWT in an HttpOnly cookie, never in localStorage.
 * Page scripts cannot read it, so a script injected into the site cannot carry it
 * off. The browser sends it with every same-origin /api request (the Next app
 * proxies /api to this server, so the cookie belongs to the site's own origin).
 *
 * Shared by the admin password login (routes/auth.js) and the SSO sign-in
 * (routes/sso.js). middleware/auth.js reads it back.
 */

export const SESSION_COOKIE = 'kw_session'
// The SSO id_token, kept only so signing out here can end the SSO session too.
export const SSO_ID_TOKEN_COOKIE = 'kw_sso_idt'

const SESSION_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000

function cookieOptions() {
  return {
    httpOnly: true,
    // Lax: sent on ordinary navigation into the site, never on a cross-site
    // POST. State-changing requests are also checked in middleware/auth.js.
    sameSite: 'lax',
    secure: CLIENT_URL.startsWith('https:'),
    path: '/',
    maxAge: SESSION_MAX_AGE_MS,
  }
}

/**
 * Where a sign-out ending at the SSO goes back to: the SSO always returns to its one
 * registered address (the home page), and the website's proxy.js sends the visitor
 * on to this path, once. Only a path on this site (safeNext), and short-lived.
 */
export const AFTER_SIGN_OUT_COOKIE = 'kw_after_signout'
const AFTER_SIGN_OUT_MAX_AGE_MS = 5 * 60 * 1000

export function setAfterSignOut(res, path) {
  res.cookie(AFTER_SIGN_OUT_COOKIE, path, { ...cookieOptions(), maxAge: AFTER_SIGN_OUT_MAX_AGE_MS })
}

export function issueToken(user) {
  return jwt.sign({ id: user.id, role: user.role }, JWT_SECRET, { expiresIn: '14d' })
}

// Checkout's sign-in by SMS code (services/otp.js) has no SSO session behind it to
// follow, so it is short and says how it was made: `via: 'otp'`, signed like the rest.
export const OTP_SESSION_MS = 12 * 60 * 60 * 1000

/** Sign `user` in after an SMS code proved their number here; a previous sign-in's SSO id_token goes. */
export function setOtpSession(res, user) {
  const { maxAge, ...options } = cookieOptions()
  res.clearCookie(SSO_ID_TOKEN_COOKIE, options)
  const token = jwt.sign({ id: user.id, role: user.role, via: 'otp' }, JWT_SECRET, { expiresIn: OTP_SESSION_MS / 1000 })
  res.cookie(SESSION_COOKIE, token, { ...options, maxAge: OTP_SESSION_MS })
}

/**
 * Sign `user` in on this response: the session cookie, and the SSO id_token when
 * given. `sessionToken` is an issueToken(user) already made, when the same session
 * also goes to another of the site's domains (routes/handoff.js).
 */
export function setSessionCookies(res, user, ssoIdToken, sessionToken = issueToken(user)) {
  res.cookie(SESSION_COOKIE, sessionToken, cookieOptions())
  if (ssoIdToken) res.cookie(SSO_ID_TOKEN_COOKIE, ssoIdToken, cookieOptions())
  // A sign-in without the SSO (a panel password, checkout's SMS code) must not keep an
  // earlier SSO sign-in's id_token, perhaps another account's: ssoSignInAlive would tie
  // this session to that SSO session and end it when that one ends.
  else {
    const { maxAge, ...options } = cookieOptions()
    res.clearCookie(SSO_ID_TOKEN_COOKIE, options)
  }
}

/**
 * The same session, carried to another of the site's domains (routes/handoff.js):
 * the token is set as it is, so it keeps its expiry and how it was made (`via`).
 * Returns false, setting nothing, when the token is not a valid one of ours.
 */
export function setSessionFromTokens(res, sessionToken, ssoIdToken) {
  let payload
  try {
    payload = jwt.verify(sessionToken, JWT_SECRET)
  } catch {
    return false
  }
  const maxAge = Math.max(0, payload.exp * 1000 - Date.now())
  const { maxAge: _, ...options } = cookieOptions()
  res.cookie(SESSION_COOKIE, sessionToken, { ...options, maxAge })
  if (ssoIdToken) res.cookie(SSO_ID_TOKEN_COOKIE, ssoIdToken, { ...options, maxAge })
  else res.clearCookie(SSO_ID_TOKEN_COOKIE, options)
  return true
}

export function clearSessionCookies(res) {
  const { maxAge, ...options } = cookieOptions()
  res.clearCookie(SESSION_COOKIE, options)
  res.clearCookie(SSO_ID_TOKEN_COOKIE, options)
}

/** One cookie's value from the request, without a cookie-parser dependency. */
export function readCookie(req, name) {
  const header = req.headers.cookie || ''
  for (const part of header.split(';')) {
    const i = part.indexOf('=')
    if (i > 0 && part.slice(0, i).trim() === name) {
      try {
        return decodeURIComponent(part.slice(i + 1).trim())
      } catch {
        return null
      }
    }
  }
  return null
}

/** The id_token's claims, unverified: only used to ask the SSO, which decides. */
function idTokenClaims(idToken) {
  try {
    return JSON.parse(Buffer.from(String(idToken).split('.')[1], 'base64url').toString())
  } catch {
    return null
  }
}

let warnedNoSid = false

/**
 * Whether a browser session of `user` still
 * counts. A sign-in through the SSO lasts only while the SSO sign-in does: signing
 * out anywhere (the Panel, the SSO) or the SSO session ending signs them out here.
 *
 *  - The admin's password sign-in has no SSO behind it, so it is not checked.
 *  - Any other session with no SSO id_token (from before sign-in moved to the SSO,
 *    or checkout's former SMS sign-in) cannot be checked, so it no longer counts.
 *  - An id_token for a different account than the session's does not count.
 *  - Checkout's SMS-code sign-in (`payload.via === 'otp'`, never for an admin) has no
 *    SSO session to follow; its own 12-hour expiry (setOtpSession) bounds it.
 */
export async function ssoSignInAlive(req, user, payload) {
  // An account with no SSO link (the .env admin, a staff password account) never signed
  // in through the SSO: an id_token beside its session is left from someone's earlier
  // SSO sign-in in this browser and says nothing about this session.
  const idToken = user.ssoId ? readCookie(req, SSO_ID_TOKEN_COOKIE) : null
  // A panel account (the admin, or a staff account) signs in with a password, not the SSO.
  if (!idToken) return isPanelRole(user.role) || (payload?.via === 'otp' && !isPanelRole(user.role))
  const claims = idTokenClaims(idToken)
  if (!claims?.sub || (user.ssoId && claims.sub !== user.ssoId)) return false
  if (!claims.sid) {
    // The SSO adds `sid` only for clients registered with end-session enabled.
    if (!warnedNoSid) console.warn('[sso] id_token has no sid claim; sessions here cannot follow the SSO sign-in')
    warnedNoSid = true
    return true
  }
  return ssoSessionActive(claims.sid, claims.sub)
}

export function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    role: user.role,
    nationalCode: user.nationalCode,
    birthDate: user.birthDate,
    fatherName: user.fatherName,
    province: user.province,
    city: user.city,
    address: user.address,
  }
}
