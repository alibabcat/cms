/**
 * GET /erp-media/<path>: an ERP image (a course or gathering cover, a mentor photo),
 * fetched from the ERP by this server and handed to the browser. ERP_API_URL is
 * the address the server reaches the ERP at — inside Docker, not one a visitor's
 * browser can open — and it is only known at runtime, so a next.config rewrite
 * (fixed at build time) cannot do this. lib/courses.js erpUrl points here.
 *
 * Images only: anything else the ERP answers is refused, so this is no way into
 * the ERP's API.
 */
export async function GET(request, { params }) {
  const { path } = await params
  const origin = new URL(process.env.ERP_API_URL || 'http://localhost:4600/api').origin
  const url = new URL(path.map(encodeURIComponent).join('/'), `${origin}/`)

  let res
  try {
    res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(10_000) })
  } catch {
    return new Response(null, { status: 502 })
  }
  const type = res.headers.get('content-type') || ''
  if (!res.ok || !type.startsWith('image/')) return new Response(null, { status: res.ok ? 404 : res.status })

  return new Response(res.body, {
    headers: {
      'content-type': type,
      // Covers change rarely; browsers and any CDN in front may keep them an hour.
      'cache-control': 'public, max-age=3600',
    },
  })
}
