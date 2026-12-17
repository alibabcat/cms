// The links page (website /<slug>, e.g. /kia-links): one page of named links, each with a copy button,
// that people keep as a shortcut on their phone. Kept as one JSON value in the `Setting`
// table under LINKS_PAGE_KEY and edited in /admin/links-page. It is not in the public
// settings: only someone who has the address gets the page (GET /api/settings/links-page/:slug).

export const LINKS_PAGE_KEY = 'linksPage'

export const MAX_LINKS = 100
const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,58}[a-z0-9])?$/

const text = (v, max) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : '')

// The website's own top-level paths (apps/website/src/app and public/): a links page at
// one of them would never be shown, since the site's page is picked first. /p is the
// links page's old home, which now redirects to /<slug>.
export const RESERVED_SLUGS = new Set([
  'about', 'admin', 'api', 'articles', 'assets', 'checkout', 'contact', 'courses', 'dashboard',
  'erp-media', 'fonts', 'gatherings', 'instructors', 'l', 'login', 'logo', 'p', 'payment',
  'questionnaire', 'revalidate', 'test', 'uploads',
])

/** The page's address after the site's /: lower-case letters, digits and dashes; '' when not usable. */
export function cleanPageSlug(value) {
  const slug = String(value ?? '').trim().toLowerCase().replace(/[\s_]+/g, '-')
  return SLUG_RE.test(slug) ? slug : ''
}

/**
 * A link's address as it will be opened: http(s), tel:, mailto:, or a path of this site.
 * A bare host (t.me/x) gets https://. '' when it is none of these.
 */
export function cleanLinkUrl(value) {
  let url = String(value ?? '').trim()
  if (!url) return ''
  if (url.startsWith('/')) return url.startsWith('//') ? '' : url.slice(0, 1000)
  if (/^(tel|mailto):/i.test(url)) return url.slice(0, 300)
  if (!/^[a-z][a-z0-9+.-]*:/i.test(url)) url = `https://${url}`
  try {
    const parsed = new URL(url)
    if (!['http:', 'https:'].includes(parsed.protocol) || !parsed.hostname.includes('.')) return ''
    return url.slice(0, 1000)
  } catch {
    return ''
  }
}

/**
 * `{ value }` cleaned from a stored or submitted value (an object or its JSON), or
 * `{ error }` in Persian for the admin. An empty slug is allowed: the page is then off.
 */
export function cleanLinksPage(input) {
  let raw = input
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw || '{}')
    } catch {
      return { error: 'تنظیمات صفحه لینک‌ها نامعتبر است' }
    }
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) raw = {}

  const typedSlug = String(raw.slug ?? '').trim()
  const slug = cleanPageSlug(typedSlug)
  if (typedSlug && !slug) return { error: 'آدرس صفحه لینک‌ها فقط حروف انگلیسی کوچک، عدد و خط تیره است (مثل kia-links)' }
  if (RESERVED_SLUGS.has(slug)) return { error: `آدرس «${slug}» مال یکی از صفحه‌های سایت است؛ آدرس دیگری انتخاب کنید (مثل kia-links)` }

  const list = Array.isArray(raw.links) ? raw.links : []
  if (list.length > MAX_LINKS) return { error: `صفحه لینک‌ها حداکثر ${MAX_LINKS} لینک دارد` }
  const links = []
  for (const [i, item] of list.entries()) {
    const title = text(item?.title, 120)
    const typedUrl = String(item?.url ?? '').trim()
    if (!title && !typedUrl) continue // an empty row left in the form
    const url = cleanLinkUrl(typedUrl)
    if (!title) return { error: `لینک ${i + 1}: عنوان را بنویسید` }
    if (!url) return { error: `لینک «${title}»: آدرس معتبر نیست (مثل https://t.me/kiawosch)` }
    links.push({ title, url })
  }

  return {
    value: {
      slug,
      title: text(raw.title, 120),
      description: text(raw.description, 300),
      links,
    },
  }
}
