import 'server-only'

/**
 * Search indexing is on. A staging or beta server that must stay out of search
 * results sets SITE_NOINDEX=true in its environment: read when a page is served
 * (not inlined at build), so the same image can run in both places.
 * app/robots.js and the root layout's `robots` metadata both follow it; dropping
 * either one alone leaks pages or blocks them.
 */
export function indexingEnabled() {
  return process.env.SITE_NOINDEX !== 'true'
}

export const SITE_URL = (process.env.SITE_URL || 'http://localhost:4630').replace(/\/+$/, '')

export const SITE_NAME = 'موسسه آموزشی کیاوش'

/**
 * The site's description when the admin settings leave «meta description» empty:
 * the root layout's default and the home page's, so neither goes out without one.
 */
export const DEFAULT_DESCRIPTION =
  'آموزش حرفه‌ای فارکس، تحلیل تکنیکال، روانشناسی معامله‌گری و مدیریت سرمایه در موسسه کیاوش'

/** Shown in link previews when a page has no picture of its own. */
export const DEFAULT_OG_IMAGE = '/uploads/kiawosch.png'

/** A site-relative path (/uploads/x.png) as an absolute URL, for JSON-LD. */
export const absoluteUrl = (p) => (p && p.startsWith('/') ? `${SITE_URL}${p}` : p || undefined)

/**
 * The metadata every public page needs: title, description, canonical URL, and
 * Open Graph and Twitter tags for link previews. A page's `openGraph` replaces
 * the root layout's instead of merging with it, so siteName and locale are set
 * here again. `title` may be left out to keep the root layout's default title.
 */
export function pageMetadata({ title, description, path, image, type = 'website', openGraph, siteName = SITE_NAME }) {
  const ogTitle = typeof title === 'object' ? title.absolute : title
  const img = image || DEFAULT_OG_IMAGE
  return {
    ...(title !== undefined && { title }),
    description: description || undefined,
    alternates: { canonical: path },
    openGraph: {
      title: ogTitle || undefined,
      description: description || undefined,
      url: path,
      siteName,
      locale: 'fa_IR',
      type,
      images: [{ url: img, alt: ogTitle || siteName }],
      ...openGraph,
    },
    twitter: {
      card: image ? 'summary_large_image' : 'summary',
      title: ogTitle || undefined,
      description: description || undefined,
      images: [img],
    },
  }
}

/** schema.org BreadcrumbList from [name, path] pairs, starting after «خانه». */
export function breadcrumbJsonLd(items) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: [['خانه', '/'], ...items].map(([name, path], i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name,
      item: `${SITE_URL}${path}`,
    })),
  }
}
