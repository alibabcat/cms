import 'server-only'
import { unstable_cache } from 'next/cache'

/**
 * Courses, entirely from the ERP (`GET /public/courses`): which are on sale, their
 * name, price, dates and instructors, and the whole course page in `website` (the
 * product's website content, edited in the ERP's product form, step «وب‌سایت»).
 * «ثبت‌نام» (`buyUrl`) opens this site's checkout, which takes the chosen plan's
 * بیعانه and reports it to the ERP (server services/erp.js).
 *
 * `website` arrives as plain text (erp-api catalog/website-content.ts) and is
 * rendered as text, never as HTML.
 */
const ERP_API_URL = (process.env.ERP_API_URL || 'http://localhost:4600/api').replace(/\/+$/, '')

/**
 * DEMO_MODE=true: this site is a demo, and the ERP also lists to it the products
 * marked «فقط در سایت دمو» (websiteContent.demo), which no other site sees. The
 * server (services/erp.js) reads the same variable, so checkout finds them too.
 * Read at runtime.
 */
export const DEMO_MODE = process.env.DEMO_MODE === 'true'

/** Tag of the cached ERP list; POST /revalidate (app/revalidate/route.js) drops it. */
export const ERP_COURSES_TAG = 'erp-courses'

async function loadErpCourses(url, demo) {
  const res = await fetch(`${url}/public/courses${demo ? '?demo=1' : ''}`, { cache: 'no-store', signal: AbortSignal.timeout(8000) })
  if (!res.ok) throw new Error(`ERP answered ${res.status}`)
  const data = (await res.json())?.data
  if (!Array.isArray(data)) throw new Error('ERP answered without a course list')
  return data
}

// Next's data cache, keyed by the arguments too, so switching DEMO_MODE never serves
// the other mode's list: refreshed every minute, or at once by POST /revalidate. A failed
// refresh is not cached, so while the ERP is down the last list it answered stays.
const cachedErpCourses = unstable_cache(loadErpCourses, [ERP_COURSES_TAG], { revalidate: 60, tags: [ERP_COURSES_TAG] })

/** The ERP's list; none when the ERP has never answered since the cache was empty. */
export async function fetchErpCourses({ url = ERP_API_URL } = {}) {
  try {
    return await cachedErpCourses(url, DEMO_MODE)
  } catch (err) {
    // No courses rather than an error page; the next visit asks the ERP again.
    console.error(`[courses] ERP unavailable (${err.message}) and nothing cached; listing no courses`)
    return []
  }
}

/**
 * An ERP image as the browser should load it: through this site (app/erp-media),
 * since ERP_API_URL is the server's address for the ERP, not a public one. A full
 * URL on another host stays as it is.
 */
function erpUrl(path) {
  if (!path) return ''
  try {
    const erpOrigin = new URL(ERP_API_URL).origin
    const url = new URL(path, `${erpOrigin}/`)
    return url.origin === erpOrigin ? `/erp-media${url.pathname}` : url.toString()
  } catch {
    return ''
  }
}

/** Paragraphs of the intro: separated by a blank line. */
function paragraphs(text) {
  return String(text || '').split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean)
}

/**
 * A course's or gathering's address on the site, from the ERP: its `website.slug`, else
 * its code, lower-cased. Only Latin letters, digits and single hyphens pass: a
 * Persian (or any other) slug from the ERP is refused, and an item with neither a
 * valid slug nor a valid code gets null and is left off the site. The same rule is
 * in apps/server/src/lib/catalogue.js (erpSlug); keep the two in step.
 */
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
export function erpSlug(product) {
  for (const v of [product?.website?.slug, product?.code]) {
    const s = String(v ?? '').trim().toLowerCase()
    if (SLUG_RE.test(s)) return s
  }
  return null
}

/**
 * One ERP product in the shape the cards and course page read. The sales end date
 * comes from the product; everything on the page from `website`, which also
 * closes registration by hand (`closed`) or features the course.
 */
export function toCourse(product, now = Date.now()) {
  const website = product.website || {}
  const excerpt = website.excerpt || product.description || ''
  const salesEnded = Boolean(product.salesEndDate && Date.parse(product.salesEndDate) <= now)
  const deposit = Number(product.deposit) > 0 ? Math.round(Number(product.deposit)) : null
  return {
    id: product.id,
    // 'educational' or 'non_educational'; the courses page lists them in two sections.
    type: product.type === 'non_educational' ? 'non_educational' : 'educational',
    slug: erpSlug(product),
    title: product.name,
    excerpt,
    description: product.description || '',
    intro: paragraphs(website.intro),
    image: erpUrl(product.imageUrl),
    // When a بیعانه (deposit) is defined in the ERP, show it as the website price
    // (a pre-registration shows its fixed preRegistrationAmount, below, instead).
    deposit,
    price: deposit ?? 0,
    level: website.level || '',
    duration: website.duration || '',
    featured: website.featured === true,
    // Still listed once closed, with the reason: by hand in the ERP, or by date.
    soldOut: website.closed === true || salesEnded,
    closedLabel: website.closed === true ? 'ثبت‌نام بسته شده' : 'زمان ثبت‌نام گذشته',
    // A pre-registration sells a fixed deposit and a consultation day, never plans: the card,
    // page and checkout show this amount instead of «ثبت‌نام».
    preRegistration: product.preRegistration === true && Number(product.preRegistrationAmount) > 0,
    preRegistrationAmount: product.preRegistration === true ? Number(product.preRegistrationAmount) || 0 : 0,
    buyUrl: `/checkout?course=${encodeURIComponent(product.id)}`,
    details: {
      tagline: website.tagline || product.description || excerpt,
      courseType: website.courseType || '',
      accessType: website.accessType || '',
      certificate: website.certificate || '',
      rating: website.stats?.rating || '',
      reviewsCount: website.stats?.reviewsCount || 0,
      studentsCount: website.stats?.studentsCount || '',
      outcomes: website.outcomes || [],
      prerequisites: website.prerequisites || [],
      targetAudience: website.targetAudience || [],
      chapters: website.chapters || [],
      faqs: website.faqs || [],
      // Sessions and services shown as headings on the home banner and course
      // page; a course without one falls back to its learning outcomes.
      package: website.package || null,
    },
  }
}

/**
 * `sort: 'oldest'` keeps the ERP's order (oldest first); otherwise newest first.
 * `type`: only 'educational' or only 'non_educational'; both when omitted.
 */
export async function getCourses({ featured, type, sort, limit } = {}) {
  // Hidden courses are already left out by the ERP; a دورهمی (event type meetup) is not a course.
  let list = (await fetchErpCourses()).filter((p) => p.eventType !== 'meetup').map((p) => toCourse(p)).filter((c) => c.slug)
  if (type) list = list.filter((c) => c.type === type)
  if (featured) list = list.filter((c) => c.featured)
  if (sort !== 'oldest') list = list.reverse()
  return limit ? list.slice(0, limit) : list
}

export async function getCourseBySlug(slug) {
  return (await getCourses()).find((c) => c.slug === slug) || null
}

/**
 * The course the site's main calls to action point at (hero, header, home
 * banner, about page): the newest featured one still on sale.
 */
export async function getFeaturedCourse() {
  return (await getCourses({ featured: true })).find((c) => !c.soldOut) || null
}

// ---------- Gatherings (دورهمی) defined in the ERP ----------

/**
 * An ERP date (midnight, Tehran) and an "HH:MM" start time as one ISO instant.
 * shortcut: assumes Tehran is +03:30 all year (Iran dropped DST in 2022); revisit if it returns.
 */
function tehranInstant(date, time) {
  if (!date) return null
  const day = new Date(Date.parse(date) + 3.5 * 3600_000).toISOString().slice(0, 10)
  const at = new Date(`${day}T${/^\d{2}:\d{2}$/.test(time || '') ? time : '00:00'}:00+03:30`)
  return Number.isNaN(at.getTime()) ? null : at.toISOString()
}

/**
 * An ERP gathering (event type meetup, page in `website.gathering`) in the shape
 * lib/events.js gives events.json's, so the same cards, page and checkout show it.
 * Plain text only: `content` (HTML) stays empty, the intro comes as `paragraphs`.
 */
export function toGathering(product) {
  const w = product.website || {}
  const g = w.gathering || {}
  const startsAt = tehranInstant(product.startDate, product.startTime)
  return {
    id: product.id,
    slug: erpSlug(product),
    title: product.name,
    excerpt: w.excerpt || product.description || '',
    tagline: w.tagline || '',
    description: '',
    paragraphs: paragraphs(w.intro),
    content: '',
    image: erpUrl(product.imageUrl),
    price: Math.round(Number(product.totalAmount) || 0),
    oldPrice: w.compareAt || null,
    startsAt,
    endsAt: product.endDate && product.endTime ? tehranInstant(product.endDate, product.endTime) : null,
    timeLabel: g.timeLabel || '',
    // No start time in the ERP: startsAt is midnight only for deadlines, never shown as «ساعت ۰۰:۰۰».
    noTime: !/^\d{2}:\d{2}$/.test(product.startTime || ''),
    closesAt: product.salesEndDate || startsAt,
    city: g.city || '',
    featured: w.featured === true,
    published: true,
    soldOut: w.closed === true,
    soldOutAt: null,
    newcomersOnly: g.newcomersOnly === true,
    details: {
      goals: g.goals || [],
      program: g.program || [],
      audience: w.targetAudience || [],
      audienceNote: g.audienceNote || '',
      comparison: g.comparison || [],
      value: g.value || '',
      disclaimer: g.disclaimer || '',
      faqs: w.faqs || [],
    },
  }
}

/** The ERP's gatherings, soonest first (undated last). */
export async function getAllEvents() {
  const at = (e) => (e.startsAt ? Date.parse(e.startsAt) : Infinity)
  return (await fetchErpCourses()).filter((p) => p.eventType === 'meetup').map(toGathering).filter((e) => e.slug).sort((a, b) => at(a) - at(b))
}

export async function getEventBySlugAll(slug) {
  return (await getAllEvents()).find((e) => e.slug === slug) || null
}
