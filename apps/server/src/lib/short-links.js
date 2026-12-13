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
