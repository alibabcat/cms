import { Router } from 'express'
import { createHash, timingSafeEqual } from 'node:crypto'
import jwt from 'jsonwebtoken'
import { prisma, SERVER_URL, CLIENT_URL, JWT_SECRET, ZIBAL_MERCHANT } from '../config.js'
import { authRequired, allow } from '../middleware/auth.js'
import { SESSION_COOKIE, readCookie, ssoSignInAlive } from '../lib/session.js'
import { requestPayment, payUrl, verifyPayment } from '../services/zibal.js'
import { getEventById, isRegistrationClosed, isSoldOut } from '../lib/catalogue.js'
import { seatCounts, lockSeats } from '../lib/seats.js'
import { checkNewcomer } from '../lib/newcomers.js'
import { registrationsOf } from '../lib/registrations.js'
import { isValidNationalCode } from '../lib/validators.js'
import { issueProforma, erpCourse, chosenTeacher, reportDeposit, openGatheringCase, openPreRegistrationCase, consultationDays, gatheringDiscount, defaultPlan, buyerProfile, UpstreamError } from '../services/erp.js'
import { withIdentity } from '../lib/sso-account.js'
import { logCheckoutError, logFailures } from '../lib/checkout-log.js'
import { getClientIp } from '../middleware/auth.js'
import { cleanAttribution } from '../services/crm.js'
import { linkVisitor } from '../services/visitor-journey.js'

const router = Router()

async function getSetting(key, fallback = '') {
  const s = await prisma.setting.findUnique({ where: { key } })
  return s?.value ?? fallback
}

/**
 * Everything the gateway said about an attempt, shaped for the order row.
 *
 * Written on failure as well as success: a payment that failed to verify may
 * still have been debited, and the reference number plus the result code are
 * what the bank and Zibal support both ask for. `undefined` leaves a column
 * untouched in Prisma, so a response that omits a field never blanks one that
 * an earlier attempt filled in.
 */
function gatewaySnapshot(vres) {
  return {
    refNumber: vres?.refNumber ? String(vres.refNumber) : undefined,
    cardNumber: vres?.cardNumber ? String(vres.cardNumber) : undefined,
    gatewayResult: Number.isFinite(vres?.result) ? vres.result : null,
    gatewayStatus: Number.isFinite(vres?.status) ? vres.status : null,
    gatewayMessage: vres?.message ? String(vres.message) : null,
    gatewayAt: new Date(),
  }
}

// The signed-in buyer, if any: a Bearer token, else the session cookie. This is
// a POST, so the cookie only counts when it comes with the site's own header —
// the same cross-site guard as middleware/auth.js. A cookie session also has to
// be backed by a live SSO sign-in, as in middleware/auth.js.
async function getOptionalUserId(req) {
  try {
    const header = req.headers.authorization || ''
    const bearer = header.startsWith('Bearer ') ? header.slice(7) : null
    const fromSite = req.headers['x-requested-with'] === 'kiawosch'
    const cookie = !bearer && fromSite ? readCookie(req, SESSION_COOKIE) : null
    const token = bearer || cookie
    if (!token) return null
    const payload = jwt.verify(token, JWT_SECRET)
    if (!payload.id) return null
    if (cookie) {
      const user = await prisma.user.findUnique({ where: { id: payload.id } })
      if (!user || !(await ssoSignInAlive(req, user, payload))) return null
    }
    return payload.id
  } catch {
    return null
  }
}

/**
 * Send the buyer to Zibal for `order` (with its items), or mark a free one paid.
 * Shared by gatherings and a course's بیعانه.
 */
export async function chargeOrder(res, order, appliedCoupon) {
  // If 100% free / discount covered entire price, mark as PAID directly
  if (order.total === 0) {
    await prisma.order.update({
      where: { id: order.id },
      data: { status: 'PAID', refNumber: order.proformaId ? null : 'FREE-COUPON', paidAt: new Date() },
    })
    if (appliedCoupon) {
      await prisma.coupon.update({ where: { id: appliedCoupon.id }, data: { usedCount: { increment: 1 } } }).catch(() => {})
    }
    // An ERP gathering a CRM code made free: its proforma is where the code's use is counted.
    if (!order.proformaId) await openGatheringCase({ ...order, status: 'PAID' })
    return res.status(201).json({
      orderId: order.id,
      payUrl: `${CLIENT_URL}/payment/result?status=success&orderId=${order.id}`,
    })
  }

  // Connect to Zibal gateway
  const merchant = await getSetting('zibalMerchant', ZIBAL_MERCHANT)
  const callbackUrl = `${SERVER_URL}/api/orders/callback`
  // Prices in the catalogue, and everything stored on the order, are Tomans.
  // Zibal settles in Rials, so the amount is the only place that is scaled.
  const zres = await requestPayment({
    merchant,
    amount: order.total * 10,
    callbackUrl,
    description: `ثبت‌نام: ${order.items.map((i) => i.title).join('، ')}`,
    orderId: order.id,
    mobile: order.customerPhone,
  })

  if (zres.result !== 100 || !zres.trackId) {
    // The gateway refused before a payment page ever opened. Record why.
    await prisma.order.update({
      where: { id: order.id },
      data: {
        status: 'FAILED',
        ...(zres.trackId ? { trackId: String(zres.trackId) } : {}),
        gatewayResult: Number.isFinite(zres.result) ? zres.result : null,
        gatewayMessage: zres.message ? String(zres.message) : null,
        gatewayAt: new Date(),
      },
    })
    return res.status(502).json({ message: `خطا در اتصال به درگاه پرداخت: ${zres.message || zres.result}` })
  }

  await prisma.order.update({ where: { id: order.id }, data: { trackId: String(zres.trackId) } })
  res.status(201).json({ orderId: order.id, payUrl: payUrl(zres.trackId) })
}

/**
 * A course registration: issues a proforma on the course's ERP plan and charges its
 * بیعانه (deposit) through Zibal when defined (> 0), or completes with total 0 when
 * none is set. Throws UpstreamError with what to tell the buyer.
 */
export async function createCourseRegistration(user, fields, { erpProductId, consultationDay, teacherSlug }) {
  if (typeof erpProductId !== 'string') throw new UpstreamError('دوره مشخص نیست', 400)
  const course = await erpCourse(erpProductId)
  if (!course) throw new UpstreamError('دوره یافت نشد', 404)
  if (course.salesEnded) throw new UpstreamError(`مهلت ثبت‌نام «${course.name}» به پایان رسیده است`, 400)
  // «الان وقتشه»: the chosen teacher, refused here when their class is already full.
  const teacher = chosenTeacher(course, teacherSlug)
  if (teacher) fields = { ...fields, teacherId: teacher.id, teacherName: teacher.name }
  if (course.preRegistration) return createPreRegistrationOrder(user, fields, course, consultationDay)
  const plan = defaultPlan(course.plans)
  if (!plan) throw new UpstreamError('ثبت‌نام این دوره هنوز باز نشده است', 400)
  const salesPlanId = plan.planId
  // A second registration would issue a second proforma: a second financial case for one seat.
  const registered = await prisma.orderItem.findFirst({ where: { erpProductId: course.id, order: { userId: user.id, status: 'PAID' } } })
  if (registered) throw new UpstreamError(`شما قبلاً در «${course.name}» ثبت‌نام کرده‌اید؛ ادامه‌ی کار از پنل کاربری انجام می‌شود`, 400)

  // The name typed at checkout: an OTP sign-up has no account name yet, and the CRM lead is named from it.
  const proforma = await issueProforma({ ...user, name: fields.customerName }, salesPlanId, undefined, buyerProfile(fields))
  if (!proforma?.proformaId) throw new UpstreamError('ثبت‌نام در سامانه انجام نشد؛ کمی بعد دوباره تلاش کنید', 502)

  const rawDeposit = proforma.depositAmount != null ? Number(proforma.depositAmount) : Number(plan.deposit)
  const depositAmount = Math.max(0, Math.round(rawDeposit || 0))

  return prisma.order.create({
    data: {
      ...fields,
      userId: user.id,
      subtotal: depositAmount,
      discount: 0,
      total: depositAmount,
      proformaId: proforma.proformaId,
      items: {
        create: [{
          erpProductId: course.id,
          salesPlanId,
          title: depositAmount > 0 ? `بیعانه ${course.name}` : `ثبت‌نام ${course.name}`,
          price: depositAmount,
          qty: 1,
        }],
      },
    },
    include: { items: true },
  })
}

/**
 * A pre-registration course: the buyer picks a day and pays its fixed deposit (the ERP's
 * preRegistrationAmount, charged exactly) through Zibal. No proforma yet: openPreRegistrationCase
 * opens the case once the payment is confirmed, so an abandoned checkout leaves nothing in the ERP.
 * The day must be one the ERP lists right now and not full; a day that fills while the buyer
 * pays is the ERP's overCapacity, never a refusal after payment.
 */
async function createPreRegistrationOrder(user, fields, course, consultationDay) {
  const amount = Number(course.preRegistrationAmount)
  if (!Number.isInteger(amount) || amount <= 0) throw new UpstreamError('پیش‌ثبت‌نام این دوره هنوز باز نشده است', 400)
  if (!course.plans?.length) throw new UpstreamError('ثبت‌نام این دوره هنوز باز نشده است', 400)
  const day = typeof consultationDay === 'string' ? consultationDay.trim() : ''
  if (!day) throw new UpstreamError('روز جلسه مشاوره را انتخاب کنید', 400)
  let days
  try {
    days = (await consultationDays(course.id)).days
  } catch {
    // Never accept a day that could not be checked.
    throw new UpstreamError('دریافت روزهای مشاوره ممکن نشد؛ کمی بعد دوباره تلاش کنید', 503)
  }
  const listed = days.find((d) => d?.date === day)
  if (!listed || listed.full) throw new UpstreamError('روز انتخاب‌شده قابل رزرو نیست؛ روز دیگری را انتخاب کنید', 400)
  const registered = await prisma.orderItem.findFirst({ where: { erpProductId: course.id, order: { userId: user.id, status: 'PAID' } } })
  if (registered) throw new UpstreamError(`شما قبلاً در «${course.name}» ثبت‌نام کرده‌اید؛ ادامه‌ی کار از پنل کاربری انجام می‌شود`, 400)

  return prisma.order.create({
    data: {
      ...fields,
      userId: user.id,
      subtotal: amount,
      discount: 0,
      total: amount,
      consultationDay: day,
      items: { create: [{ erpProductId: course.id, title: `پیش‌ثبت‌نام ${course.name}`, price: amount, qty: 1 }] },
    },
    include: { items: true },
  })
}

// ---------- A course's plans and their بیعانه (services/erp.js) ----------
// The course and its بیعانه from the ERP, for anyone, signed in or not.
router.get('/course-plans/:productId', async (req, res) => {
  try {
    const course = await erpCourse(req.params.productId)
    if (!course) return res.status(404).json({ message: 'دوره یافت نشد' })
    const open = !course.salesEnded && Boolean(course.plans?.length)
    if (!course.preRegistration) {
      const plan = defaultPlan(course.plans)
      const deposit = plan
        ? Math.max(0, Math.round(Number(plan.deposit) || 0))
        : (Number(course.deposit) > 0 ? Math.round(Number(course.deposit)) : 0)
      return res.json({
        course: { id: course.id, name: course.name, salesEnded: course.salesEnded, deposit, planName: plan?.planName || '' },
        canRegister: open,
      })
    }
    // A pre-registration shows its fixed deposit and the days to pick from; `days` is null when the ERP could not be asked.
    const amount = Number(course.preRegistrationAmount) > 0 ? Number(course.preRegistrationAmount) : null
    const listing = await consultationDays(course.id).catch(() => null)
    const days = listing?.days ?? null
    res.json({
      course: { id: course.id, name: course.name, salesEnded: course.salesEnded },
      canRegister: open && amount !== null,
      preRegistration: true,
      amount,
      days: days && days.map(({ date, full }) => ({ date, full: Boolean(full) })),
      until: listing?.until ?? null,
    })
  } catch (e) {
    if (e instanceof UpstreamError) return res.status(e.status).json({ message: e.message })
    console.error('course plans error', e)
    res.status(500).json({ message: 'خطا در دریافت طرح‌های پرداخت' })
  }
})

// ---------- For the ERP: every paid بیعانه, so it can record the ones it missed ----------
// The ERP calls this with the token both sides already share for website payments
// (ERP_WEBSITE_PAYMENT_TOKEN here, WEBSITE_PAYMENT_TOKEN there). No buyer details go out.
router.get('/erp-deposits', async (req, res) => {
  const expected = process.env.ERP_WEBSITE_PAYMENT_TOKEN || ''
  if (!expected) return res.status(503).json({ message: 'ERP_WEBSITE_PAYMENT_TOKEN تنظیم نشده است' })
  const presented = (req.headers.authorization || '').replace(/^Bearer\s+/i, '')
  const digest = (s) => createHash('sha256').update(s).digest()
  if (!presented || !timingSafeEqual(digest(presented), digest(expected))) return res.status(401).json({ message: 'توکن نامعتبر است' })
  const orders = await prisma.order.findMany({
    where: { status: 'PAID', proformaId: { not: null }, trackId: { not: null } },
    orderBy: { paidAt: 'asc' },
    select: { id: true, proformaId: true, total: true, trackId: true, paidAt: true, teacherId: true },
  })
  res.json({ data: orders.map((o) => ({ orderId: o.id, proformaId: o.proformaId, amount: o.total, trackId: Number(o.trackId), paidAt: o.paidAt, teacherId: o.teacherId || null })) })
})

// ---------- A discount code at checkout ----------
// What the code takes off this gathering for the signed-in buyer; POST / applies it again.
router.post('/coupon', logFailures('coupon'), async (req, res) => {
  try {
    const userId = await getOptionalUserId(req)
    const user = userId ? await withIdentity(await prisma.user.findUnique({ where: { id: userId } })) : null
    res.locals.user = user
    if (!user?.phoneVerified) return res.status(401).json({ needsOtp: true, message: 'برای استفاده از کد تخفیف، ابتدا وارد حساب کاربری خود شوید' })
    const code = String(req.body?.code || '').trim().toUpperCase()
    if (!code) return res.status(400).json({ message: 'کد تخفیف را وارد کنید' })
    const event = await getEventById(req.body?.eventId)
    if (!event?.key.erpEventId) return res.status(404).json({ message: 'کد تخفیف برای این مورد قابل استفاده نیست' })
    const discount = Math.min(event.price, await gatheringDiscount(user, event.id, code))
    return res.json({ code, discount, finalAmount: event.price - discount })
  } catch (e) {
    if (e instanceof UpstreamError) return res.status(e.status).json({ message: e.message })
    // Express 4 does not catch a rejected async handler, so answer here.
    console.error('discount check failed', e)
    res.locals.error = e
    return res.status(500).json({ message: 'خطا در بررسی کد تخفیف' })
  }
})

// ---------- Create Order & Initiate Payment ----------
router.post('/', logFailures('order'), (req, res) =>
  createOrder(req, res).catch((err) => {
    // Express 4 drops a rejected async handler and the buyer's request hangs: answer it.
    console.error('order failed', err)
    res.locals.error = err
    if (!res.headersSent) res.status(500).json({ message: 'خطا در اتصال به درگاه پرداخت؛ چند لحظه بعد دوباره تلاش کنید' })
  }),
)

async function createOrder(req, res) {
  const {
    customerName,
    customerEmail,
    nationalCode,
    birthDate,
    fatherName,
    province,
    city,
    address,
    note,
    items,
    couponCode,
  } = req.body || {}

  // An order belongs to an account signed in through the SSO, whose number the SSO
  // verified. `needsOtp` tells checkout to send a signed-out buyer to sign in, and a
  // stale or forged token simply fails to resolve to a user.
  const userId = await getOptionalUserId(req)
  const user = userId ? await withIdentity(await prisma.user.findUnique({ where: { id: userId } })) : null
  res.locals.user = user
  if (!user) {
    return res.status(401).json({ needsOtp: true, message: 'برای ثبت سفارش، ابتدا وارد حساب کاربری خود شوید' })
  }

  // Name and phone are the SSO's, asked live (lib/sso-account.js): a number changed in
  // the panel is the one used here. Not verified there, or the SSO unreachable: no order.
  if (!user.phoneVerified) {
    return res.status(403).json({
      needsPhoneVerification: true,
      message: user.phone ? 'شماره موبایل حساب شما در پنل کاربری تأیید نشده است' : 'اطلاعات حساب شما از سامانه هویت دریافت نشد؛ کمی بعد دوباره تلاش کنید',
    })
  }

  // The campaign the buyer's browser remembered and its analytics id (lib/attribution.js
  // on the site), so the payment is credited to the campaign in the page report.
  const attribution = cleanAttribution(req.body?.attribution)
  const tracking = { ...(attribution ? { attribution } : {}), visitorId: attribution?.visitorId || '' }
  if (tracking.visitorId) linkVisitor(tracking.visitorId, user.id)

  // The phone is never taken from the request body: it is the SSO's verified number.
  const customerPhone = user.phone
  if (!customerName) {
    return res.status(400).json({ message: 'نام و نام خانوادگی الزامی است' })
  }
  if (!fatherName || !birthDate || !province || !city || !address) {
    return res.status(400).json({ message: 'تکمیل نام پدر، تاریخ تولد، استان، شهر و آدرس الزامی است' })
  }
  if (!isValidNationalCode(nationalCode)) {
    return res.status(400).json({ message: 'کد ملی وارد شده معتبر نیست' })
  }
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ message: 'سبد خرید خالی است' })
  }

  // A course registration is its own order: one course, no coupon, no gatherings.
  const courseItem = items.find((i) => i?.erpProductId)
  if (courseItem) {
    try {
      const fields = {
        customerName, customerPhone, customerEmail: customerEmail || '', note: note || '',
        nationalCode: String(nationalCode).trim(), birthDate: String(birthDate).trim(), fatherName: String(fatherName).trim(),
        province: String(province).trim(), city: String(city).trim(), address: String(address).trim(),
        ...tracking,
      }
      // Charges the بیعانه via Zibal when > 0, or marks done without the gateway when 0. A pre-registration pays its fixed deposit.
      return await chargeOrder(res, await createCourseRegistration(user, fields, { ...courseItem, consultationDay: courseItem.consultationDay ?? req.body?.consultationDay, teacherSlug: courseItem.teacherSlug ?? req.body?.teacherSlug }), null)
    } catch (e) {
      if (e instanceof UpstreamError) return res.status(e.status).json({ message: e.message })
      // Express 4 does not catch a rejected async handler, so answer here.
      console.error('deposit order error', e)
      res.locals.error = e
      return res.status(500).json({ message: 'خطا در ثبت سفارش' })
    }
  }

  // The catalogues are static files (lib/catalogue.js), not tables. The request
  // body only names the items — the price is read from the catalogue and never
  // taken from the browser. Repeated ids collapse: one seat per gathering.
  const byId = new Map()
  for (const i of items) {
    // Courses are sold in the student Panel now, at the ERP's price; this site's
    // copy of them (courses.json) only describes them and must not take money.
    if (i.courseId != null) {
      return res.status(400).json({ message: 'خرید دوره از پنل کاربری انجام می‌شود' })
    }
    const event = await getEventById(i.eventId)
    if (!event || !event.published) continue
    if (isSoldOut(event)) {
      return res.status(400).json({ message: `ظرفیت «${event.title}» تکمیل شده است` })
    }
    if (isRegistrationClosed(event)) {
      return res.status(400).json({ message: `مهلت ثبت‌نام «${event.title}» به پایان رسیده است` })
    }
    byId.set(String(event.id), event)
  }
  // Sorted, so concurrent multi-event orders take their locks in one order.
  const events = Array.from(byId.values()).sort((a, b) => String(a.id).localeCompare(String(b.id)))
  if (events.length === 0) {
    return res.status(400).json({ message: 'موردی برای ثبت‌نام یافت نشد' })
  }

  const alreadyIn = await prisma.orderItem.findFirst({
    where: { OR: events.map((e) => e.key), order: { userId, status: 'PAID' } },
  })
  if (alreadyIn) {
    return res.status(400).json({ message: `شما قبلاً در «${alreadyIn.title}» ثبت‌نام کرده‌اید` })
  }

  // Newcomer-only gatherings: the phone the OTP proved must not be on the class
  // platform's student list. Checked before the order exists, so a refused
  // student never holds a seat.
  for (const e of events) {
    let verdict
    try {
      verdict = await checkNewcomer(e, customerPhone)
    } catch (err) {
      console.error('student check crashed', err)
      res.locals.error = err
      verdict = { ok: false, status: 503, message: 'خطا در بررسی ثبت‌نام' }
    }
    if (!verdict.ok) {
      return res.status(verdict.status).json({ message: verdict.message, isStudent: !!verdict.isStudent })
    }
  }

  const orderItems = events.map((e) => ({ ...e.key, title: e.title, price: e.price, qty: 1 }))
  const payable = orderItems.reduce((sum, i) => sum + i.price * i.qty, 0)

  let subtotal = payable
  let discount = 0
  let appliedCoupon = null

  // An ERP gathering takes the CRM's discount codes: its proforma is issued there with
  // the same code, so the ERP's case asks for exactly what was paid here.
  let crmCode = null
  if (couponCode && String(couponCode).trim() && events.length === 1 && events[0].key.erpEventId) {
    try {
      crmCode = String(couponCode).trim().toUpperCase()
      discount = Math.min(subtotal, await gatheringDiscount(user, events[0].id, crmCode))
    } catch (e) {
      if (e instanceof UpstreamError) return res.status(e.status).json({ message: e.message })
      console.error('discount check failed', e)
      res.locals.error = e
      return res.status(500).json({ message: 'خطا در بررسی کد تخفیف' })
    }
  } else if (couponCode && String(couponCode).trim()) {
    const cleanCode = String(couponCode).trim().toUpperCase()
    const coupon = await prisma.coupon.findUnique({ where: { code: cleanCode } })
    if (coupon && coupon.active) {
      if (!coupon.expiresAt || new Date(coupon.expiresAt) > new Date()) {
        if (!coupon.maxUses || coupon.usedCount < coupon.maxUses) {
          if (coupon.percent) {
            discount = Math.round((subtotal * coupon.percent) / 100)
          } else if (coupon.amount) {
            discount = Math.min(coupon.amount, subtotal)
          }
          appliedCoupon = coupon
        }
      }
    }
  }

  const total = Math.max(0, subtotal - discount)

  // Check capacity and create the order under one lock per event: the PENDING
  // row created here is what holds the seat (lib/seats.js), so the count and
  // the insert must not interleave with another buyer's.
  let order
  try {
    order = await prisma.$transaction(async (tx) => {
      for (const e of events) {
        const key = e.key
        await lockSeats(tx, key)
        if (e.capacity == null) continue
        const { taken, paid } = await seatCounts(tx, key)
        if (taken >= e.capacity) {
          const err = new Error(
            paid >= e.capacity
              ? `ظرفیت «${e.title}» تکمیل شده است`
              : `صندلی‌های باقی‌مانده «${e.title}» در حال پرداخت توسط دیگران است؛ چند دقیقه دیگر دوباره تلاش کنید`,
          )
          err.status = 409
          throw err
        }
      }
      return tx.order.create({
        data: {
          userId,
          customerName,
          customerPhone,
          customerEmail: customerEmail || '',
          nationalCode: String(nationalCode).trim(),
          birthDate: String(birthDate).trim(),
          fatherName: String(fatherName).trim(),
          province: String(province).trim(),
          city: String(city).trim(),
          address: String(address).trim(),
          note: note || '',
          subtotal,
          discount,
          couponCode: crmCode || appliedCoupon?.code || null,
          total,
          ...tracking,
          items: { create: orderItems },
        },
        include: { items: true },
      })
    })
  } catch (err) {
    if (err.status === 409) return res.status(409).json({ message: err.message })
    // Express 4 does not catch a rejected async handler, so answer here.
    console.error('order create failed', err)
    res.locals.error = err
    return res.status(500).json({ message: 'خطا در ثبت سفارش' })
  }

  return chargeOrder(res, order, appliedCoupon)
}

// ---------- Zibal Callback ----------
router.get('/callback', async (req, res) => {
  const { trackId, success, status, orderId } = req.query
  const failRedirect = `${CLIENT_URL}/payment/result?status=failed&orderId=${encodeURIComponent(orderId || '')}`

  try {
    if (success !== '1' || !trackId) {
      // Abandoned or declined at the gateway. Keep the identifiers it sent back
      // rather than recording a bare FAILED with nothing to trace it by.
      if (orderId) {
        await prisma.order
          .update({
            where: { id: Number(orderId) },
            data: {
              status: 'FAILED',
              ...(trackId ? { trackId: String(trackId) } : {}),
              gatewayStatus: Number.isFinite(Number(status)) ? Number(status) : null,
              gatewayMessage: 'پرداخت در درگاه ناموفق بود یا توسط کاربر لغو شد',
              gatewayAt: new Date(),
            },
          })
          .catch(() => {})
      }
      logCheckoutError(req, { stage: 'callback', status, message: 'پرداخت در درگاه ناموفق بود یا توسط کاربر لغو شد', detail: req.query, orderId })
      return res.redirect(failRedirect)
    }

    const order = await prisma.order.findUnique({ where: { id: Number(orderId) } })
    if (!order) {
      logCheckoutError(req, { stage: 'callback', message: 'سفارش بازگشتی از درگاه یافت نشد', detail: req.query, orderId })
      return res.redirect(failRedirect)
    }
    if (order.status === 'PAID') {
      return res.redirect(`${CLIENT_URL}/payment/result?status=success&orderId=${order.id}`)
    }

    const merchant = await getSetting('zibalMerchant', ZIBAL_MERCHANT)
    const vres = await verifyPayment({ merchant, trackId })

    if ((vres.result === 100 || vres.result === 201) && vres.status === 1) {
      const paid = await prisma.order.update({
        where: { id: order.id },
        data: { status: 'PAID', paidAt: new Date(), ...gatewaySnapshot(vres) },
      })
      // A course's بیعانه goes on to the ERP; a paid ERP gathering gets its پرونده مالی
      // now. A failure of either is retried (services/erp.js).
      if (paid.consultationDay) await openPreRegistrationCase(paid)
      else if (paid.proformaId) await reportDeposit(paid)
      else await openGatheringCase(paid)
      if (order.couponCode) {
        await prisma.coupon.update({
          where: { code: order.couponCode },
          data: { usedCount: { increment: 1 } },
        }).catch(() => {})
      }
      return res.redirect(`${CLIENT_URL}/payment/result?status=success&orderId=${order.id}`)
    }

    // Verification refused. This is the case most worth recording: the buyer
    // may have been debited even though the order cannot be marked paid, and
    // the reference number below is how that gets reconciled.
    await prisma.order.update({
      where: { id: order.id },
      data: { status: 'FAILED', ...gatewaySnapshot(vres) },
    })
    logCheckoutError(req, { stage: 'verify', status: vres.result, message: vres.message || 'تأیید پرداخت رد شد', detail: { query: req.query, verify: vres }, orderId: order.id, user: { id: order.userId, phone: order.customerPhone } })
    return res.redirect(failRedirect)
  } catch (e) {
    console.error('payment callback error', e)
    logCheckoutError(req, { stage: 'callback', message: e.message, detail: { query: req.query, error: String(e.stack || e) }, orderId })
    return res.redirect(failRedirect)
  }
})

// ---------- Student Dashboard: My Registrations & Orders ----------
// See lib/registrations.js for what counts as a registration.
router.get('/my/registrations', authRequired, async (req, res) => {
  res.json(await registrationsOf(req.user.id))
})

router.get('/my/orders', authRequired, async (req, res) => {
  const orders = await prisma.order.findMany({
    where: { userId: req.user.id },
    include: { items: true },
    orderBy: { createdAt: 'desc' },
  })
  res.json(orders)
})

// ---------- Order Lookup (Public by ID) ----------
router.get('/:id', async (req, res) => {
  const order = await prisma.order.findUnique({
    where: { id: Number(req.params.id) },
    include: { items: true },
  })
  if (!order) return res.status(404).json({ message: 'سفارش یافت نشد' })
  res.json(order)
})

// ---------- Checkout errors the buyer's browser saw ----------
// Public on purpose (a signed-out buyer fails too); capped per IP so it cannot flood the table.
const clientReports = new Map()
router.post('/client-error', async (req, res) => {
  const ip = getClientIp(req)
  const now = Date.now()
  const entry = clientReports.get(ip)
  if (!entry || now > entry.until) clientReports.set(ip, { count: 1, until: now + 60 * 60 * 1000 })
  else if (++entry.count > 60) return res.status(429).json({ ok: false })
  if (clientReports.size > 10000) clientReports.clear()

  const userId = await getOptionalUserId(req)
  const user = userId ? await prisma.user.findUnique({ where: { id: userId }, select: { id: true } }) : null
  const { stage, status, message, detail } = req.body || {}
  await logCheckoutError(req, { source: 'client', stage: stage || 'unknown', status, message: message || '', detail, user })
  res.json({ ok: true })
})

router.get('/admin/errors', authRequired, allow('checkout-errors'), async (req, res) => {
  const rows = await prisma.checkoutError.findMany({ orderBy: { createdAt: 'desc' }, take: 300 })
  res.json(rows)
})

// ---------- Admin: List All Orders ----------
router.get('/admin/all', authRequired, allow('orders'), async (req, res) => {
  const orders = await prisma.order.findMany({
    orderBy: { createdAt: 'desc' },
    include: { items: true, user: { select: { id: true } } },
  })
  res.json(orders)
})

router.post('/:id/report-erp', authRequired, allow('orders'), async (req, res) => {
  const order = await prisma.order.findUnique({ where: { id: Number(req.params.id) } })
  if (order?.status !== 'PAID') return res.status(400).json({ message: 'این سفارش پرداخت‌شده نیست' })
  // A paid gathering with no پرونده مالی yet gets one first (services/erp.js).
  const result = order.consultationDay ? await openPreRegistrationCase(order) : order.proformaId ? await reportDeposit(order) : await openGatheringCase(order)
  if (!result.proformaId) return res.status(400).json({ message: result.erpError || 'این سفارش بیعانه‌ی دوره یا دورهمی ERP نیست' })
  res.json(result)
})

router.put('/:id/status', authRequired, allow('orders'), async (req, res) => {
  const { status } = req.body || {}
  const allowed = ['PENDING', 'PAID', 'FAILED', 'CANCELED']
  if (!allowed.includes(status)) return res.status(400).json({ message: 'وضعیت نامعتبر' })
  try {
    const order = await prisma.order.update({ where: { id: Number(req.params.id) }, data: { status } })
    res.json(order)
  } catch {
    res.status(404).json({ message: 'سفارش یافت نشد' })
  }
})

export default router
