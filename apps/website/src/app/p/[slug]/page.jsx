import { notFound } from 'next/navigation'
import { serverGet } from '@/lib/server-api'
import LinksPageView from '@/components/LinksPageView.jsx'

// The links page (/admin/settings → «صفحه لینک‌ها»; server lib/links-page.js): one page of
// named links with copy buttons, kept as a shortcut on people's phones. Outside the (site)
// group on purpose: no header or footer, just the list. Anyone with the address may open
// it; search engines are told to stay away (here, X-Robots-Tag in next.config.mjs, and it
// is in no sitemap).

// Read on every visit, so a change in the panel shows at once.
const getPage = (slug) => serverGet(`/settings/links-page/${encodeURIComponent(slug)}`, { revalidate: 0 })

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
    manifest: `/p/${slug}/manifest.webmanifest`,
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
