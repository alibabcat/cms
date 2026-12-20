/**
 * The way back to a public webinar on the class site (livekit) after the
 * questionnaire: livekit links to /questionnaire?returnTo=<its /join link>.
 *
 * Only an origin listed in WEBINAR_RETURN_ORIGINS (comma-separated) is used.
 * Without that check the page would forward people to whatever address a link
 * names — someone could send out kiawosch.co/questionnaire?returnTo=<a fake
 * sign-in page>, and the trusted site would hand the visitor over to it.
 *
 * Returns the address to link to, or null to show no return button.
 */
export function safeReturnTo(raw, allowed = process.env.WEBINAR_RETURN_ORIGINS || '') {
  if (typeof raw !== 'string' || !raw) return null
  let url
  try {
    url = new URL(raw)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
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
