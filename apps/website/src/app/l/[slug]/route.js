// A short link, kiawosch.co/l/<slug> (made in /admin/links): the server counts the click
// and says where it goes, and the visitor is sent there with the link's UTM tags, which
// the landing page then records like any campaign link.
//
// 302, not 301: browsers keep a 301 for good, and a link's target may be changed later.
// The Location is relative for a page of this site, so it works on whatever host the
// link was opened. An unknown or switched-off link goes to the home page.

const API_ORIGIN = process.env.API_ORIGIN || 'http://localhost:4635'

function redirect(location) {
  return new Response(null, { status: 302, headers: { Location: location, 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } })
}

export async function GET(request, { params }) {
  const { slug } = await params
  const forward = {}
  for (const name of ['user-agent', 'referer', 'x-forwarded-for', 'accept-language']) {
    const value = request.headers.get(name)
    if (value) forward[name] = value
  }
  try {
    const res = await fetch(`${API_ORIGIN}/api/links/go/${encodeURIComponent(slug)}`, { headers: forward, cache: 'no-store', signal: AbortSignal.timeout(5000) })
    if (res.ok) {
      const { url } = await res.json()
      if (typeof url === 'string' && (/^https?:\/\//.test(url) || (url.startsWith('/') && !url.startsWith('//')))) return redirect(url)
    }
  } catch (e) {
    console.error('[short link] lookup failed:', e.message)
  }
  return redirect('/')
}
