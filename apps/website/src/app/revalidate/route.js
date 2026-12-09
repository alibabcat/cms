import { timingSafeEqual } from 'node:crypto'
import { revalidateTag } from 'next/cache'
import { ERP_COURSES_TAG } from '@/lib/courses.js'

/**
 * POST /revalidate with `Authorization: Bearer <REVALIDATE_SECRET>`: the ERP calls it
 * after a product is saved, so the site's next page view asks the ERP again.
 */
export async function POST(request) {
  const secret = process.env.REVALIDATE_SECRET
  if (!secret) return Response.json({ error: 'REVALIDATE_SECRET is not set' }, { status: 503 })
  const given = Buffer.from(request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') || '')
  const wanted = Buffer.from(secret)
  if (given.length !== wanted.length || !timingSafeEqual(given, wanted)) {
    return Response.json({ error: 'unauthorized' }, { status: 401 })
  }
  // expire: 0 drops the list now, so the next visitor gets the ERP's new one, not the old one once more.
  revalidateTag(ERP_COURSES_TAG, { expire: 0 })
  return Response.json({ revalidated: true })
}
