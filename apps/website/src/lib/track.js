'use client'

import { getUtm } from '@/lib/attribution.js'
import { visitorId } from '@/lib/visitor.js'
import { needsConsent, consentChoice, CONSENT_EVENT } from '@/lib/consent.js'

// «الان وقتشه» analytics from the browser (server: routes/analytics.js). Events are
// anonymous: a random id kept in this browser, the page, the device class and the
// campaign that brought the visitor. Every visitor is tracked, whatever the browser's
// Do-Not-Track or Global Privacy Control setting, except one asked for consent
// (lib/consent.js: the EU, the UK): their events wait for «قبول», and are dropped on «رد».
//
// Events are batched and sent a moment later, or when the page is hidden, so tracking
// never holds up a click.

// A neutral path (the server also takes /api/analytics/events): ad blockers drop
// requests whose URL says analytics.
const ENDPOINT = '/api/s/e'
const FLUSH_MS = 1500
const MAX_BATCH = 25

let queue = []
let timer = null
let listening = false
// Events of a visitor not asked yet (lib/consent.js), kept until they choose.
let pending = []
let consentListening = false

function holdForConsent(event) {
  if (!consentListening) {
    consentListening = true
    addEventListener(CONSENT_EVENT, (e) => {
      const held = pending
      pending = []
      if (e.detail !== 'granted') return
      queue.push(...held)
      flushSoon()
    })
  }
  if (pending.length < 100) pending.push(event)
}

function device() {
  const w = window.innerWidth || 1024
  if (w < 768) return 'mobile'
  if (w < 1100 && matchMedia?.('(pointer: coarse)').matches) return 'tablet'
  return 'desktop'
}

function flush() {
  clearTimeout(timer)
  timer = null
  if (!queue.length) return
  const events = queue.splice(0, MAX_BATCH)
  const utm = getUtm()
  const body = JSON.stringify({
    visitorId: visitorId(),
    device: device(),
    utm: utm
      ? { source: utm.utm_source, medium: utm.utm_medium, campaign: utm.utm_campaign, term: utm.utm_term, content: utm.utm_content, date: utm.utm_date, link: utm.utm_link }
      : undefined,
    events,
  })
  try {
    const blob = new Blob([body], { type: 'application/json' })
    if (!navigator.sendBeacon?.(ENDPOINT, blob)) {
      fetch(ENDPOINT, { method: 'POST', body, headers: { 'Content-Type': 'application/json' }, keepalive: true }).catch(() => {})
    }
  } catch {}
  if (queue.length) flush()
}

/**
 * Records one event: `name` from the server's EVENT_NAMES, with any of `courseId`,
 * `instructor` (slug), `videoId`, `kind`, `label`, `target`, `durationSec` and `scrollPct`.
 */
export function track(name, props = {}) {
  if (typeof window === 'undefined') return
  const event = { name, path: location.pathname, ...props }
  if (needsConsent()) {
    const choice = consentChoice()
    if (choice === 'denied') return
    if (choice !== 'granted') return holdForConsent(event)
  }
  queue.push(event)
  flushSoon()
}

function flushSoon() {
  if (!listening) {
    listening = true
    addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flush())
  }
  if (queue.length >= MAX_BATCH) flush()
  else if (!timer) timer = setTimeout(flush, FLUSH_MS)
}

/** Sends what is queued now: for an event recorded while the page is being left. */
export function flushNow() {
  flush()
}

/** Records `name` at most once per page load for this key (a section coming into view, say). */
const once = new Set()
export function trackOnce(key, name, props) {
  if (once.has(key)) return
  once.add(key)
  track(name, props)
}
