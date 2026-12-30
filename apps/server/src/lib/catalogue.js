import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { erpAsset, erpGatheringProducts } from '../services/erp.js'

const here = dirname(fileURLToPath(import.meta.url))

/**
 * The catalogues are static files, not database tables — there is no `Course`
 * or `Event` model and no endpoint that lists them. The client renders them
 * straight from `apps/website/src/data/*.json`; the server reads the same files
 * so that order prices stay authoritative (never trust the amount the browser
 * posts).
 *
 * Each file has to be reachable from two different layouts:
 *   - `npm run dev` on the host, where both apps sit side by side in the repo;
 *   - the api image, whose build context is the repo root purely so the
 *     Dockerfile can copy the client's JSON in next to this module.
 * `COURSES_FILE` / `EVENTS_FILE` override both.
 */
function load(name, override) {
  const candidates = [
    override,
    resolve(here, `../data/${name}`),
    resolve(here, `../../../website/src/data/${name}`),
  ].filter(Boolean)

  for (const path of candidates) {
    try {
      return JSON.parse(readFileSync(path, 'utf8'))
    } catch (err) {
      if (err.code !== 'ENOENT') throw err
    }
  }
  throw new Error(`${name} not found; looked in:\n  ${candidates.join('\n  ')}`)
}

function loadCapacities(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch (err) {
    if (err.code === 'ENOENT') return {}
    throw err
  }
}

// ---------- Courses ----------
// Still listed on the site and still sellable; `status.soldOut` is what closes
// one. The gathering is the main call to action now, not a replacement.

/**
 * Flatten one catalogue record into the flat shape the API used to return from
 * the `Course` table, so order rows and the student dashboard read unchanged.
 */
/**
 * The site-wide launch discount.
 *
 * While CHECKOUT_DISCOUNT_PERCENT is set, `pricing.compareAt` is the list price
 * and the discount comes off it — `pricing.amount` is ignored entirely. Clear
 * the percent to go back to charging `amount`.
 *
 * This is the authoritative copy: `apps/website/src/lib/courses.js` mirrors it
 * for display, but what a buyer is charged is decided here, from the file on
 * disk, never from anything the browser sends.
 */
export const DISCOUNT_CODE = process.env.CHECKOUT_DISCOUNT_CODE || ''
export const DISCOUNT_PERCENT = Math.min(
  100,
  Math.max(0, Number(process.env.CHECKOUT_DISCOUNT_PERCENT) || 0),
)

function applyDiscount(pricing = {}) {
  const amount = pricing.amount ?? 0
  const compareAt = pricing.compareAt ?? null
  // `pricing.siteDiscount: false` keeps a course on its own amount/compareAt
  // — for a course whose price was set by hand, not by the campaign.
  if (!DISCOUNT_PERCENT || pricing.siteDiscount === false) return { price: amount, oldPrice: compareAt }

  const list = compareAt ?? amount
  return {
    price: Math.round((list * (100 - DISCOUNT_PERCENT)) / 100),
    oldPrice: list,
  }
}

/**
 * Seat limits for courses, server-only for the same reason as the events'
 * (see `capacities` below): the site says «ظرفیت محدود», never a number.
 * A course missing here is unlimited. `COURSE_CAPACITY_FILE` overrides.
 */
const courseCapacities = loadCapacities(process.env.COURSE_CAPACITY_FILE || resolve(here, '../data/course-capacity.json'))

function toCourse(raw) {
  const { pricing = {}, media = {}, meta = {}, summary = {}, status = {} } = raw
  const { price, oldPrice } = applyDiscount(pricing)
  return {
    id: raw.id,
    slug: raw.slug,
    title: raw.title,
    excerpt: summary.excerpt || '',
    description: summary.description || '',
    content: raw.content || '',
    image: media.thumbnail || '',
    price,
    oldPrice,
    campaign: Boolean(DISCOUNT_PERCENT) && pricing.siteDiscount !== false,
    capacity: Number.isFinite(courseCapacities[raw.id]) ? courseCapacities[raw.id] : null,
    level: meta.level || '',
    duration: meta.duration || '',
    featured: !!status.featured,
    published: status.published !== false,
    soldOut: !!status.soldOut,
  }
}

// Read once at boot: the files ship inside the image and cannot change under a
// running process.
const courses = load('courses.json', process.env.COURSES_FILE).map(toCourse)

export function getCourseById(id) {
  return courses.find((c) => c.id === Number(id)) || null
}

// ---------- Events (دورهمی) ----------

/**
 * Seat limits live in a server-only file, keyed by event id, not in events.json.
 * events.json is bundled into the browser JS (checkout imports it), and the
 * site only ever says «ظرفیت محدود» — a `capacity` there would hand the real
 * number to anyone reading the page source. An event missing here is unlimited.
 * `EVENT_CAPACITY_FILE` overrides the path.
 */
const capacities = loadCapacities(process.env.EVENT_CAPACITY_FILE || resolve(here, '../data/event-capacity.json'))

function toEvent(raw) {
  const { pricing = {}, media = {}, summary = {}, status = {}, schedule = {}, venue = {} } = raw
  const startsAt = schedule.startsAt ? new Date(schedule.startsAt) : null
  return {
    id: raw.id,
    slug: raw.slug,
    title: raw.title,
    excerpt: summary.excerpt || '',
    image: media.thumbnail || '',
    price: pricing.amount ?? 0,
    capacity: Number.isFinite(capacities[raw.id]) ? capacities[raw.id] : null,
    startsAt,
    // Sales close at the explicit deadline, or when the event starts.
    closesAt: schedule.registrationClosesAt ? new Date(schedule.registrationClosesAt) : startsAt,
    timeLabel: schedule.timeLabel || '',
    city: venue.city || '',
    published: status.published !== false,
    soldOut: !!status.soldOut,
    // From this moment the event behaves exactly as if `soldOut` were set:
    // sales stop and the site says «ظرفیت تکمیل شده».
    soldOutAt: status.soldOutAt ? new Date(status.soldOutAt) : null,
    // Closed to anyone enrolled on the class platform (services/students.js).
    newcomersOnly: !!status.newcomersOnly,
    // What an OrderItem row and the seat count key this gathering by.
    key: { eventId: raw.id },
  }
}

/**
 * An ERP date (midnight, Tehran) and an "HH:MM" start time as one instant.
 * shortcut: assumes Tehran is +03:30 all year (Iran dropped DST in 2022); revisit if it returns.
 */
export function tehranInstant(date, time) {
  if (!date) return null
  const day = new Date(Date.parse(date) + 3.5 * 3600_000).toISOString().slice(0, 10)
  const at = new Date(`${day}T${/^\d{2}:\d{2}$/.test(time || '') ? time : '00:00'}:00+03:30`)
  return Number.isNaN(at.getTime()) ? null : at
}

/**
 * A course's or gathering's address on the site, from the ERP: its `website.slug`, else
 * its code, lower-cased. Only Latin letters, digits and single hyphens pass: a
 * Persian (or any other) slug from the ERP is refused, and an item with neither a
 * valid slug nor a valid code gets null and is left off the site. The same rule is
 * in apps/website/src/lib/courses.js (erpSlug); keep the two in step.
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
 * A gathering defined in the ERP: a non-educational product whose event type is
 * meetup, its page in `website.gathering` (erp-api catalog/website-content.ts).
 * Its id is the ERP product id, so it is never mistaken for an events.json one.
 */
export function toErpEvent(p) {
  const w = p.website || {}
  const g = w.gathering || {}
  const startsAt = tehranInstant(p.startDate, p.startTime)
  return {
    id: p.id,
    slug: erpSlug(p),
    title: p.name,
    excerpt: w.excerpt || p.description || '',
    image: erpAsset(p.imageUrl),
    price: Math.round(Number(p.totalAmount) || 0),
    capacity: Number.isInteger(p.capacity) && p.capacity > 0 ? p.capacity : null,
    startsAt,
    closesAt: p.salesEndDate ? new Date(p.salesEndDate) : startsAt,
    timeLabel: g.timeLabel || '',
    noTime: !/^\d{2}:\d{2}$/.test(p.startTime || ''),
    city: g.city || '',
    published: true,
    // «ثبت‌نام بسته است» in the ERP closes it by hand, as `soldOut` does in events.json.
    soldOut: w.closed === true,
    soldOutAt: null,
    newcomersOnly: g.newcomersOnly === true,
    key: { erpEventId: p.id },
  }
}

async function erpEvents() {
  try {
    return (await erpGatheringProducts()).map(toErpEvent).filter((e) => e.slug)
  } catch (e) {
    console.warn('[events] ERP gatherings unavailable:', e.message)
    return []
  }
}

const events = load('events.json', process.env.EVENTS_FILE).map(toEvent)

/** events.json's published gatherings, then the ERP's. */
export async function getPublishedEvents() {
  return [...events.filter((e) => e.published), ...(await erpEvents())]
}

/** A number is an events.json id; anything else an ERP product id. */
export async function getEventById(id) {
  if (/^\d+$/.test(String(id))) return events.find((e) => e.id === Number(id)) || null
  if (typeof id !== 'string' || !id) return null
  return (await erpEvents()).find((e) => e.id === id) || null
}

/** The gathering an OrderItem row is a seat at, or null. */
export function eventIdOf(item) {
  return item.eventId ?? item.erpEventId ?? null
}

export function isSoldOut(event, now = new Date()) {
  return Boolean(event.soldOut || (event.soldOutAt && now >= event.soldOutAt))
}

export function isRegistrationClosed(event, now = new Date()) {
  return Boolean(event.closesAt && now >= event.closesAt)
}
