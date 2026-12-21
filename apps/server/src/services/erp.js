import { prisma } from '../config.js'

/**
 * Selling a course's بیعانه on this site.
 *
 *   1. The course is an ERP product (GET /public/courses on the ERP), with its plans
 *      and each one's بیعانه, shown to anyone.
 *   2-3. The panel (panel-api, PANEL_SERVICE_TOKEN) finds the buyer's CRM lead by SSO
 *      account or phone, creating it when there is none, and issues the proforma.
 *   4. This site charges it through its own Zibal merchant (routes/orders.js).
 *   5. Once paid, it is reported to the ERP (POST /website/deposit-payments), which
 *      checks it with Zibal itself and records it against the deposit. Retried until
 *      the ERP has it: the case is opened asynchronously, a moment after the proforma.
 */

const ERP_API_URL = (process.env.ERP_API_URL || 'http://localhost:4600/api').replace(/\/+$/, '')
const ERP_WEBSITE_PAYMENT_TOKEN = process.env.ERP_WEBSITE_PAYMENT_TOKEN || ''
const PANEL_API_URL = (process.env.PANEL_API_URL || '').replace(/\/+$/, '')
const PANEL_SERVICE_TOKEN = process.env.PANEL_SERVICE_TOKEN || ''
// DEMO_MODE=true: a demo site, which the ERP also lists the demo-only products to
// (the website's lib/courses.js reads the same variable).
const DEMO_MODE = process.env.DEMO_MODE === 'true'

/** An answer from a dependency that the buyer should see, with its status. */
class UpstreamError extends Error {
  constructor(message, status = 502) {
    super(message)
    this.status = status
  }
}
export { UpstreamError }

async function json(url, init, what, { raw = false } = {}) {
  let res
  try {
    res = await fetch(url, { ...init, signal: AbortSignal.timeout(10_000) })
  } catch (e) {
    // fetch only says "fetch failed"; the cause holds ENOTFOUND / ECONNREFUSED / timeout.
    console.warn(`[erp] ${what} ${init?.method || 'GET'} ${url} unreachable: ${e.message}${e.cause ? ` (${e.cause.code || ''} ${e.cause.message || ''})` : ''}`)
    throw new UpstreamError(`ارتباط با ${what} برقرار نشد؛ کمی بعد دوباره تلاش کنید`, 503)
  }
  const body = await res.json().catch(() => ({}))
  if (!res.ok) {
    const message = Array.isArray(body?.message) ? body.message.join('، ') : body?.message
    // The buyer only sees the message; the URL shows when a *_API_URL points at the wrong service.
    console.warn(`[erp] ${what} ${init?.method || 'GET'} ${url} → ${res.status}: ${message || JSON.stringify(body).slice(0, 300)}`)
    throw new UpstreamError(message || `${what} پاسخ ${res.status} داد`, res.status >= 500 ? 502 : res.status)
  }
  return raw ? body : (body?.data ?? body)
}

/** An ERP course on sale, or null. Its `plans` (with each بیعانه) are the ERP's, the one place the بیعانه is defined. */
// The last course list the ERP answered. While the ERP cannot be reached, checkout still
// lists a course's plans from it (this process's copy only, so none right after a restart).
let lastCourses = null

async function courseList() {
  try {
    lastCourses = await json(`${ERP_API_URL}/public/courses${DEMO_MODE ? '?demo=1' : ''}`, {}, 'ERP')
    return lastCourses
  } catch (e) {
    // Only an ERP that is down or failing (json() gives those 502/503); what it refuses on purpose is passed on.
    if (!(e.status >= 502)) throw e
    if (!lastCourses) throw e
    console.warn('[erp] course list unavailable; using the last one the ERP answered')
    return lastCourses
  }
}

/** A دورهمی is an ERP product whose event type is meetup (lib/catalogue.js sells it; it is not a course). */
export const isGathering = (product) => product?.eventType === 'meetup'

/** The ERP's gatherings, for lib/catalogue.js. */
export async function erpGatheringProducts() {
  return ((await courseList()) || []).filter(isGathering)
}

export async function erpCourse(productId) {
  const list = await courseList()
  // A gathering is paid for in full; registering it as a (free) course would skip that.
  const course = (list || []).find((c) => c.id === productId && !isGathering(c))
  if (!course) return null
  // Closed by date, or by hand in the ERP product form («ثبت‌نام بسته است»).
  const salesEnded = course.website?.closed === true || Boolean(course.salesEndDate && Date.parse(course.salesEndDate) <= Date.now())
  return { ...course, salesEnded }
}

/**
 * The «الان وقتشه» teacher a buyer chose for a course (by slug), or null when they chose
 * none: choosing is optional. Refused when the course does not offer that teacher, or their
 * class is full (CM-06): the buyer is told before anything is issued. The seat itself is
 * taken only by the ERP, when the deposit is confirmed (RF-05), so a class that fills while
 * the buyer pays still sells no extra seat.
 */
export function chosenTeacher(course, slug) {
  const wanted = typeof slug === 'string' ? slug.trim().toLowerCase() : ''
  if (!wanted) return null
  const teacher = (course?.teachers || []).find((t) => t.slug === wanted && t.type !== 'MENTOR')
  if (!teacher) throw new UpstreamError('مدرس انتخاب‌شده برای این دوره در دسترس نیست؛ مدرس دیگری انتخاب کنید', 400)
  if (teacher.seats?.full) throw new UpstreamError(`ظرفیت کلاس «${teacher.name}» تکمیل شده است؛ مدرس دیگری انتخاب کنید`, 409)
  if (teacher.seats?.closed) throw new UpstreamError(`ثبت‌نام کلاس «${teacher.name}» فعلاً بسته است؛ مدرس دیگری انتخاب کنید`, 409)
  return { id: teacher.id, name: teacher.name }
}

/**
 * The plan a registration goes on, since the buyer picks none: the course's one-payment
 * plan (no prepayment, no installments), else its first; staff can change it in the CRM.
 */
export function defaultPlan(plans) {
  if (!Array.isArray(plans) || !plans.length) return null
  const onePayment = plans.filter((p) => !p.installments?.length && !(p.prepayment > 0))
  const pool = onePayment.length ? onePayment : plans
  return pool.reduce((best, p) => {
    const d = Number(p.deposit) || 0
    const bestD = Number(best.deposit) || 0
    return d > 0 && (bestD <= 0 || d < bestD) ? p : best
  }, pool[0])
}

/** An ERP file path (a course picture) as the browser loads it; '' when none. */
export function erpAsset(path) {
  if (!path) return ''
  try {
    // ERP_API_URL is this server's address for the ERP, not a public one: browsers
    // load ERP images through the site (apps/website/src/app/erp-media).
    const erpOrigin = new URL(ERP_API_URL).origin
    const url = new URL(path, `${erpOrigin}/`)
    return url.origin === erpOrigin ? `/erp-media${url.pathname}` : url.toString()
  } catch {
    return ''
  }
}

function panel(path, body, ssoId) {
  if (!PANEL_API_URL || !PANEL_SERVICE_TOKEN) throw new UpstreamError('اتصال به پنل کاربری تنظیم نشده است', 503)
  return json(`${PANEL_API_URL}/service/students/${encodeURIComponent(ssoId)}/course-orders${path}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${PANEL_SERVICE_TOKEN}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }, 'پنل کاربری')
}

function assertSso(user) {
  if (!user?.ssoId) throw new UpstreamError('برای ثبت‌نام دوره ابتدا از طریق سامانه هویت وارد شوید', 401)
}

/** ۰-۹ and ٠-٩ as 0-9, so a number typed on a Persian keyboard matches the CRM's. */
export const latinDigits = (value) => String(value ?? '').replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))

/** A Jalali date as [year, month, day] in the Gregorian calendar (the usual 33-year-cycle arithmetic). */
export function jalaliToGregorian(jy, jm, jd) {
  jy += 1595
  let days = -355668 + 365 * jy + Math.floor(jy / 33) * 8 + Math.floor(((jy % 33) + 3) / 4) + jd + (jm < 7 ? (jm - 1) * 31 : (jm - 7) * 30 + 186)
  let gy = 400 * Math.floor(days / 146097)
  days %= 146097
  if (days > 36524) {
    gy += 100 * Math.floor(--days / 36524)
    days %= 36524
    if (days >= 365) days++
  }
  gy += 4 * Math.floor(days / 1461)
  days %= 1461
  if (days > 365) {
    gy += Math.floor((days - 1) / 365)
    days = (days - 1) % 365
  }
  let gd = days + 1
  const monthDays = [31, (gy % 4 === 0 && gy % 100 !== 0) || gy % 400 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
  let gm = 0
  while (gm < 12 && gd > monthDays[gm]) gd -= monthDays[gm++]
  return [gy, gm + 1, gd]
}

/**
 * Checkout's birth date (Jalali, ۱۳۷۵/۰۱/۰۱) the way the CRM's DATE field keeps it:
 * 1996-03-20T00:00:00.000Z. A Gregorian date passes as it is; anything else, ''.
 */
export function crmDate(value) {
  const match = latinDigits(value).trim().match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/)
  if (!match) return ''
  let [y, m, d] = match.slice(1).map(Number)
  if (y < 1700) [y, m, d] = jalaliToGregorian(y, m, d)
  if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31)) return ''
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}T00:00:00.000Z`
}

/**
 * What the buyer filled in at checkout (an order, or a registration's fields), as the CRM
 * keeps it on their lead: the email, and the rest under the CRM's custom field keys
 * (national_id, birth_date, state, city, address; father_name and website_note have no
 * CRM field yet and show on the lead as website info). The panel puts it on the lead
 * before the proforma, so the CRM lead and the ERP case have it.
 */
export function buyerProfile(source = {}) {
  const text = (value) => (typeof value === 'string' ? value.trim() : '')
  const customValues = Object.fromEntries(Object.entries({
    national_id: latinDigits(text(source.nationalCode)),
    birth_date: crmDate(text(source.birthDate)),
    father_name: text(source.fatherName),
    state: text(source.province),
    city: text(source.city),
    address: text(source.address),
    website_note: text(source.note),
  }).filter(([, value]) => value))
  const email = text(source.customerEmail).includes('@') ? text(source.customerEmail) : undefined
  return { email, customValues }
}

/** Issue the proforma; its `depositAmount` is what this site charges. */
export async function issueProforma(user, salesPlanId, discountCode, profile = {}) {
  assertSso(user)
  const body = { salesPlanId, mobile: user.phone, fullName: user.name || undefined, discountCode: discountCode || undefined }
  if (profile.email) body.email = profile.email
  if (profile.customValues && Object.keys(profile.customValues).length) body.customValues = profile.customValues
  return panel('', body, user.ssoId)
}

/**
 * What a CRM discount code takes off an ERP gathering for this buyer, in toman.
 * The CRM decides (its code, dates, use limits per lead, product and plan scope), on
 * the plan the proforma will be issued on. Throws the CRM's reason when it refuses.
 */
export async function gatheringDiscount(user, productId, code) {
  assertSso(user)
  const product = (await erpGatheringProducts()).find((p) => p.id === productId)
  const plan = defaultPlan(product?.plans)
  if (!plan) throw new UpstreamError('این دورهمی در ERP طرح فروش فعالی ندارد', 400)
  const plans = await panel('/preview', { productId, mobile: user.phone, fullName: user.name || undefined, discountCode: code }, user.ssoId)
  const priced = Array.isArray(plans) ? plans.find((p) => p.planId === plan.planId) : null
  if (!priced?.discountApplied) throw new UpstreamError(priced?.discountReason || 'کد تخفیف معتبر نیست', 400)
  return Math.round(Number(priced.discountAmount) || 0)
}

/**
 * Report a paid بیعانه, or a gathering paid in full (openGatheringCase), to the ERP.
 * Never throws: the outcome is written on the order,
 * and a failure is retried by retryUnreportedDeposits.
 */
export async function reportDeposit(order) {
  // A registration with nothing paid (total 0) has no payment for the ERP to record.
  if (!order?.proformaId || order.status !== 'PAID' || order.erpReportedAt || !(order.total > 0)) return order
  try {
    if (!ERP_WEBSITE_PAYMENT_TOKEN) throw new UpstreamError('ERP_WEBSITE_PAYMENT_TOKEN تنظیم نشده است', 503)
    const result = await json(`${ERP_API_URL}/website/deposit-payments`, {
      method: 'POST',
      headers: { authorization: `Bearer ${ERP_WEBSITE_PAYMENT_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({ proformaId: order.proformaId, amount: order.total, trackId: Number(order.trackId), ...(order.teacherId ? { teacherId: order.teacherId } : {}) }),
    }, 'ERP')
    return prisma.order.update({
      where: { id: order.id },
      data: { erpReportedAt: new Date(), erpTransactionId: result?.transactionId || null,
        // A booking refusal is staff's to settle; a deposit that went through must not wipe it.
        erpError: String(order.erpError || '').startsWith(BOOKING_REFUSED) ? order.erpError : null },
    })
  } catch (e) {
    console.warn(`[erp] deposit of order ${order.id} not recorded yet:`, e.message)
    return prisma.order.update({ where: { id: order.id }, data: { erpError: String(e.message).slice(0, 500) } })
  }
}

/**
 * A paid ERP gathering gets its پرونده مالی here, after Zibal confirmed the payment:
 * its proforma is issued then, never at checkout, so an abandoned checkout opens no
 * case in the ERP (which would at once tell the CRM a payment is owed). The payment is
 * then reported like a بیعانه; the ERP books it against the case's FULL_PAYMENT. The CRM
 * opens the case a moment after the proforma, so that first report usually waits for
 * the retry. Never throws: the outcome is written on the order.
 */
export async function openGatheringCase(order) {
  // A code that made it free still gets its proforma: that is where the CRM counts the use.
  if (order?.status !== 'PAID' || order.proformaId || !(order.total > 0 || order.couponCode)) return order
  const item = await prisma.orderItem.findFirst({ where: { orderId: order.id, erpEventId: { not: null } } })
  if (!item) return order
  try {
    const user = order.userId ? await prisma.user.findUnique({ where: { id: order.userId }, select: { ssoId: true } }) : null
    const product = (await erpGatheringProducts()).find((p) => p.id === item.erpEventId)
    const plan = defaultPlan(product?.plans)
    if (!plan) throw new UpstreamError('این دورهمی در ERP طرح فروش فعالی ندارد', 400)
    // Who bought it as the order recorded them; the lead is found by SSO account, else phone.
    // shortcut: a code used up between checkout and payment leaves the order without a case (erpError says why); staff settle it in the CRM.
    const proforma = await issueProforma({ ssoId: user?.ssoId, phone: order.customerPhone, name: order.customerName }, plan.planId, order.couponCode, buyerProfile(order))
    if (!proforma?.proformaId) throw new UpstreamError('پیش‌فاکتور صادر نشد', 502)
    const issued = await prisma.order.update({ where: { id: order.id }, data: { proformaId: proforma.proformaId, erpError: null } })
    return reportDeposit(issued)
  } catch (e) {
    console.warn(`[erp] gathering order ${order.id} has no financial case yet:`, e.message)
    return prisma.order.update({ where: { id: order.id }, data: { erpError: String(e.message).slice(0, 500) } })
  }
}

/**
 * The days a pre-registration buyer may pick for a product, as the ERP lists them, and the
 * last day of that product's range: { days: [{ date: 'YYYY-MM-DD', full }], until: 'YYYY-MM-DD' | null }.
 * `until` is null when the ERP does not say.
 */
export async function consultationDays(productId) {
  const query = productId ? `?productId=${encodeURIComponent(productId)}` : ''
  const body = await json(`${ERP_API_URL}/public/pre-registration/days${query}`, {}, 'ERP', { raw: true })
  const days = body?.data ?? body
  return {
    days: Array.isArray(days) ? days : [],
    until: typeof body?.until === 'string' ? body.until : null,
  }
}

/** A booking the ERP refused for good (a closed or unknown day); the retry leaves it to staff. */
export const BOOKING_REFUSED = 'رزرو روز مشاوره پذیرفته نشد'

/**
 * Tell the ERP which day a paid pre-registration buyer picked. Never throws.
 * 409 means the ERP has no case for the proforma yet: nothing is marked, so the retry
 * posts again. A repeat answers `duplicate: true`, which is success. 400 (a day that is
 * closed or not bookable) will never succeed: it is written on the order with BOOKING_REFUSED
 * and left to staff, not retried.
 */
export async function reportBookingDay(order) {
  if (!order?.proformaId || order.status !== 'PAID' || !order.consultationDay || order.erpBookingAt) return order
  try {
    if (!ERP_WEBSITE_PAYMENT_TOKEN) throw new UpstreamError('ERP_WEBSITE_PAYMENT_TOKEN تنظیم نشده است', 503)
    await json(`${ERP_API_URL}/website/consultation-bookings`, {
      method: 'POST',
      headers: { authorization: `Bearer ${ERP_WEBSITE_PAYMENT_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({ proformaId: order.proformaId, day: order.consultationDay }),
    }, 'ERP')
    // The deposit report owns erpError while the deposit is still unreported.
    return prisma.order.update({ where: { id: order.id }, data: { erpBookingAt: new Date(), ...(order.erpReportedAt ? { erpError: null } : {}) } })
  } catch (e) {
    const refused = e.status === 400
    console.warn(`[erp] booking day of order ${order.id} ${refused ? 'refused' : 'not recorded yet'}:`, e.message)
    return prisma.order.update({ where: { id: order.id }, data: { erpError: `${refused ? `${BOOKING_REFUSED}: ` : ''}${e.message}`.slice(0, 500) } })
  }
}

/** Writes a permanent failure on the order, marked so retryUnreportedDeposits leaves it to staff. */
function markRefused(order, message) {
  return prisma.order.update({ where: { id: order.id }, data: { erpError: `${BOOKING_REFUSED}: ${message}`.slice(0, 500) } })
}

/**
 * A paid pre-registration gets its case here, after Zibal confirmed the deposit: the
 * proforma on the course's website plan, then the deposit, then the booked day. Each
 * step is skipped once done, so the retry can call this again from wherever it stopped.
 * Never throws: every outcome is written on the order.
 */
export async function openPreRegistrationCase(order) {
  if (order?.status !== 'PAID' || !order.consultationDay) return order
  let current = order
  try {
    if (!current.proformaId) {
      const item = await prisma.orderItem.findFirst({ where: { orderId: order.id, erpProductId: { not: null } } })
      if (!item) return markRefused(order, 'سفارش آیتم دوره ندارد')
      const user = order.userId ? await prisma.user.findUnique({ where: { id: order.userId }, select: { ssoId: true } }) : null
      const course = await erpCourse(item.erpProductId)
      // The course lists only its website plans; staff plans are never offered here.
      if (course?.plans?.length > 1) console.warn(`[erp] pre-registration ${course.id} has ${course.plans.length} website plans; using the default one`)
      const plan = defaultPlan(course?.plans)
      if (!plan) throw new UpstreamError('این دوره در ERP طرح فروش فعالی ندارد', 404)
      const proforma = await issueProforma({ ssoId: user?.ssoId, phone: order.customerPhone, name: order.customerName }, plan.planId, undefined, buyerProfile(order))
      if (!proforma?.proformaId) throw new UpstreamError('پیش‌فاکتور صادر نشد', 502)
      current = await prisma.order.update({ where: { id: order.id }, data: { proformaId: proforma.proformaId, erpError: null } })
    }
    current = await reportDeposit(current)
    return await reportBookingDay(current)
  } catch (e) {
    console.warn(`[erp] pre-registration order ${order.id} has no case yet:`, e.message)
    // A 400/404/422 will not change by waiting (course removed, no plan): stop the retry, staff settle it.
    if ([400, 404, 422].includes(e.status)) return markRefused(order, e.message)
    return prisma.order.update({ where: { id: order.id }, data: { erpError: String(e.message).slice(0, 500) } })
  }
}

/** Paid deposits the ERP does not have yet, and paid gatherings with no case yet, oldest first. */
export async function retryUnreportedDeposits() {
  const orders = await prisma.order.findMany({
    where: { status: 'PAID', proformaId: { not: null }, erpReportedAt: null, total: { gt: 0 } },
    orderBy: { paidAt: 'asc' },
    take: 20,
  })
  for (const order of orders) await reportDeposit(order)

  const gatherings = await prisma.order.findMany({
    where: {
      status: 'PAID',
      proformaId: null,
      OR: [{ total: { gt: 0 } }, { couponCode: { not: null } }],
      items: { some: { erpEventId: { not: null } } },
      // Left to the payment callback for its first minute, so the two never issue a proforma each.
      paidAt: { lt: new Date(Date.now() - 60_000) },
    },
    orderBy: { paidAt: 'asc' },
    take: 20,
  })
  for (const order of gatherings) await openGatheringCase(order)

  // Paid pre-registrations: no case yet, or the day not reported yet. A booking the ERP refused is left to staff.
  const preRegistrations = await prisma.order.findMany({
    where: {
      status: 'PAID',
      consultationDay: { not: null },
      erpBookingAt: null,
      OR: [{ erpError: null }, { NOT: { erpError: { startsWith: BOOKING_REFUSED } } }],
      // Left to the payment callback for its first minute, so the two never issue a proforma each.
      paidAt: { lt: new Date(Date.now() - 60_000) },
    },
    orderBy: { paidAt: 'asc' },
    take: 20,
  })
  for (const order of preRegistrations) await openPreRegistrationCase(order)
}

/**
 * Sends every paid buyer's checkout details to their CRM lead (panel /profile), for the
 * orders placed before buyerProfile went with the proforma. One call per buyer, from their
 * latest paid order. A buyer with no SSO account cannot be matched by the panel and is
 * counted, not sent. Safe to run again: the CRM merges, it never duplicates.
 */
export async function syncBuyerProfiles({ log = console.log } = {}) {
  const orders = await prisma.order.findMany({ where: { status: 'PAID' }, orderBy: { paidAt: 'desc' }, include: { user: { select: { ssoId: true } } } })
  const seen = new Set()
  const result = { buyers: 0, sent: 0, noSso: 0, failed: 0 }
  for (const order of orders) {
    const buyer = order.user?.ssoId || order.customerPhone
    if (seen.has(buyer)) continue
    seen.add(buyer)
    result.buyers++
    if (!order.user?.ssoId) { result.noSso++; continue }
    const { email, customValues } = buyerProfile(order)
    try {
      await panel('/profile', { mobile: order.customerPhone, fullName: order.customerName || undefined, email, customValues }, order.user.ssoId)
      result.sent++
    } catch (e) {
      result.failed++
      log(`order ${order.id}: ${e.message}`)
    }
  }
  return result
}
