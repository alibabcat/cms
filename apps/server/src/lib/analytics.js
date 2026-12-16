// «الان وقتشه» analytics (BI, SV-10, CRM-03..05 on the site's side): which events the
// browser may send, how they are cleaned, and the report built from them.
//
// Nothing personal is recorded: a random visitor id the browser keeps, the page, the
// device class and the campaign it came from. Every visitor is recorded, whatever the
// browser's Do-Not-Track or Global Privacy Control setting.

import { normalizeUtmDate } from './utm.js'
import { cleanSlug } from './short-links.js'

/** The funnel, in order, then the other interactions. */
export const FUNNEL = ['course_view', 'picker_view', 'card_select', 'profile_view', 'instructor_choose', 'checkout_view']
export const EVENT_NAMES = [
  ...FUNNEL,
  'video_play', 'video_complete', 'compare_add', 'favorite_add', 'consult_request',
  // Site-wide, from components/AttributionCapture.jsx and lib/site-tracking.js.
  'page_view', 'page_leave', 'click', 'form_start', 'form_submit', 'form_abandon',
]

/** What a click was on (lib/site-tracking.js on the site decides). */
export const CLICK_KINDS = ['internal', 'outbound', 'tel', 'whatsapp', 'telegram', 'instagram', 'email', 'download', 'button']

export const EVENT_LABEL = {
  course_view: 'بازدید صفحه دوره',
  picker_view: 'ورود به بخش انتخاب مدرس',
  card_select: 'انتخاب کارت مدرس',
  profile_view: 'بازدید پروفایل مدرس',
  instructor_choose: 'انتخاب مدرس (پیش از ثبت‌نام)',
  checkout_view: 'ورود به فرم ثبت‌نام',
  video_play: 'شروع پخش ویدئو',
  video_complete: 'پایان پخش ویدئو',
  compare_add: 'افزودن به مقایسه',
  favorite_add: 'افزودن به علاقه‌مندی',
  consult_request: 'درخواست مشاوره',
  page_view: 'بازدید صفحه',
  page_leave: 'خروج از صفحه',
  click: 'کلیک',
  form_start: 'شروع فرم',
  form_submit: 'ارسال فرم',
  form_abandon: 'رها کردن فرم',
}

export const DEVICES = ['mobile', 'tablet', 'desktop']
export const MAX_EVENTS_PER_REQUEST = 25

const VISITOR_RE = /^[A-Za-z0-9_-]{8,64}$/
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const bound = (v, max) => (Number.isFinite(Number(v)) ? Math.min(max, Math.max(0, Math.round(Number(v)))) : 0)
const clip = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

/**
 * A page as the report shows it: decoded (a Persian slug arrives percent-encoded), with
 * no query string and no trailing slash; '' for anything that is not a site path.
 */
export function cleanPath(value) {
  if (typeof value !== 'string') return ''
  let path = value.split(/[?#]/)[0].trim()
  try {
    path = decodeURI(path)
  } catch {}
  if (!path.startsWith('/') || path.startsWith('//')) return ''
  if (path.length > 1) path = path.replace(/\/+$/, '')
  return path.slice(0, 300)
}

/**
 * A request from the browser as rows to store, or { error }. Unknown event names and
 * malformed fields are dropped rather than failing the batch.
 */
export function cleanEvents(body = {}) {
  const visitorId = clip(body.visitorId, 64)
  if (!VISITOR_RE.test(visitorId)) return { error: 'invalid visitor' }
  const events = Array.isArray(body.events) ? body.events.slice(0, MAX_EVENTS_PER_REQUEST) : []
  const device = DEVICES.includes(body.device) ? body.device : ''
  const utm = body.utm && typeof body.utm === 'object' ? body.utm : {}
  const shared = {
    visitorId,
    device,
    source: clip(utm.source, 100).toLowerCase(),
    medium: clip(utm.medium, 100).toLowerCase(),
    campaign: clip(utm.campaign, 150),
    term: clip(utm.term, 150),
    content: clip(utm.content, 150),
    utmDate: normalizeUtmDate(utm.date),
    shortLink: cleanSlug(clip(utm.link, 60)),
  }
  const rows = []
  for (const e of events) {
    if (!e || !EVENT_NAMES.includes(e.name)) continue
    const instructor = clip(e.instructor, 80).toLowerCase()
    const path = cleanPath(e.path)
    const kind = clip(e.kind, 60)
    rows.push({
      ...shared,
      name: e.name,
      courseId: clip(String(e.courseId ?? ''), 64),
      instructor: SLUG_RE.test(instructor) ? instructor : '',
      videoId: clip(String(e.videoId ?? ''), 120),
      path,
      kind: e.name === 'click' ? (CLICK_KINDS.includes(kind) ? kind : 'button') : kind,
      label: clip(e.label, 150).replace(/\s+/g, ' '),
      target: clip(e.target, 300),
      // A tab left open for a day is not a day of reading: capped at 2 hours.
      durationSec: e.name === 'page_leave' ? bound(e.durationSec, 7200) : 0,
      scrollPct: e.name === 'page_leave' ? bound(e.scrollPct, 100) : 0,
    })
  }
  return { rows }
}

/**
 * A per-IP budget of events, so one script cannot flood the table. In memory: a restart
 * resets it, which is fine for a guard like this.
 */
export function makeLimiter({ max = 2000, windowMs = 10 * 60 * 1000, now = () => Date.now() } = {}) {
  const seen = new Map()
  return function allow(key, count) {
    const t = now()
    let entry = seen.get(key)
    if (!entry || t > entry.until) entry = { used: 0, until: t + windowMs }
    if (entry.used + count > max) {
      seen.set(key, entry)
      return false
    }
    entry.used += count
    seen.set(key, entry)
    if (seen.size > 50_000) for (const [k, v] of seen) if (t > v.until) seen.delete(k)
    return true
  }
}

/** `from`/`to` (YYYY-MM-DD, both days included) as a half-open range; the last 30 days by default. */
export function reportRange(q = {}, now = new Date()) {
  const day = 24 * 3600 * 1000
  const parse = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) ? new Date(`${v}T00:00:00Z`) : null)
  const to = parse(q.to) ? new Date(parse(q.to).getTime() + day) : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) + day)
  const from = parse(q.from) || new Date(to.getTime() - 30 * day)
  return from < to ? { from, to } : { from: to, to: from }
}

/** a / b as a percentage with one decimal, or null when b is 0. */
export const rate = (a, b) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null)

/**
 * The per-teacher rows of the report from grouped counts. `groups` are rows of
 * { name, instructor, events, visitors }, as GROUP BY name, instructor returns them.
 * The profile → choice rate (BI-09) divides visitors who chose by visitors who viewed
 * the profile, both counted in the same range.
 */
export function instructorRows(groups, instructors = []) {
  const by = new Map()
  const row = (slug) => {
    if (!by.has(slug)) by.set(slug, { slug, name: '', counts: {} })
    return by.get(slug)
  }
  for (const i of instructors) row(i.slug).name = i.name
  for (const g of groups) {
    if (!g.instructor) continue
    row(g.instructor).counts[g.name] = { events: Number(g.events) || 0, visitors: Number(g.visitors) || 0 }
  }
  return [...by.values()].map((r) => {
    const v = (n) => r.counts[n]?.visitors || 0
    const e = (n) => r.counts[n]?.events || 0
    return {
      slug: r.slug,
      name: r.name || r.slug,
      cardSelects: v('card_select'),
      profileViews: v('profile_view'),
      videoPlays: e('video_play'),
      videoCompletes: e('video_complete'),
      compareAdds: v('compare_add'),
      favoriteAdds: v('favorite_add'),
      chosen: v('instructor_choose'),
      checkout: v('checkout_view'),
      consults: e('consult_request'),
      profileToChoice: rate(v('instructor_choose'), v('profile_view')),
      choiceToCheckout: rate(v('checkout_view'), v('instructor_choose')),
    }
  })
}

/** Paid orders and revenue summed per campaign, per utm_date, per source and per campaign x date. */
export function orderSums(rows) {
  const sums = { byCampaign: new Map(), byUtmDate: new Map(), bySource: new Map(), byCampaignDate: new Map() }
  const add = (map, key, r) => {
    const s = map.get(key) || { paidOrders: 0, revenue: 0 }
    s.paidOrders += Number(r.paid) || 0
    s.revenue += Number(r.revenue) || 0
    map.set(key, s)
  }
  for (const r of rows) {
    add(sums.byCampaign, r.campaign, r)
    add(sums.byUtmDate, r.utmDate, r)
    add(sums.bySource, `${r.source}|${r.medium}`, r)
    add(sums.byCampaignDate, `${r.campaign}|${r.utmDate}`, r)
  }
  return sums
}

/**
 * Report rows with their paid orders and revenue; a campaign that sold in the range
 * but had no page views in it is added, so no payment goes missing from the table.
 */
export function withSales(rows, sums, keyOf, blank, keep = () => true) {
  const out = rows.map((r) => ({ ...r, paidOrders: sums.get(keyOf(r))?.paidOrders || 0, revenue: sums.get(keyOf(r))?.revenue || 0 }))
  const seen = new Set(rows.map(keyOf))
  for (const [key, s] of sums) if (!seen.has(key) && keep(key)) out.push({ ...blank(key), ...s })
  return out
}

/** Form events as one row per form and page: visitors who started, sent and left it half-filled. */
export function formRows(rows) {
  const by = new Map()
  for (const r of rows) {
    const key = `${r.form}|${r.path}`
    const row = by.get(key) || { form: r.form, path: r.path, started: 0, submitted: 0, abandoned: 0 }
    if (r.name === 'form_start') row.started += r.visitors
    if (r.name === 'form_submit') row.submitted += r.visitors
    if (r.name === 'form_abandon') row.abandoned += r.visitors
    by.set(key, row)
  }
  return [...by.values()].sort((a, b) => b.started - a.started || b.submitted - a.submitted)
}
