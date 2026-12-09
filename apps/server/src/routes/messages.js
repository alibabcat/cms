import { Router } from 'express'
import { prisma } from '../config.js'
import { authRequired, adminOnly } from '../middleware/auth.js'
import { cleanUtm } from '../services/crm.js'
import { syncContactMessage } from '../services/contact-sync.js'

const router = Router()

function text(value, max) {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : null
}

router.post('/', async (req, res) => {
  const { name, phone, message, email, subject, source, utm, landingPage, referrer } = req.body || {}
  const cleanName = String(name || '').trim()
  const cleanPhone = String(phone || '').trim()
  const cleanMessage = String(message || '').trim()
  const cleanSubject = String(subject || '').trim()

  if (!cleanName || !cleanPhone || !cleanMessage) {
    return res.status(400).json({ message: 'نام، شماره تماس و پیام الزامی هستند' })
  }

  const attribution = {
    ...(cleanUtm(utm) ? { utm: cleanUtm(utm) } : {}),
    ...(text(landingPage, 500) ? { landingPage: text(landingPage, 500) } : {}),
    ...(text(referrer, 500) ? { referrer: text(referrer, 500) } : {}),
  }

  // 1. Save locally first, with everything the CRM needs, so a failed send can be retried.
  let msg
  try {
    msg = await prisma.message.create({
      data: {
        name: cleanName,
        phone: cleanPhone,
        message: cleanMessage,
        email: text(email, 200),
        subject: text(cleanSubject, 200),
        form: text(source, 200),
        attribution: Object.keys(attribution).length ? attribution : undefined,
        crmStatus: 'PENDING',
      },
    })
  } catch (err) {
    console.error('[messages] could not save contact message:', err.message)
    return res.status(500).json({ message: 'ثبت پیام انجام نشد؛ لطفاً دوباره تلاش کنید.' })
  }

  // 2. Send it to the CRM. A failure is written on the row and retried by
  // retryUnsyncedMessages; the visitor's message is safe either way.
  const crm = await syncContactMessage(msg)

  if (crm.crm?.duplicate) {
    return res.status(200).json({
      ok: true,
      id: msg.id,
      duplicate: true,
      message: 'اطلاعات شما قبلاً در سامانه ما ثبت شده است؛ درخواست شما برای پیگیری مجدد به کارشناسان ارسال شد و به‌زودی با شما تماس خواهند گرفت.',
    })
  }

  res.status(201).json({
    ok: true,
    id: msg.id,
    message: 'پیام شما با موفقیت دریافت شد و کارشناسان ما به زودی با شما تماس خواهند گرفت.',
  })
})

router.get('/admin/all', authRequired, adminOnly, async (req, res) => {
  const messages = await prisma.message.findMany({ orderBy: { createdAt: 'desc' } })
  res.json(messages)
})

// Staff can resend a message the CRM refused or that ran out of automatic attempts.
router.post('/:id/crm-sync', authRequired, adminOnly, async (req, res) => {
  try {
    const message = await prisma.message.findUnique({ where: { id: Number(req.params.id) } })
    if (!message) return res.status(404).json({ message: 'پیام یافت نشد' })
    const result = await syncContactMessage(message)
    res.json(await prisma.message.findUnique({ where: { id: message.id } }) ?? { ...message, crmStatus: result.status })
  } catch (err) {
    res.status(500).json({ message: err.message || 'ارسال به CRM انجام نشد' })
  }
})

router.put('/:id/read', authRequired, adminOnly, async (req, res) => {
  try {
    const message = await prisma.message.update({ where: { id: Number(req.params.id) }, data: { read: true } })
    res.json(message)
  } catch {
    res.status(404).json({ message: 'پیام یافت نشد' })
  }
})

router.delete('/:id', authRequired, adminOnly, async (req, res) => {
  try {
    await prisma.message.delete({ where: { id: Number(req.params.id) } })
    res.json({ ok: true })
  } catch {
    res.status(404).json({ message: 'پیام یافت نشد' })
  }
})

export default router
