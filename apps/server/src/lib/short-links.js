// Short links (routes/links.js): what a slug and a destination may be, and the address a
// link redirects to with its UTM tags.

import { randomInt } from 'node:crypto'
import { normalizeUtmDate } from './utm.js'

export const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/
// No 0/o, 1/l/i: a slug read aloud or off a poster is typed right.
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'
// Paths a slug would make confusing to say ("the admin link").
const RESERVED = new Set(['admin', 'api', 'login', 'new', 'edit', 'uploads'])

export function randomSlug(length = 6) {
  let slug = ''
  for (let i = 0; i < length; i++) slug += ALPHABET[randomInt(ALPHABET.length)]
  return slug
}

export const MAX_TAGS = 10
export const MAX_TAG_LENGTH = 30

/**
 * Tags as typed (an array, or one string split on commas): trimmed, inner spaces
 * collapsed, the same tag in another case kept once, at most MAX_TAGS of them.
 */
export function cleanTags(value) {
  const raw = Array.isArray(value) ? value : String(value ?? '').split(/[,،]/)
  const seen = new Map()
  for (const item of raw) {
    const tag = String(item ?? '').trim().replace(/\s+/g, ' ').slice(0, MAX_TAG_LENGTH)
    if (tag && !seen.has(tag.toLowerCase())) seen.set(tag.toLowerCase(), tag)
  }
  return [...seen.values()].slice(0, MAX_TAGS)
}

/** A slug as typed, lower-cased with spaces as dashes, or '' when it cannot be one. */
export function cleanSlug(value) {
  const slug = String(value ?? '').trim().toLowerCase().replace(/[\s_]+/g, '-')
  return SLUG_RE.test(slug) && !RESERVED.has(slug) ? slug : ''
}

// A bare address someone typed for another website: t.me/kiawosch, www.example.com/x.
const BARE_HOST_RE = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}(?::\d+)?(?:[/?#]|$)/i

/**
 * A site path (/questionnaire?x=1) or another website's http(s) address, or '' when it is
 * neither. An address typed without its scheme (t.me/kiawosch) is taken as https.
 */
export function cleanTarget(value) {
  let raw = String(value ?? '').trim()
  if (!raw || raw.length > 2000) return ''
  if (raw.startsWith('/') && !raw.startsWith('//')) return raw
  if (!/^[a-z][a-z0-9+.-]*:/i.test(raw) && BARE_HOST_RE.test(raw)) raw = `https://${raw}`
  try {
    const url = new URL(raw)
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.hostname.includes('.') ? url.toString() : ''
  } catch {
    return ''
  }
}

/** Whether the link leaves this site, and for where: '' for a page of the site. */
export const externalHost = (targetUrl) => (targetUrl.startsWith('/') ? '' : new URL(targetUrl).hostname.replace(/^www\./, ''))

const UTM_FIELDS = [
  ['utmSource', 'utm_source', 100],
  ['utmMedium', 'utm_medium', 100],
  ['utmCampaign', 'utm_campaign', 150],
  ['utmTerm', 'utm_term', 150],
  ['utmContent', 'utm_content', 150],
  ['utmDate', 'utm_date', 40],
]

/**
 * The fields of a link from the admin form, or { error }. `creating` also reads the
 * slug (a new random one when blank); an existing link's slug is never changed.
 */
export function cleanLinkInput(body = {}, { creating = false } = {}) {
  const data = {}
  if (creating || body.targetUrl !== undefined) {
    const targetUrl = cleanTarget(body.targetUrl)
    if (!targetUrl) return { error: 'مقصد باید آدرسی از سایت (مثل /questionnaire) یا یک لینک کامل با http یا https باشد' }
    data.targetUrl = targetUrl
  }
  if (creating) {
    const typed = String(body.slug ?? '').trim()
    if (typed && !cleanSlug(typed)) return { error: 'کد لینک فقط حروف کوچک انگلیسی، عدد و خط تیره، بین ۱ تا ۴۰ نویسه' }
    data.slug = typed ? cleanSlug(typed) : ''
  }
  if (body.title !== undefined) data.title = String(body.title ?? '').trim().slice(0, 200)
  for (const [key, , max] of UTM_FIELDS) {
    if (body[key] === undefined) continue
    const value = String(body[key] ?? '').trim()
    data[key] = key === 'utmDate' ? normalizeUtmDate(value) : key === 'utmSource' || key === 'utmMedium' ? value.toLowerCase().slice(0, max) : value.slice(0, max)
  }
  if (body.tags !== undefined) data.tags = cleanTags(body.tags)
  if (body.active !== undefined) data.active = Boolean(body.active)
  if (body.addUtm !== undefined) data.addUtm = Boolean(body.addUtm)
  return { data }
}

/**
 * Where the link sends a visitor: its target with the link's UTM tags, replacing any the
 * target already had (none when `addUtm` is off). A site path stays a path (/questionnaire?utm_source=…), so it
 * resolves on whichever domain the short link was opened.
 */
export function destination(link) {
  const local = link.targetUrl.startsWith('/')
  const url = new URL(link.targetUrl, 'http://site.invalid')
  if (link.addUtm !== false) for (const [key, param] of UTM_FIELDS) if (link[key]) url.searchParams.set(param, link[key])
  // A page of this site also learns which link it was: the browser keeps utm_link with
  // the campaign (website lib/attribution.js), so the visit, its forms and its orders are
  // reported per link and per title (/admin/reports?tab=links). Another website gets nothing extra.
  if (local && link.slug) url.searchParams.set('utm_link', link.slug)
  return local ? `${url.pathname}${url.search}${url.hash}` : url.toString()
}

// Link previews (Telegram, WhatsApp, Instagram, search engines) fetch a link without a
// person behind it: they are redirected but not counted.
const BOT_RE = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|telegram|discord|skype|embedly|vkshare|headless|curl|wget|python-requests|axios|node-fetch|go-http-client|okhttp/i
export const isBot = (ua) => !ua || BOT_RE.test(ua)

export function deviceOf(ua = '') {
  if (/ipad|tablet|(android(?!.*mobile))/i.test(ua)) return 'tablet'
  if (/mobi|iphone|android/i.test(ua)) return 'mobile'
  return 'desktop'
}

/** The referring site's host (instagram.com), '' for none or this site itself. */
export function referrerHost(value, siteUrl = '') {
  try {
    const host = new URL(String(value)).hostname.replace(/^www\./, '').toLowerCase()
    const own = siteUrl ? new URL(siteUrl).hostname.replace(/^www\./, '').toLowerCase() : ''
    return host && host !== own ? host.slice(0, 120) : ''
  } catch {
    return ''
  }
}

/** Every day of the range, a day without clicks as 0, so the chart has no gaps. */
/** The display name of a link's title group: its trimmed title; '' for a link with none. */
export const titleKey = (link) => String(link.title || '').trim().replace(/\s+/g, ' ')

/**
 * The short-link report's rows (routes/links.js GET /admin/report): one per link and one
 * per title, from grouped counts.
 * `clicks`: { linkId, clicks }. `visits` and `titleVisits`: { key, visitors, views,
 * submitters, forms }, keyed by slug and by title (unique visitors are counted in SQL
 * per title, since one person may come through two links of it). `orders`: { slug, paid,
 * revenue }, credited to the last short link the buyer came through.
 */
export function linkReportRows({ links, clicks, visits, titleVisits, orders, questionnaires = [] }) {
  const clickBy = new Map(clicks.map((c) => [c.linkId, c.clicks]))
  const visitBy = new Map(visits.map((v) => [v.key, v]))
  const titleVisitBy = new Map(titleVisits.map((v) => [v.key, v]))
  const orderBy = new Map(orders.map((o) => [o.slug, o]))
  const questionnaireBy = new Map(questionnaires.map((q) => [q.slug, q]))
  const counts = (v = {}) => ({ visitors: v.visitors || 0, views: v.views || 0, submitters: v.submitters || 0, forms: v.forms || 0 })

  const byLink = links.map((l) => ({
    id: l.id,
    slug: l.slug,
    title: titleKey(l),
    targetUrl: l.targetUrl,
    external: !l.targetUrl.startsWith('/'),
    active: l.active,
    campaign: l.utmCampaign,
    source: l.utmSource,
    clicks: clickBy.get(l.id) || 0,
    ...counts(visitBy.get(l.slug)),
    paid: orderBy.get(l.slug)?.paid || 0,
    revenue: Number(orderBy.get(l.slug)?.revenue || 0),
    qStarted: questionnaireBy.get(l.slug)?.started || 0,
    qCompleted: questionnaireBy.get(l.slug)?.completed || 0,
    qPeople: questionnaireBy.get(l.slug)?.people || 0,
  }))

  const groups = new Map()
  for (const row of byLink) {
    const g = groups.get(row.title) || { title: row.title, links: 0, clicks: 0, paid: 0, revenue: 0, qStarted: 0, qCompleted: 0, qPeople: 0, ...counts(titleVisitBy.get(row.title)) }
    g.links += 1
    g.qStarted += row.qStarted
    g.qCompleted += row.qCompleted
    g.qPeople += row.qPeople
    g.clicks += row.clicks
    g.paid += row.paid
    g.revenue += row.revenue
    groups.set(row.title, g)
  }
  const busiest = (a, b) => b.clicks - a.clicks || b.visitors - a.visitors || b.revenue - a.revenue
  return { byLink: byLink.sort(busiest), byTitle: [...groups.values()].sort(busiest) }
}

/** Every ISO day from `from` up to, not including, `to` (reportRange), with its counts or 0. */
export function rangeDays(from, to, rows, keys) {
  const by = new Map(rows.map((r) => [r.day, r]))
  const out = []
  for (let t = from.getTime(); t < to.getTime(); t += 86400000) {
    const day = new Date(t).toISOString().slice(0, 10)
    out.push({ day, ...Object.fromEntries(keys.map((k) => [k, by.get(day)?.[k] || 0])) })
  }
  return out
}

export function fillDays(rows, days, now = new Date()) {
  const by = new Map(rows.map((r) => [r.day, r.clicks]))
  const out = []
  const today = new Date(now.getTime() + 3.5 * 3600000)
  for (let i = days - 1; i >= 0; i--) {
    const day = new Date(today.getTime() - i * 86400000).toISOString().slice(0, 10)
    out.push({ day, clicks: by.get(day) || 0 })
  }
  return out
}
