import { CLIENT_URL, SITE_ORIGINS } from '../config.js'

/**
 * Which of the site's domains (config.js SITE_ORIGINS) a request came in on.
 *
 * The browser talks to the website, which proxies /api here and sends the host it
 * was asked for as X-Forwarded-Host (Next's rewrites); a direct request has it in
 * Host. A host that is not one of the site's own counts as CLIENT_URL, so a forged
 * header can only ever pick one of the site's own domains.
 */
export function requestOrigin(req) {
  const raw = String(req.headers['x-forwarded-host'] || req.headers.host || '')
  const host = raw.split(',')[0].trim().toLowerCase()
  return SITE_ORIGINS.find((origin) => new URL(origin).host === host) || CLIENT_URL
}

/** `value` when it is exactly one of the site's own origins, else null. */
export function siteOriginOrNull(value) {
  if (typeof value !== 'string') return null
  try {
    const origin = new URL(value).origin
    return SITE_ORIGINS.includes(origin) ? origin : null
  } catch {
    return null
  }
}

/** Only a path on this site, never a URL, so a crafted link cannot send anyone elsewhere. */
export function safeNext(value) {
  const next = typeof value === 'string' ? value : ''
  return next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/\\') ? next : null
}
