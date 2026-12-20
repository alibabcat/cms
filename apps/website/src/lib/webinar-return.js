/**
 * The way back to a public webinar on the class site (livekit) after the
 * questionnaire: livekit links to /questionnaire?returnTo=<its /join link>.
 *
 * Only an allowed origin is used: those listed in WEBINAR_RETURN_ORIGINS
 * (comma-separated), or the class site itself when that is not set, plus any
 * localhost address outside production (the class site in development).
 * Without that check the page would forward people to whatever address a link
 * names — someone could send out kiawosch.co/questionnaire?returnTo=<a fake
 * sign-in page>, and the trusted site would hand the visitor over to it.
 *
 * Returns the address to link to, or null to show no return button.
 */
export const DEFAULT_WEBINAR_ORIGINS = 'https://class.kiawosch.com'

export function safeReturnTo(
  raw,
  allowed = process.env.WEBINAR_RETURN_ORIGINS || DEFAULT_WEBINAR_ORIGINS,
  dev = process.env.NODE_ENV !== 'production',
) {
  if (typeof raw !== 'string' || !raw) return null
  let url
  try {
    url = new URL(raw)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
  if (dev && (url.hostname === 'localhost' || url.hostname === '127.0.0.1')) return url.toString()
  const origins = allowed
    .split(',')
    .map((o) => {
      try {
        return new URL(o.trim()).origin
      } catch {
        return null
      }
    })
    .filter(Boolean)
  return origins.includes(url.origin) ? url.toString() : null
}
