// Where a visitor came from (UTM campaign, landing page, referrer), kept in the browser
// so a form filled pages later still tells the CRM which campaign brought them.

import { visitorId } from '@/lib/visitor.js'
import { analyticsAllowed } from '@/lib/consent.js'

const STORAGE_KEY = 'kiawosch.attribution'
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000
// utm_date is not a standard UTM key: the date a link was published, so posts of one
// campaign can be told apart (e.g. utm_date=1405-09-20). utm_link is not one either: the
// short link (/l/<slug>) the visitor came through, added by the server's redirect.
const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'utm_date', 'utm_link']

function read() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null')
    if (!saved || typeof saved !== 'object') return null
    if (!saved.at || Date.now() - new Date(saved.at).getTime() > MAX_AGE_MS) return null
    return saved
  } catch {
    return null
  }
}

/** Records this visit: a link with UTM parameters replaces the last one; otherwise the first landing is kept. */
export function captureAttribution() {
  // Not stored for a visitor asked for consent until they accept (lib/consent.js);
  // the banner calls this again on «قبول».
  if (typeof window === 'undefined' || !analyticsAllowed()) return
  try {
    const params = new URLSearchParams(window.location.search)
    const utm = {}
    for (const key of UTM_KEYS) {
      const value = params.get(key)?.trim()
      if (value) utm[key] = value.slice(0, 200)
    }
    const hasUtm = Object.keys(utm).length > 0
    if (!hasUtm && read()) return
    const referrer = document.referrer && !document.referrer.startsWith(window.location.origin) ? document.referrer : ''
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        at: new Date().toISOString(),
        ...(hasUtm ? { utm } : {}),
        landingPage: (window.location.pathname + window.location.search).slice(0, 500),
        ...(referrer ? { referrer: referrer.slice(0, 500) } : {}),
      }),
    )
  } catch {
    // Storage blocked (private mode): forms still send, just without a campaign.
  }
}

/**
 * `{ utm?, landingPage?, referrer?, visitorId }` for a form submission or an order, or
 * `{}` on the server. `visitorId` ties it to this browser's page views (lib/track.js).
 */
export function getAttribution() {
  if (typeof window === 'undefined') return {}
  const { utm, landingPage, referrer } = read() || {}
  return { ...(utm ? { utm } : {}), ...(landingPage ? { landingPage } : {}), ...(referrer ? { referrer } : {}), visitorId: visitorId() }
}

/** `{ utm? }` alone, for analytics events. */
export function getUtm() {
  if (typeof window === 'undefined') return undefined
  return read()?.utm
}
