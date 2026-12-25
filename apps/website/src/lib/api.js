const API = '/api'

/**
 * The session is an HttpOnly cookie the API sets (see the server's lib/session.js):
 * nothing here stores, reads or sends a token. Requests are same-origin, so the
 * browser attaches the cookie by itself.
 *
 * `X-Requested-With` marks a request as coming from this site's own scripts. The
 * API refuses a state-changing request that rides on the cookie without it, which
 * is what stops another site from submitting one in a signed-in visitor's name.
 */
const SITE_HEADER = { 'X-Requested-With': 'kiawosch' }

async function request(path, options = {}) {
  const res = await fetch(`${API}${path}`, {
    credentials: 'same-origin',
    ...options,
    headers: { 'Content-Type': 'application/json', ...SITE_HEADER, ...options.headers },
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    // Keep the body on the error: some failures carry a flag the caller acts on
    // (`needsOtp` on POST /orders) rather than just a message to display.
    const err = new Error(data.message || 'خطایی رخ داد')
    err.status = res.status
    err.data = data
    throw err
  }
  return data
}

export const api = {
  get: (path) => request(path),
  post: (path, body) => request(path, { method: 'POST', body: JSON.stringify(body) }),
  put: (path, body) => request(path, { method: 'PUT', body: JSON.stringify(body) }),
  del: (path) => request(path, { method: 'DELETE' }),
  // Images (5 MB). Videos and .vtt captions go to `uploadMedia`, which checks the file's
  // contents on the server and takes up to 150 MB.
  upload: (file) => uploadTo('/uploads', file),
  uploadMedia: (file) => uploadTo('/uploads/media', file),
}

async function uploadTo(path, file) {
  const fd = new FormData()
  fd.append('file', file)
  const res = await fetch(`${API}${path}`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: SITE_HEADER,
    body: fd,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.message || 'آپلود ناموفق بود')
  return data
}

export const toman = (n) => Number(n || 0).toLocaleString('fa-IR')

/**
 * A pre-registration deposit in words for a button or card: «۱۰ میلیون» when it is a whole
 * number of millions, else the exact toman amount. Built from the amount, so a changed
 * deposit never shows a stale figure.
 */
export function depositWords(amount) {
  const n = Number(amount) || 0
  return n >= 1_000_000 && n % 1_000_000 === 0 ? `${toman(n / 1_000_000)} میلیون` : `${toman(n)} تومان`
}

/**
 * Signing in or out anywhere on the page, announced, so the header and any other
 * listener re-ask /auth/me. The cookie itself changes no event in the page.
 */
export const AUTH_EVENT = 'kiavosh:auth'

export function announceAuthChange() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(AUTH_EVENT))
}

/** Sign out of this site only: the API expires the session cookie. */
export async function clearSession() {
  await api.post('/auth/logout', {}).catch(() => {})
  announceAuthChange()
}

/**
 * Sign out here AND at the SSO. Leaving the SSO session alive would
 * sign the next person on a shared computer straight back in, as this person.
 * The API clears this site's cookies and sends the browser on to the SSO, which
 * returns to the home page. `next`: where a sign-in with no SSO behind it goes.
 */
export function signOut(next = '/') {
  window.location.assign(`/api/auth/sso/logout?next=${encodeURIComponent(next)}`)
}
