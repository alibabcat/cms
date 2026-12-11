// Kiawosch CRM Integration Service
// Forwards inbound contact form leads & consultation requests directly to Kiawosch CRM API

import { CRM_INBOUND_URL, CRM_API_KEY } from '../config.js'
import { normalizeUtmDate } from '../lib/utm.js'
import { journeyText } from '../lib/journey.js'

export function normalizeMobile(phone) {
  if (!phone) return ''
  const ascii = String(phone)
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
  let p = ascii.replace(/[^\d]/g, '')
  if (p.startsWith('00989')) p = '09' + p.slice(5)
  else if (p.startsWith('989')) p = '09' + p.slice(3)
  else if (p.startsWith('9') && p.length === 10) p = '0' + p
  return p
}

// NOTE: `source` must be a lead-source CODE defined in the CRM
// (website / instagram / telegram / referral / ad / call / manual), not a label.
const UTM_KEY = /^utm_[a-z]{1,20}$/
const VISITOR_ID = /^[A-Za-z0-9_-]{8,64}$/

function cleanText(value, max) {
  const text = typeof value === 'string' ? value.trim() : ''
  return text ? text.slice(0, max) : ''
}

// The campaign a visitor came from, as the browser reported it: only utm_* keys with text values.
export function cleanUtm(utm) {
  if (!utm || typeof utm !== 'object' || Array.isArray(utm)) return null
  const clean = Object.fromEntries(
    Object.entries(utm)
      .filter(([key]) => UTM_KEY.test(key))
      .map(([key, value]) => [key, key === 'utm_date' ? normalizeUtmDate(value) : cleanText(value, 200)])
      .filter(([, value]) => value),
  )
  return Object.keys(clean).length ? clean : null
}

/**
 * `{ utm?, landingPage?, referrer?, visitorId? }` from a form body (as lib/attribution.js on the
 * site sends it), cleaned for storage, or null when there is nothing to keep.
 */
export function cleanAttribution(body) {
  if (!body || typeof body !== 'object') return null
  const utm = cleanUtm(body.utm)
  const landingPage = cleanText(body.landingPage, 500)
  const referrer = cleanText(body.referrer, 500)
  // The browser's analytics id (AnalyticsEvent.visitorId): ties the form to the pages
  // and campaigns before it.
  const visitorId = VISITOR_ID.test(cleanText(body.visitorId, 64)) ? cleanText(body.visitorId, 64) : ''
  const attribution = { ...(utm ? { utm } : {}), ...(landingPage ? { landingPage } : {}), ...(referrer ? { referrer } : {}), ...(visitorId ? { visitorId } : {}) }
  return Object.keys(attribution).length ? attribution : null
}

// `form`, `utm`, `landingPage` and `referrer` describe this one submission; the CRM lists
// each submission on the lead (customValues.formSubmissions) with its message and campaign.
// `journey` (lib/journey.js) is the person's path through the site before the form.
export async function sendLeadToCrm({ name, phone, email, subject, message, source = 'website', form, utm, landingPage, referrer, submittedAt, journey, customValues = {} }) {
  if (!CRM_INBOUND_URL || !CRM_API_KEY) {
    console.log('[CRM] CRM not configured (missing URL or API key); skipping lead sync.')
    return { ok: true, skipped: true }
  }

  const mobile = normalizeMobile(phone)
  const fullName = String(name || 'کاربر وب‌سایت').trim().slice(0, 160)

  // Validate basic requirements before sending
  if (!/^09\d{9}$/.test(mobile) || fullName.length < 2) {
    console.log('[CRM] Skipped sending invalid lead to CRM:', { fullName, mobile })
    return { ok: false, message: 'Invalid lead payload' }
  }

  const cleanSubject = subject ? String(subject).trim().slice(0, 200) : ''
  const lines = [cleanSubject ? `موضوع: ${cleanSubject}` : '', message ? String(message).trim() : ''].filter(Boolean)

  const payload = {
    fullName,
    mobile,
    email: email && String(email).includes('@') ? String(email).trim() : undefined,
    source: ['website', 'instagram', 'telegram', 'referral', 'ad', 'call', 'manual'].includes(source) ? source : 'website',
    customValues: {
      ...(customValues && typeof customValues === 'object' && !Array.isArray(customValues) ? customValues : {}),
      ...(cleanSubject ? { subject: cleanSubject } : {}),
      message: lines.join('\n').slice(0, 1000),
      submittedAt: (submittedAt instanceof Date && !Number.isNaN(submittedAt.getTime()) ? submittedAt : new Date()).toISOString(),
      ...(cleanText(form, 200) ? { form: cleanText(form, 200) } : {}),
      ...(cleanUtm(utm) ? { utm: cleanUtm(utm) } : {}),
      ...(cleanText(landingPage, 500) ? { landingPage: cleanText(landingPage, 500) } : {}),
      ...(cleanText(referrer, 500) ? { referrer: cleanText(referrer, 500) } : {}),
      ...(journey ? { websiteJourney: journey, websiteJourneyText: journeyText(journey) } : {}),
    },
  }

  try {
    const res = await fetch(CRM_INBOUND_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': CRM_API_KEY,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(8000),
    })

    const data = await res.json().catch(() => ({}))
    if (!res.ok) {
      console.error('[CRM] Error sending lead to CRM:', res.status, data)
      return { ok: false, status: res.status, error: data }
    }

    console.log('[CRM] Lead successfully ingested into Kiawosch CRM:', data)
    return { ok: true, duplicate: !!data.duplicate, data }
  } catch (err) {
    console.error('[CRM] Network error connecting to CRM API:', err.message)
    return { ok: false, error: err.message }
  }
}
