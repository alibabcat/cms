/**
 * Student profile details, owned by the academy portal (panel-api's StudentProfile).
 *
 * The checkout collects national code, birth date, father's name, province, city
 * and address; the portal's profile page edits the same ones. panel-api keeps the
 * one copy, keyed by SSO account, and this site reads and writes it through the
 * service routes with PANEL_SERVICE_TOKEN. This site keeps no copy: each order
 * records what was typed for it, and the old columns on User are no longer used.
 *
 * Every call is best effort and returns null on failure: the portal being down must
 * never cost anyone their checkout.
 */

export const PROFILE_FIELDS = ['nationalCode', 'birthDate', 'fatherName', 'province', 'city', 'address']

const BASE_URL = (process.env.PANEL_API_URL || '').replace(/\/+$/, '')
const TOKEN = process.env.PANEL_SERVICE_TOKEN || ''
const TIMEOUT_MS = 5000

const configured = () => Boolean(BASE_URL && TOKEN)

async function call(method, ssoId, body, query = '') {
  if (!configured() || !ssoId) return null
  try {
    const res = await fetch(`${BASE_URL}/service/students/${encodeURIComponent(ssoId)}/profile${query}`, {
      method,
      headers: { authorization: `Bearer ${TOKEN}`, ...(body ? { 'content-type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) {
      console.warn(`[panel] ${method} ${res.url} answered ${res.status}: ${data?.message || 'no message'}`)
      return null
    }
    return data?.data ?? null
  } catch (e) {
    console.warn(`[panel] ${method} ${BASE_URL} profile unavailable: ${e.message}${e.cause ? ` (${e.cause.code || ''} ${e.cause.message || ''})` : ''}`)
    return null
  }
}

/** Just the profile fields of `source`, with '' for absent ones. */
function pick(source) {
  return Object.fromEntries(PROFILE_FIELDS.map((field) => [field, source?.[field] || '']))
}

/** The portal's profile for `ssoId`, '' for each absent field; null when it cannot be reached. */
export async function readProfile(ssoId) {
  const remote = await call('GET', ssoId)
  return remote ? pick(remote) : null
}

/**
 * Save the profile fields present in `fields` (a request body) to the portal. Only
 * the fields sent. Returns what the portal kept — it may decline to change a
 * national code already set — or null when it cannot be reached.
 */
export async function saveProfile(ssoId, fields) {
  const sent = Object.fromEntries(
    PROFILE_FIELDS.filter((f) => fields?.[f] !== undefined).map((f) => [f, fields[f] == null ? null : String(fields[f]).trim() || null]),
  )
  if (!Object.keys(sent).length) return readProfile(ssoId)
  const remote = await call('PATCH', ssoId, sent)
  return remote ? pick(remote) : null
}
