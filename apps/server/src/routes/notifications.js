import { Router } from 'express'
import { prisma } from '../config.js'
import { authRequired, allow } from '../middleware/auth.js'
import { getEventById, getPublishedEvents, isRegistrationClosed, isSoldOut } from '../lib/catalogue.js'
import { sendTextSms, normalizePhone, isValidIranMobile } from '../services/ippanel.js'

const router = Router()

// --- User endpoints ---

// List own notifications
router.get('/my', authRequired, async (req, res) => {
  const notifications = await prisma.notification.findMany({
    where: { userId: req.user.id },
    orderBy: { createdAt: 'desc' },
  })
  res.json(notifications)
})

// Mark a notification as read
router.put('/:id/read', authRequired, async (req, res) => {
  const notif = await prisma.notification.findUnique({ where: { id: Number(req.params.id) } })
  if (!notif || notif.userId !== req.user.id) {
    return res.status(404).json({ message: 'اطلاعیه یافت نشد' })
  }
  const updated = await prisma.notification.update({
    where: { id: notif.id },
    data: { read: true },
  })
  res.json(updated)
})

// Mark all as read
router.put('/my/read-all', authRequired, async (req, res) => {
  await prisma.notification.updateMany({
    where: { userId: req.user.id, read: false },
    data: { read: true },
  })
  res.json({ ok: true })
})

// --- Admin endpoints ---

// Send a notification to a specific user
router.post('/', authRequired, allow('notifications'), async (req, res) => {
  const { userId, title, message, category } = req.body || {}
  if (!userId || !title || !message) {
    return res.status(400).json({ message: 'کاربر، عنوان و متن الزامی است' })
  }
  const notif = await prisma.notification.create({
    data: {
      userId: Number(userId),
      title: String(title).slice(0, 200),
      message: String(message).slice(0, 2000),
      category: String(category || 'general').slice(0, 50),
    },
  })
  res.status(201).json(notif)
})

// Broadcast to all users who have at least one PAID order (students)
router.post('/broadcast/students', authRequired, allow('notifications'), async (req, res) => {
  const { title, message, category } = req.body || {}
  if (!title || !message) {
    return res.status(400).json({ message: 'عنوان و متن الزامی است' })
  }
  const students = await prisma.user.findMany({
    where: { orders: { some: { status: 'PAID' } } },
    select: { id: true },
  })
  if (!students.length) {
    return res.json({ ok: true, sent: 0 })
  }
  await prisma.notification.createMany({
    data: students.map((s) => ({
      userId: s.id,
      title: String(title).slice(0, 200),
      message: String(message).slice(0, 2000),
      category: String(category || 'general').slice(0, 50),
    })),
  })
  res.json({ ok: true, sent: students.length })
})

// Broadcast to all users
router.post('/broadcast/all', authRequired, allow('notifications'), async (req, res) => {
  const { title, message, category } = req.body || {}
  if (!title || !message) {
    return res.status(400).json({ message: 'عنوان و متن الزامی است' })
  }
  const users = await prisma.user.findMany({ select: { id: true } })
  if (!users.length) {
    return res.json({ ok: true, sent: 0 })
  }
  await prisma.notification.createMany({
    data: users.map((u) => ({
      userId: u.id,
      title: String(title).slice(0, 200),
      message: String(message).slice(0, 2000),
      category: String(category || 'general').slice(0, 50),
    })),
  })
  res.json({ ok: true, sent: users.length })
})

// ---------- SMS to a gathering's paid buyers ----------
//
// Sends a free-text SMS (ippanel) to everyone holding a PAID seat at a
// gathering, once its registration is over. Real messages to real customers,
// so: only a signed-in admin (never an API token), only after sales closed,
// a test send to the admin's own phone first, and every number that got the
// message is recorded so a double click or a retry after an error never
// sends anyone the same SMS twice.

const smsKey = (eventId) => `eventSms:${eventId}`
const sendingNow = new Set()

// Test sends per admin in the last hour (in memory; resets on restart, which
// is fine for a guard against accidents rather than abuse).
const TEST_LIMIT = 20
const testSends = new Map()
function allowTestSend(userId) {
  const now = Date.now()
  const recent = (testSends.get(userId) || []).filter((t) => now - t < 60 * 60 * 1000)
  if (recent.length >= TEST_LIMIT) return false
  recent.push(now)
  testSends.set(userId, recent)
  return true
}

function realAdminOnly(req, res, next) {
  if (req.user?.isApiToken) return res.status(403).json({ message: 'ارسال پیامک فقط از پنل مدیریت امکان‌پذیر است' })
  next()
}

async function smsLog(eventId) {
  const row = await prisma.setting.findUnique({ where: { key: smsKey(eventId) } }).catch(() => null)
  try {
    return row ? JSON.parse(row.value) : { sent: {} }
  } catch {
    return { sent: {} }
  }
}

async function saveSmsLog(eventId, log) {
  const value = JSON.stringify(log)
  await prisma.setting.upsert({ where: { key: smsKey(eventId) }, update: { value }, create: { key: smsKey(eventId), value } })
}

/** One entry per phone: the name from that phone's most recent paid order. */
async function eventBuyers(event) {
  const orders = await prisma.order.findMany({
    where: { status: 'PAID', items: { some: event.key } },
    select: { customerName: true, customerPhone: true, paidAt: true },
    orderBy: { paidAt: 'desc' },
  })
  const byPhone = new Map()
  for (const o of orders) {
    const phone = normalizePhone(o.customerPhone)
    if (phone && !byPhone.has(phone)) byPhone.set(phone, { phone, name: (o.customerName || '').trim() })
  }
  return Array.from(byPhone.values())
}

// The gathering's own date and time, as the site shows them (Persian
// calendar, Tehran time), so the SMS text never carries a stale date.
const TZ = 'Asia/Tehran'
function eventDate(iso) {
  if (!iso) return ''
  const parts = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: TZ,
  }).formatToParts(new Date(iso))
  const get = (type) => parts.find((p) => p.type === type)?.value || ''
  return [get('weekday'), get('day'), get('month'), get('year')].filter(Boolean).join(' ')
}
const clock = (iso) => (iso ? new Intl.DateTimeFormat('fa-IR', { hour: '2-digit', minute: '2-digit', timeZone: TZ }).format(new Date(iso)) : '')
function eventTime(event) {
  if (event.timeLabel) return event.timeLabel
  if (event.noTime) return ''
  const from = clock(event.startsAt)
  const to = clock(event.endsAt)
  return from && to ? `${from} تا ${to}` : from
}

/** {title} {date} {time} {when}: filled from the gathering as it is now. */
function eventVars(event) {
  const date = eventDate(event.startsAt)
  const time = eventTime(event)
  const when = [date, time && !event.timeLabel ? `ساعت ${time}` : time].filter(Boolean).join('، ')
  return { title: event.title || '', date, time, when }
}

const fill = (template, buyer, vars = {}) =>
  String(template)
    .replaceAll('{name}', buyer.name || 'دوست')
    .replaceAll('{title}', vars.title || '')
    .replaceAll('{date}', vars.date || '')
    .replaceAll('{time}', vars.time || '')
    .replaceAll('{when}', vars.when || '')
    .trim()

// The gatherings the panel can message: events.json's and the ERP's.
router.get('/event-sms', authRequired, allow('notifications'), async (req, res) => {
  res.json((await getPublishedEvents()).map((e) => ({ id: e.id, title: e.title })))
})

router.get('/event-sms/:eventId', authRequired, allow('notifications'), async (req, res) => {
  const event = await getEventById(req.params.eventId)
  if (!event) return res.status(404).json({ message: 'دورهمی یافت نشد' })
  try {
    const [buyers, log] = await Promise.all([eventBuyers(event), smsLog(event.id)])
    res.json({
      eventId: event.id,
      title: event.title,
      // For the panel's suggested text: the date and time of this gathering.
      startsAt: event.startsAt,
      timeLabel: event.timeLabel || '',
      noTime: !!event.noTime,
      // What {title} {date} {time} {when} become in this gathering's SMS.
      vars: eventVars(event),
      closed: isSoldOut(event) || isRegistrationClosed(event),
      recipients: buyers.length,
      alreadySent: buyers.filter((b) => log.sent[b.phone]).length,
      lastMessage: log.lastMessage || '',
    })
  } catch (err) {
    console.error('event-sms summary failed', err)
    res.status(500).json({ message: 'خطا در دریافت فهرست خریداران' })
  }
})

router.post('/event-sms/:eventId', authRequired, allow('notifications'), realAdminOnly, async (req, res) => {
  const event = await getEventById(req.params.eventId)
  if (!event) return res.status(404).json({ message: 'دورهمی یافت نشد' })
  const message = String(req.body?.message || '').trim()
  if (message.length < 10) return res.status(400).json({ message: 'متن پیامک را وارد کنید' })
  if (message.length > 600) return res.status(400).json({ message: 'متن پیامک بیش از حد طولانی است' })

  // Test: to the number the admin typed, or their own phone. Any time, but
  // capped so a stuck button can't spray real SMS.
  if (req.body?.test) {
    const typed = String(req.body?.testPhone || '').trim()
    const target = typed ? normalizePhone(typed) : normalizePhone(req.user.phone)
    if (!target) return res.status(400).json({ message: 'شماره‌ای برای ارسال آزمایشی وارد کنید' })
    if (!isValidIranMobile(target)) return res.status(400).json({ message: 'شماره موبایل وارد شده معتبر نیست (مثال: ۰۹۱۲۳۴۵۶۷۸۹)' })
    if (!allowTestSend(req.user.id)) {
      return res.status(429).json({ message: 'سقف ارسال آزمایشی (۲۰ پیامک در ساعت) پر شده است؛ کمی بعد دوباره امتحان کنید' })
    }
    // The admin's own name for their own phone; a sample name for anyone else.
    const name = typed && target !== normalizePhone(req.user.phone) ? 'علی محمدی' : req.user.name
    const r = await sendTextSms(target, fill(message, { name }, eventVars(event)))
    if (!r.sent && r.provider !== 'console') return res.status(502).json({ message: `ارسال ناموفق بود: ${r.error}` })
    return res.json({ test: true, sent: r.sent ? 1 : 0, provider: r.provider, to: target })
  }

  if (!(isSoldOut(event) || isRegistrationClosed(event))) {
    return res.status(400).json({ message: 'ارسال به خریداران پس از پایان زمان ثبت‌نام دورهمی فعال می‌شود' })
  }
  if (sendingNow.has(event.id)) return res.status(409).json({ message: 'ارسال در حال انجام است' })
  sendingNow.add(event.id)

  try {
    const [buyers, log] = await Promise.all([eventBuyers(event), smsLog(event.id)])
    const vars = eventVars(event)
    log.lastMessage = message
    let sent = 0
    let skipped = 0
    const failed = []
    for (const b of buyers) {
      if (log.sent[b.phone]) {
        skipped++
        continue
      }
      const r = await sendTextSms(b.phone, fill(message, b, vars))
      if (r.sent) {
        log.sent[b.phone] = new Date().toISOString()
        sent++
        // Saved as we go: a crash halfway must not re-send to the first half.
        await saveSmsLog(event.id, log)
      } else {
        failed.push({ phone: b.phone, error: r.error })
      }
    }
    await saveSmsLog(event.id, log)
    res.json({ sent, skipped, failed: failed.length, failures: failed.slice(0, 20), total: buyers.length })
  } catch (err) {
    console.error('event-sms send failed', err)
    res.status(500).json({ message: 'خطا در ارسال پیامک‌ها' })
  } finally {
    sendingNow.delete(event.id)
  }
})

export default router
