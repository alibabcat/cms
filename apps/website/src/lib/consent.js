// Consent for analytics, asked only of visitors who appear to be in the EU, the EEA,
// the UK or Switzerland, where the GDPR and the ePrivacy rules need an opt-in before
// analytics storage is set. There is no geo-IP in front of the site, so the browser's
// time zone stands in for the country. Everyone else is tracked as before, without a
// banner (lib/track.js). Until such a visitor accepts:
//   - Google Analytics stays switched off (its kill switch, components/GoogleAnalytics.jsx);
//   - lib/track.js holds this page's events and sends them only on «قبول»;
//   - no visitor id or campaign is stored in the browser (lib/visitor.js, lib/attribution.js).
// The choice is kept in localStorage; the footer's «تنظیمات کوکی» asks again.
//
// A plain module (no 'use client'): the root layout reads CONSENT_KEY and
// CONSENT_TZ_SOURCE for the GA script that runs in the Partytown worker.

export const CONSENT_KEY = 'kiawosch.consent' // 'granted' | 'denied'
export const CONSENT_EVENT = 'kiawosch:consent'

// Europe/* except the zones of countries outside the EU/EEA/UK/CH, plus the EU's
// Atlantic islands and Iceland.
export const CONSENT_TZ_SOURCE =
  '^(Europe\\/(?!Moscow|Minsk|Kirov|Volgograd|Saratov|Ulyanovsk|Astrakhan|Samara|Simferopol|Istanbul|Kiev|Kyiv|Uzhgorod|Zaporozhye|Chisinau|Tiraspol|Belgrade|Sarajevo|Skopje|Podgorica|Tirane)[A-Za-z_]+|Atlantic\\/(Canary|Madeira|Azores|Reykjavik|Faroe)|Arctic\\/Longyearbyen)$'
const CONSENT_TZ = new RegExp(CONSENT_TZ_SOURCE)

function timeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || ''
  } catch {
    return ''
  }
}

/** True when this visitor must be asked before analytics. */
export function needsConsent() {
  if (typeof window === 'undefined') return false
  return CONSENT_TZ.test(timeZone())
}

/** 'granted', 'denied' or null (not asked yet). */
export function consentChoice() {
  try {
    const v = localStorage.getItem(CONSENT_KEY)
    return v === 'granted' || v === 'denied' ? v : null
  } catch {
    return null
  }
}

/** Whether analytics may run for this visitor now. */
export function analyticsAllowed() {
  if (typeof window === 'undefined') return false
  return !needsConsent() || consentChoice() === 'granted'
}

/** Records the choice (or forgets it, with null, to ask again) and tells the page. */
export function setConsent(choice) {
  try {
    if (choice) localStorage.setItem(CONSENT_KEY, choice)
    else localStorage.removeItem(CONSENT_KEY)
  } catch {}
  window.dispatchEvent(new CustomEvent(CONSENT_EVENT, { detail: choice }))
}
