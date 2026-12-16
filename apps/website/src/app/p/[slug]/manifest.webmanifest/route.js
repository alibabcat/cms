// The links page's web app manifest: what a phone uses when the page is added to its
// home screen (name, icon, and opening on this page without the browser's bars).

const API_ORIGIN = process.env.API_ORIGIN || 'http://localhost:4635'

export async function GET(request, { params }) {
  const { slug } = await params
  let page = null
  try {
    const res = await fetch(`${API_ORIGIN}/api/settings/links-page/${encodeURIComponent(slug)}`, { cache: 'no-store', signal: AbortSignal.timeout(5000) })
    if (res.ok) page = await res.json()
  } catch {}
  if (!page) return new Response('Not found', { status: 404 })
  const name = page.title || 'لینک‌ها'
  const start = `/p/${slug}`
  return Response.json(
    {
      name,
      short_name: name.slice(0, 24),
      description: page.description || undefined,
      lang: 'fa',
      dir: 'rtl',
      id: start,
      start_url: start,
      scope: start,
      display: 'standalone',
      background_color: '#faf9f5',
      theme_color: '#07543a',
      icons: [{ src: '/icon.png', sizes: '256x256', type: 'image/png', purpose: 'any' }],
    },
    { headers: { 'Content-Type': 'application/manifest+json', 'Cache-Control': 'no-cache', 'X-Robots-Tag': 'noindex' } },
  )
}
