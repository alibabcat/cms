'use client'

import { getAttribution } from '@/lib/attribution.js'

// «الان وقتشه» analytics from the browser (server: routes/analytics.js). Events are
// anonymous: a random id kept in this browser, the page, the device class and the
// campaign that brought the visitor. Nothing is sent when the browser asks not to be
// tracked (Do-Not-Track or Global Privacy Control).
//
// Events are batched and sent a moment later, or when the page is hidden, so tracking
// never holds up a click.

const VISITOR_KEY = 'kiawosch.visitorId'
const ENDPOINT = '/api/analytics/events'
const FLUSH_MS = 1500
const MAX_BATCH = 25

let queue = []
let timer = null
let listening = false

function optedOut() {
  if (typeof navigator === 'undefined') return true
  return navigator.doNotTrack === '1' || window.doNotTrack === '1' || navigator.globalPrivacyControl === true
}

function visitorId() {
  try {
    let id = localStorage.getItem(VISITOR_KEY)
    if (!id || !/^[A-Za-z0-9_-]{8,64}$/.test(id)) {
      id = (crypto.randomUUID?.() || `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`).replace(/[^A-Za-z0-9_-]/g, '')
      localStorage.setItem(VISITOR_KEY, id)
    }
    return id
  } catch {
    // Storage blocked: a per-page id still counts this page's events once.
    visitorId.fallback ||= `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`
    return visitorId.fallback
  }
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
  const { utm } = getAttribution()
  const body = JSON.stringify({
    visitorId: visitorId(),
    device: device(),
    utm: utm ? { source: utm.utm_source, medium: utm.utm_medium, campaign: utm.utm_campaign } : undefined,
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
 * `instructor` (slug) and `videoId`.
 */
export function track(name, props = {}) {
  if (typeof window === 'undefined' || optedOut()) return
  queue.push({ name, path: location.pathname, ...props })
  if (!listening) {
    listening = true
    addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flush())
  }
  if (queue.length >= MAX_BATCH) flush()
  else if (!timer) timer = setTimeout(flush, FLUSH_MS)
}

/** Records `name` at most once per page load for this key (a section coming into view, say). */
const once = new Set()
export function trackOnce(key, name, props) {
  if (once.has(key)) return
  once.add(key)
  track(name, props)
}
