import { notFound } from 'next/navigation'
import { serverGet } from '@/lib/server-api'
import LinksPageView from '@/components/LinksPageView.jsx'

// The links page (/admin/links-page «صفحه لینک‌ها»; server lib/links-page.js): one page of
// named links with copy buttons, kept as a shortcut on people's phones, at /<address>
// (e.g. /kia-links). Every other page of the site is a static route, which Next.js picks
// before this one, so it only sees addresses nothing else serves; any but the saved one
// is a 404. Outside the (site) group on purpose: no header or footer, just the list.
// Anyone with the address may open it; search engines are told to stay away (noindex
// below, and it is in no sitemap).

const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,58}[a-z0-9])?$/

// Read on every visit, so a change in the panel shows at once. An address that cannot be
// a links page (wp-login.php, …) is a 404 without asking the API.
const getPage = (slug) =>
  SLUG_RE.test(slug) ? serverGet(`/settings/links-page/${encodeURIComponent(slug)}`, { revalidate: 0 }) : null

export async function generateMetadata({ params }) {
  const { slug } = await params
  const page = await getPage(slug)
  const robots = { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } }
  if (!page) return { robots }
  const title = page.title || 'لینک‌ها'
  return {
    title: { absolute: title },
    description: page.description || undefined,
    robots,
    // Added to a phone's home screen, it opens as its own app on this page.
    manifest: `/${slug}/manifest.webmanifest`,
    appleWebApp: { capable: true, title, statusBarStyle: 'default' },
    icons: { apple: '/icon.png' },
  }
}

export const viewport = { themeColor: '#07543a' }

export default async function Page({ params }) {
  const { slug } = await params
  const page = await getPage(slug)
  if (!page) notFound()
  return <LinksPageView title={page.title || 'لینک‌ها'} description={page.description} links={page.links} />
}
