/**
 * Client for the KiaWosch SSO's provisioning API (see SSO/src/routes/provisioning.ts).
 *
 * Students sign in on the SSO itself now (routes/sso.js), and the SSO creates
 * their accounts. What is left here is asking it for a sign-up intent, which is
 * what lets a new number register there at all.
 *
 * Auth is the shared `x-api-key` (PROVISIONING_API_KEY on the SSO side). With no
 * key configured, no intent is asked for and only existing accounts can sign in.
 */

const BASE_URL = (process.env.SSO_BASE_URL || 'http://localhost:4400').replace(/\/+$/, '')
const API_KEY = process.env.SSO_PROVISIONING_API_KEY || ''
const TIMEOUT_MS = Number(process.env.SSO_TIMEOUT_MS || 5000)

export function ssoConfigured() {
  return Boolean(API_KEY)
}

class SsoError extends Error {
  constructor(message) {
    super(message)
    this.name = 'SsoError'
  }
}

async function call(path, { method = 'GET', body } = {}) {
  let res
  try {
    res = await fetch(`${BASE_URL}${path}`, {
      method,
      headers: {
        'x-api-key': API_KEY,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
  } catch (e) {
    // Network-level: unreachable, DNS, or the timeout above.
    throw new SsoError(`SSO unreachable at ${BASE_URL}: ${e.message}`)
  }
  const data = await res.json().catch(() => ({}))
  return { ok: res.ok, status: res.status, data }
}

/**
 * Mint a sign-up intent for one sign-in this site is starting (see routes/sso.js).
 *
 * The SSO only lets a mobile with no account register when the sign-in page was
 * opened with a live intent, and only this server — holding the provisioning key
 * — can get one. Single-use, 15 minutes; see SSO/src/lib/signup-intent.ts.
 *
 * The browser takes it to the SSO via signupBeginUrl() — an /authorize parameter
 * would not survive the SSO's own redirect to its sign-in page.
 *
 * Never fatal: without an intent, people who already have an account still sign
 * in; only registering a new number is unavailable. Returns null then.
 */
export async function createSignupIntent(clientId) {
  if (!ssoConfigured()) return null
  const first = await requestSignupIntent(clientId)
  if (first) return first
  // One retry after a moment: a single failed call (the SSO restarting, a
  // dropped connection) would otherwise quietly turn registration off for
  // this whole sign-in.
  await new Promise((resolve) => setTimeout(resolve, 700))
  return requestSignupIntent(clientId)
}

async function requestSignupIntent(clientId) {
  try {
    const { ok, status, data } = await call('/api/provisioning/signup-intents', {
      method: 'POST',
      body: { clientId },
    })
    if (!ok || typeof data?.intent !== 'string') {
      console.warn(`[SSO] sign-up intent refused (${status}): ${data?.error || 'no intent'}`)
      return null
    }
    return data.intent
  } catch (e) {
    console.warn('[SSO] sign-up intent unavailable:', e.message)
    return null
  }
}

/** Where to send the browser so the SSO keeps `intent` (an HttpOnly cookie) and then runs `authorize`. */
export function signupBeginUrl(intent, authorize) {
  const url = new URL('/api/sign-up/begin', BASE_URL)
  url.searchParams.set('intent', intent)
  url.searchParams.set('authorize', authorize)
  return url.toString()
}

// ── Linking accounts made here before sign-in moved to the SSO ──────────────
// Used by the admin users page (routes/users.js), the CMS counterpart of the
// LiveKit dashboard's "add to SSO".

const PASSWORDLESS_KEY = process.env.SSO_PROVISIONING_PASSWORDLESS_API_KEY || ''

/**
 * A single-use ticket that signs SSO user `sub` in when the browser opens
 * signInTicketUrl(ticket, to). Lets a checkout (SMS code) session continue into the
 * panel without a second sign-in. Throws SsoError when the SSO does not issue one.
 */
export async function createSignInTicket(sub) {
  const { ok, status, data } = await call('/api/provisioning/sign-in-tickets', { method: 'POST', body: { userId: sub } })
  if (!ok || !data?.ticket) throw new SsoError(`sign-in ticket refused (${status})`)
  return data.ticket
}

/** Where the browser goes to use a ticket: the SSO opens its session, then redirects to `to`. */
export function signInTicketUrl(ticket, to) {
  return `${BASE_URL}/api/sign-in/ticket?t=${encodeURIComponent(ticket)}&to=${encodeURIComponent(to)}`
}

/** People in the SSO matching free text (name, phone, national ID…), up to 10. */
export async function searchSsoAccounts(q) {
  if (!ssoConfigured()) throw new SsoError('SSO_PROVISIONING_API_KEY تنظیم نشده است')
  const { ok, status, data } = await call(`/api/provisioning/search?q=${encodeURIComponent(q)}&limit=10`)
  if (!ok) throw new SsoError(`جستجوی SSO ناموفق بود (${status})`)
  return data.users || []
}

/** One SSO account by subject or phone, or null. */
export async function lookupSsoAccount({ sub, phone }) {
  if (!ssoConfigured()) throw new SsoError('SSO_PROVISIONING_API_KEY تنظیم نشده است')
  const params = new URLSearchParams(sub ? { sub } : { phoneNumber: phone })
  const { ok, status, data } = await call(`/api/provisioning/lookup?${params}`)
  if (ok && data?.found) return data.user
  if (status === 404) return null
  throw new SsoError(`استعلام SSO ناموفق بود (${status})`)
}

/**
 * Create an SSO account for a local user and return its subject.
 *
 * Name and phone only. The national code is deliberately NOT sent: the SSO matches
 * an existing account by national ID first and would then rewrite THAT account's
 * phone, so an unchecked code typed at checkout could take over someone else's
 * account. The student can add it in the SSO-backed portal later.
 *
 * Needs the passwordless provisioning key: these people sign in only by SMS code,
 * and an account created with the ordinary key would stop them at a forced
 * password change they have no password for.
 */
export async function createSsoAccount({ name, phone }) {
  if (!PASSWORDLESS_KEY) {
    throw new SsoError('برای ساخت حساب در SSO، کلید SSO_PROVISIONING_PASSWORDLESS_API_KEY باید تنظیم شود')
  }
  if (!phone) throw new SsoError('کاربر شماره موبایل ندارد')
  let res
  try {
    res = await fetch(`${BASE_URL}/api/provisioning/users`, {
      method: 'POST',
      headers: { 'x-api-key': PASSWORDLESS_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: name || `کاربر ${phone}`, phoneNumber: phone, mustChangePassword: false }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
  } catch (e) {
    throw new SsoError(`SSO unreachable at ${BASE_URL}: ${e.message}`)
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new SsoError(`ساخت حساب SSO ناموفق بود: ${data?.error || res.status}`)
  // The create response carries no id; read the subject back by phone.
  const created = await lookupSsoAccount({ phone })
  if (!created?.id) throw new SsoError('حساب SSO ساخته شد اما خوانده نشد')
  return { sub: created.id, created: data.created !== false }
}

/** Tell the SSO this account's number was just proven by an SMS code here (checkout sign-in). */
export async function markSsoPhoneVerified(sub, phone) {
  if (!ssoConfigured()) throw new SsoError('SSO_PROVISIONING_API_KEY تنظیم نشده است')
  const { ok, status } = await call(`/api/provisioning/users/${encodeURIComponent(sub)}/phone-verified`, { method: 'POST', body: { phoneNumber: phone } })
  if (!ok) throw new SsoError(`تأیید شماره در SSO ناموفق بود (${status})`)
}

// ---------- Is the SSO sign-in behind this site's session still alive? ----------

const SESSION_CHECK_TTL_MS = 60_000
/** `${sid}:${sub}` → { active, at }. One answer per minute per session, not one per request. */
const sessionChecks = new Map()

/**
 * Asks the SSO whether session `sid` (the id_token's `sid` claim) of user `sub` is
 * still open (GET /api/provisioning/sessions/:sid). `false` once the person signed
 * out anywhere, or the session expired or was revoked.
 *
 * Unknown counts as alive: with no key configured there is no one to ask, and an
 * SSO outage must not sign everyone out of this site. Only definite answers are
 * cached.
 */
export async function ssoSessionActive(sid, sub) {
  if (!API_KEY || !sid || !sub) return true
  const key = `${sid}:${sub}`
  const hit = sessionChecks.get(key)
  if (hit && Date.now() - hit.at < SESSION_CHECK_TTL_MS) return hit.active

  let active
  try {
    const res = await fetch(`${BASE_URL}/api/provisioning/sessions/${encodeURIComponent(sid)}?sub=${encodeURIComponent(sub)}`, {
      headers: { 'x-api-key': API_KEY },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (!res.ok) {
      console.warn(`[sso] session check answered ${res.status}; treating the session as alive`)
      return true
    }
    active = (await res.json())?.active === true
  } catch (e) {
    console.warn('[sso] session check unavailable; treating the session as alive:', e.message)
    return true
  }

  if (sessionChecks.size > 5000) {
    for (const [k, v] of sessionChecks) if (Date.now() - v.at >= SESSION_CHECK_TTL_MS) sessionChecks.delete(k)
  }
  sessionChecks.set(key, { active, at: Date.now() })
  return active
}

// ---------- The account's name ----------

/** The account's display name, as the buyer typed it at checkout. */
export async function renameSsoAccount(sub, name) {
  if (!ssoConfigured()) throw new SsoError('SSO_PROVISIONING_API_KEY تنظیم نشده است')
  const { ok, status, data } = await call(`/api/provisioning/users/${encodeURIComponent(sub)}`, { method: 'PATCH', body: { name } })
  if (!ok) throw new SsoError(`به‌روزرسانی نام در SSO ناموفق بود: ${data?.error || status}`)
}
