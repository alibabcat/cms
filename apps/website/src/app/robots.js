import { indexingEnabled, SITE_URL } from '@/lib/seo.js'

// Read on each request, so SITE_NOINDEX set at runtime takes effect (a robots.js is
// otherwise built once, at `next build`).
export const dynamic = 'force-dynamic'

// Crawling is open except the admin panel, the API and the account and payment
// flows (those pages also carry their own noindex). A server with SITE_NOINDEX=true
// blocks everything, together with the root layout's noindex (lib/seo.js).
export default function robots() {
  if (!indexingEnabled()) return { rules: { userAgent: '*', disallow: '/' } }
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/admin', '/api/', '/l/', '/checkout', '/payment', '/dashboard', '/login', '/test'],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  }
}
