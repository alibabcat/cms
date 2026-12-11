'use client'

import { track, flushNow } from '@/lib/track.js'

// Everything a visitor does on a public page, without touching each component:
//
// - `click` on any link or button: internal, outbound, tel, whatsapp, telegram,
//   instagram, email, download or button, with its text and address. An element can
//   name itself with data-track="…".
// - `form_start` (first field focused), `form_submit` and `form_abandon` (started, then
//   the page was left without sending) for every <form>. A form is named by
//   data-track, its name or id, else its aria-label.
// - `page_leave` when a page is left or hidden: the seconds it was visible and how far
//   down it was scrolled.
// - `video_play` / `video_complete` for videos not recorded by their own component
//   (those carry data-tracked).
//
// Admin pages are not tracked. Started by components/AttributionCapture.jsx.

const UNTRACKED = /^\/(admin|api)(\/|$)/
const tracked = () => !UNTRACKED.test(location.pathname)
const text = (v, max) => (v || '').replace(/\s+/g, ' ').trim().slice(0, max)

const DOWNLOAD_RE = /\.(pdf|zip|rar|7z|docx?|xlsx?|pptx?|csv|apk|mp3|epub)$/i

/** What a link is: kind and address as recorded. */
export function linkKind(href, origin = location.origin) {
  if (!href) return { kind: 'button', target: '' }
  const lower = href.toLowerCase()
  if (lower.startsWith('tel:')) return { kind: 'tel', target: href.slice(4) }
  if (lower.startsWith('mailto:')) return { kind: 'email', target: href.slice(7).split('?')[0] }
  let url
  try {
    url = new URL(href, origin)
  } catch {
    return { kind: 'button', target: '' }
  }
  const host = url.hostname.replace(/^www\./, '')
  const address = `${url.origin}${url.pathname}`
  if (/(^|\.)(wa\.me|whatsapp\.com)$/.test(host) || url.protocol === 'whatsapp:') return { kind: 'whatsapp', target: address }
  if (/(^|\.)(t\.me|telegram\.me|telegram\.org)$/.test(host) || url.protocol === 'tg:') return { kind: 'telegram', target: address }
  if (/(^|\.)(instagram\.com|ig\.me)$/.test(host)) return { kind: 'instagram', target: address }
  if (DOWNLOAD_RE.test(url.pathname)) return { kind: 'download', target: url.origin === origin ? url.pathname : address }
  if (url.origin !== origin) return { kind: 'outbound', target: address }
  return { kind: 'internal', target: url.pathname + url.search }
}

function onClick(event) {
  if (!tracked()) return
  const el = event.target?.closest?.('a[href], button, [data-track], [role="button"], input[type="submit"], input[type="button"]')
  if (!el || el.closest('[data-track-ignore]')) return
  const href = el.tagName === 'A' ? el.getAttribute('href') : ''
  let { kind, target } = linkKind(href)
  if (el.tagName === 'A' && el.hasAttribute('download')) kind = 'download'
  const label = text(el.dataset.track || el.getAttribute('aria-label') || el.innerText || el.value || el.title || el.querySelector?.('img')?.alt, 150)
  track('click', { kind, label, target: el.tagName === 'A' ? target : text(el.dataset.track || '', 300) })
  // Leaving the site: send before the browser goes.
  if (kind !== 'internal' && kind !== 'button') flushNow()
}

// ---------- Forms ----------
const started = new Map() // form element -> name, for this page
const sent = new WeakSet()

function formName(form) {
  return text(form.dataset.track || form.getAttribute('name') || form.id || form.getAttribute('aria-label') || form.querySelector('h1,h2,h3,legend')?.textContent || 'form', 80)
}

function onFocusIn(event) {
  if (!tracked()) return
  const field = event.target
  if (!field?.matches?.('input, textarea, select, [contenteditable="true"]')) return
  const form = field.closest('form')
  if (!form || started.has(form) || form.closest('[data-track-ignore]')) return
  const name = formName(form)
  started.set(form, name)
  track('form_start', { kind: name, label: name })
}

function onSubmit(event) {
  if (!tracked()) return
  const form = event.target
  if (!(form instanceof HTMLFormElement) || form.closest('[data-track-ignore]')) return
  const name = started.get(form) || formName(form)
  sent.add(form)
  track('form_submit', { kind: name, label: name })
}

function abandonForms(path) {
  for (const [form, name] of started) if (!sent.has(form)) track('form_abandon', { kind: name, label: name, path })
  started.clear()
}

// ---------- Time on page and scroll depth ----------
let page = null // { path, visibleMs, since, scrollPct }

function scrollPct() {
  const doc = document.documentElement
  const height = Math.max(doc.scrollHeight, document.body?.scrollHeight || 0)
  if (height <= innerHeight) return 100
  return Math.min(100, Math.round(((scrollY + innerHeight) / height) * 100))
}

let ticking = false
function onScroll() {
  if (ticking || !page) return
  ticking = true
  requestAnimationFrame(() => {
    ticking = false
    if (page) page.scrollPct = Math.max(page.scrollPct, scrollPct())
  })
}

function visibleMs() {
  return page ? page.visibleMs + (page.since ? Date.now() - page.since : 0) : 0
}

/** Starts timing a page (from AttributionCapture on every new pathname). */
export function startPage(path) {
  page = UNTRACKED.test(path) ? null : { path, visibleMs: 0, since: document.visibilityState === 'visible' ? Date.now() : 0, scrollPct: 0 }
  // The first screen counts as read once it has rendered.
  if (page) requestAnimationFrame(() => page && (page.scrollPct = Math.max(page.scrollPct, scrollPct())))
}

/** Records the page being left: its time and scroll, and any form left half-filled. */
export function endPage() {
  if (!page) return
  const { path } = page
  const durationSec = Math.round(visibleMs() / 1000)
  if (durationSec >= 1) track('page_leave', { path, durationSec, scrollPct: page.scrollPct })
  abandonForms(path)
  page = null
}

function onVisibility() {
  if (!page) return
  if (document.visibilityState === 'hidden') {
    // Sent now, as the tab may never come back; the time so far is counted and the
    // clock restarts if it does.
    const { path, scrollPct: pct } = page
    const durationSec = Math.round(visibleMs() / 1000)
    if (durationSec >= 1) track('page_leave', { path, durationSec, scrollPct: pct })
    // A form is not abandoned yet: on a phone the visitor may be copying a code.
    page.visibleMs = 0
    page.since = 0
    flushNow()
  } else if (!page.since) {
    page.since = Date.now()
  }
}

// The tab or browser is closing: a form still unsent is abandoned.
function onPageHide() {
  if (!page) return
  abandonForms(page.path)
  flushNow()
}

// ---------- Videos ----------
const played = new WeakSet()
const ended = new WeakSet()

function videoProps(video) {
  const src = (video.currentSrc || video.src || '').split(/[?#]/)[0]
  return { videoId: text(src.replace(/^https?:\/\/[^/]+/, ''), 120), kind: 'html5', label: text(video.getAttribute('aria-label') || video.title, 150) }
}

function onPlay(event) {
  const video = event.target
  if (!tracked() || !(video instanceof HTMLVideoElement) || video.hasAttribute('data-tracked') || played.has(video)) return
  played.add(video)
  track('video_play', videoProps(video))
}

function onEnded(event) {
  const video = event.target
  if (!tracked() || !(video instanceof HTMLVideoElement) || video.hasAttribute('data-tracked') || ended.has(video)) return
  ended.add(video)
  track('video_complete', videoProps(video))
}

let installed = false
/** Adds the listeners once per page load. */
export function installSiteTracking() {
  if (installed || typeof window === 'undefined') return
  installed = true
  document.addEventListener('click', onClick, { capture: true, passive: true })
  document.addEventListener('focusin', onFocusIn, true)
  document.addEventListener('submit', onSubmit, true)
  document.addEventListener('visibilitychange', onVisibility)
  addEventListener('pagehide', onPageHide)
  document.addEventListener('play', onPlay, true)
  document.addEventListener('ended', onEnded, true)
  addEventListener('scroll', onScroll, { passive: true })
}
