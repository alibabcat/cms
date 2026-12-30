import { Router } from 'express'
import { randomBytes } from 'node:crypto'
import { prisma } from '../config.js'
import { authRequired, allow, getClientIp, sessionUser } from '../middleware/auth.js'
import { withIdentity } from '../lib/sso-account.js'
import { cleanAttribution, normalizeMobile } from '../services/crm.js'
import { syncQuestionnaireLead } from '../services/questionnaire-sync.js'
import { questionnaireStats } from '../lib/questionnaire-stats.js'
import { QUESTION_COUNT, answerCounts, assessmentReport, questionnaireSnapshot, scoreAnswers, validateAnswers } from '../lib/questionnaire.js'
import { linkVisitor, visitorJourney } from '../services/visitor-journey.js'
import { readLeadSettings } from '../lib/lead-settings.js'
import { sendQuestionnaireSms, readQuestionnaireSms, fillQuestionnaireSms } from '../lib/questionnaire-sms.js'
import { sendTextSms } from '../services/ippanel.js'
import { audit } from '../lib/audit.js'

const router = Router()

// Public lead forms are bot bait. This small in-memory bucket is not a security
// boundary, but it stops the common accidental/naive flood before it reaches the CRM.
const START_WINDOW_MS = 60 * 60_000
const START_LIMIT_PER_IP = 12
const startsByIp = new Map()

function startRateLimited(ip) {
  const now = Date.now()
  const rows = (startsByIp.get(ip) || []).filter((at) => now - at < START_WINDOW_MS)
  if (rows.length >= START_LIMIT_PER_IP) {
    startsByIp.set(ip, rows)
    return true
  }
  rows.push(now)
  startsByIp.set(ip, rows)
  if (startsByIp.size > 5000) startsByIp.clear()
  return false
}

function validEmail(email) {
  return !email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
}

function publicResult(completed, answers) {
  // The visitor sees their knowledge report (lib/questionnaire.js
  // assessmentReport). The sales score and lead temperature are sales data and
  // stay in the local admin row and the CRM.
  return { completed, report: answers ? assessmentReport(answers) : null }
}

/**
 * Name, phone and email are asked after the last question. Fields not sent
 * fall back to the row (a browser still running the older page sent them to
 * /start). Returns { contact } or { error }.
 */
function readContact(body, row) {
  const has = (k) => body && Object.prototype.hasOwnProperty.call(body, k)
  const name = (has('name') ? String(body.name || '') : row.name).trim().slice(0, 160)
  const phone = has('phone') ? normalizeMobile(body.phone) : row.phone
  const email = (has('email') ? String(body.email || '') : row.email).trim().slice(0, 160)
  if (name.length < 2) return { error: 'نام و نام خانوادگی را وارد کنید' }
  if (!/^09\d{9}$/.test(phone || '')) return { error: 'شماره موبایل معتبر نیست' }
  if (!validEmail(email)) return { error: 'ایمیل وارد شده معتبر نیست' }
  return { contact: { name, phone, email } }
}

async function ownedSubmission(req) {
  const id = Number(req.params.id)
  if (!Number.isInteger(id) || id <= 0) return null
  const token = String(req.body?.token || req.headers['x-questionnaire-token'] || '')
  if (!token) return null
  const submission = await prisma.questionnaireSubmission.findUnique({ where: { id } })
  return submission && submission.accessToken === token ? submission : null
}

function progressFields(answers) {
  const counts = answerCounts(answers)
  return {
    answers,
    answeredCount: counts.answered,
    progress: counts.progress,
  }
}

function scoreFields(score) {
  return {
    correctCount: score.correctCount,
    educationScore: score.educationScore,
    salesScore: score.salesScore,
    combinedScore: score.combinedScore,
    temperature: score.temperature,
  }
}

router.post('/start', async (req, res) => {
  const ip = getClientIp(req)
  if (startRateLimited(ip)) {
    return res.status(429).json({ message: 'تعداد تلاش‌ها بیش از حد مجاز است؛ کمی بعد دوباره تلاش کنید' })
  }

  // Contact details now come with /complete, after the questions. A browser
  // still on the older page sends them here; they are kept when valid.
  let name = String(req.body?.name || '').trim().slice(0, 160)
  let phone = normalizeMobile(req.body?.phone)
  let email = String(req.body?.email || '').trim().slice(0, 160)
  if (name.length < 2 || !/^09\d{9}$/.test(phone) || !validEmail(email)) {
    name = ''
    phone = ''
    email = ''
  }

  // A signed-in student's submission is tied to their account, so the admin
  // panel can show it under that user. A guest stays a row of typed contact data.
  const me = await sessionUser(req).catch(() => null)
  const userId = me?.id || null

  // The campaign (UTM), landing page and referrer the browser remembered from the
  // visitor's arrival, so sales can see which campaign brought each assessment.
  const attribution = cleanAttribution(req.body)
  const visitorId = attribution?.visitorId || ''
  if (userId && visitorId) linkVisitor(visitorId, userId)

  // Going back from question one fixes a typo in the contact details without
  // orphaning the draft: the browser proves ownership with its token and the
  // same row is updated instead of creating a second incomplete lead.
  const previousId = Number(req.body?.submissionId)
  const previousToken = String(req.body?.token || '')
  if (Number.isInteger(previousId) && previousId > 0 && previousToken) {
    const previous = await prisma.questionnaireSubmission.findUnique({ where: { id: previousId } })
    if (previous && previous.accessToken === previousToken && previous.status !== 'COMPLETED') {
      const contactChanged = Boolean(name) && (previous.name !== name || previous.phone !== phone || previous.email !== email)
      await prisma.questionnaireSubmission.update({
        where: { id: previous.id },
        data: {
          ...(name ? { name, phone, email } : {}),
          ip,
          userAgent: String(req.headers['user-agent'] || '').slice(0, 500),
          ...(userId ? { userId } : {}),
          ...(attribution && !previous.attribution ? { attribution } : {}),
          ...(visitorId && !previous.visitorId ? { visitorId } : {}),
          ...(contactChanged && previous.crmStatus === 'SYNCED' ? { crmStatus: 'PENDING', crmAttempts: 0, crmError: null } : {}),
        },
      })
      return res.json({ ok: true, id: previous.id, token: previous.accessToken, questionCount: QUESTION_COUNT, resumed: true })
    }
  }

  const submission = await prisma.questionnaireSubmission.create({
    data: {
      accessToken: randomBytes(32).toString('hex'),
      name,
      phone,
      email,
      userId,
      answers: {},
      ...(attribution ? { attribution } : {}),
      visitorId,
      ip,
      userAgent: String(req.headers['user-agent'] || '').slice(0, 500),
    },
  })

  res.status(201).json({
    ok: true,
    id: submission.id,
    token: submission.accessToken,
    questionCount: QUESTION_COUNT,
  })
})

router.post('/:id/progress', async (req, res) => {
  const submission = await ownedSubmission(req)
  if (!submission) return res.status(404).json({ message: 'پرسشنامه یافت نشد' })
  if (submission.status === 'COMPLETED') return res.status(409).json({ message: 'این پرسشنامه قبلاً تکمیل شده است' })

  const validation = validateAnswers(req.body?.answers || {}, { complete: false })
  if (!validation.ok) return res.status(400).json({ message: validation.errors[0], errors: validation.errors })

  // A final submit can race the fire-and-forget progress save of the last
  // answer. The conditional write makes sure that late progress never turns a
  // completed questionnaire back into an in-progress one.
  const written = await prisma.questionnaireSubmission.updateMany({
    where: { id: submission.id, status: { not: 'COMPLETED' } },
    data: {
      ...progressFields(validation.answers),
      status: 'IN_PROGRESS',
      // More answers after an incomplete lead has already reached the CRM are a
      // new CRM update, not just local draft noise.
      crmStatus: submission.crmStatus === 'SYNCED' ? 'PENDING' : submission.crmStatus,
      ...(submission.crmStatus === 'SYNCED' ? { crmAttempts: 0 } : {}),
    },
  })
  if (!written.count) return res.status(409).json({ message: 'این پرسشنامه قبلاً تکمیل شده است' })
  const updated = await prisma.questionnaireSubmission.findUnique({ where: { id: submission.id } })

  res.json({ ok: true, progress: updated.progress, answeredCount: updated.answeredCount })
})

router.post('/:id/abandon', async (req, res) => {
  const submission = await ownedSubmission(req)
  if (!submission) return res.status(404).json({ message: 'پرسشنامه یافت نشد' })
  if (submission.status === 'COMPLETED') return res.json({ ok: true, completed: true })

  const validation = validateAnswers(req.body?.answers || submission.answers || {}, { complete: false })
  if (!validation.ok) return res.status(400).json({ message: validation.errors[0], errors: validation.errors })

  const score = scoreAnswers(validation.answers, (await readLeadSettings()).questionnaire)
  const written = await prisma.questionnaireSubmission.updateMany({
    where: { id: submission.id, status: { not: 'COMPLETED' } },
    data: {
      ...progressFields(validation.answers),
      ...scoreFields(score),
      status: 'ABANDONED',
      abandonedAt: submission.abandonedAt || new Date(),
      // Contact details are asked after the last question, so a draft left
      // before that has no phone: it stays a local row and never reaches the CRM.
      ...(submission.phone
        ? { crmStatus: 'PENDING', crmAttempts: 0, crmError: null }
        : { crmStatus: 'SKIPPED', crmError: 'بدون اطلاعات تماس' }),
    },
  })
  if (!written.count) return res.json({ ok: true, completed: true })
  const updated = await prisma.questionnaireSubmission.findUnique({ where: { id: submission.id } })

  if (updated.phone) await syncQuestionnaireLead(updated)
  res.json({ ok: true })
})

router.post('/:id/complete', async (req, res) => {
  const submission = await ownedSubmission(req)
  if (!submission) return res.status(404).json({ message: 'پرسشنامه یافت نشد' })

  const validation = validateAnswers(req.body?.answers || {}, { complete: true })
  if (!validation.ok) return res.status(400).json({ message: validation.errors[0], errors: validation.errors })

  const { contact, error: contactError } = readContact(req.body, submission)
  if (contactError && submission.status !== 'COMPLETED') return res.status(400).json({ message: contactError, field: 'contact' })
  const me = submission.userId ? null : await sessionUser(req).catch(() => null)
  // A draft started before attribution was recorded picks it up here.
  const sent = cleanAttribution(req.body)
  const attribution = submission.attribution ? null : sent
  const visitorId = submission.visitorId ? '' : sent?.visitorId || ''
  if (me?.id && sent?.visitorId) linkVisitor(sent.visitorId, me.id)

  const score = scoreAnswers(validation.answers, (await readLeadSettings()).questionnaire)
  // Completion is idempotent: a retried or double-clicked final submit must not
  // reset the CRM state and send the same lead a second time.
  const written = await prisma.questionnaireSubmission.updateMany({
    where: { id: submission.id, status: { not: 'COMPLETED' } },
    data: {
      ...progressFields(validation.answers),
      ...scoreFields(score),
      ...contact,
      ...(me?.id ? { userId: me.id } : {}),
      ...(attribution ? { attribution } : {}),
      ...(visitorId ? { visitorId } : {}),
      progress: 100,
      status: 'COMPLETED',
      completedAt: submission.completedAt || new Date(),
      crmStatus: 'PENDING',
      crmAttempts: 0,
      crmError: null,
    },
  })

  if (!written.count) {
    const existing = await prisma.questionnaireSubmission.findUnique({ where: { id: submission.id } })
    return res.json({
      ok: true,
      alreadyCompleted: true,
      result: publicResult(true, existing?.answers && typeof existing.answers === 'object' ? existing.answers : validation.answers),
      crm: { status: existing?.crmStatus || 'PENDING', synced: existing?.crmStatus === 'SYNCED' },
    })
  }

  const updated = await prisma.questionnaireSubmission.findUnique({ where: { id: submission.id } })
  // Only the request that completed the row gets here, so the SMS goes out once.
  // Not awaited: a slow SMS gateway must not hold up the visitor's result page.
  sendQuestionnaireSms(updated)
  const crm = await syncQuestionnaireLead(updated)
  res.json({
    ok: true,
    result: publicResult(true, validation.answers),
    crm: { status: crm.status, synced: crm.status === 'SYNCED' },
  })
})

// ---------- Admin ----------
const ADMIN_LIST_FIELDS = {
  id: true,
  name: true,
  phone: true,
  email: true,
  userId: true,
  user: { select: { id: true, ssoId: true } },
  status: true,
  answeredCount: true,
  progress: true,
  correctCount: true,
  educationScore: true,
  salesScore: true,
  combinedScore: true,
  temperature: true,
  attribution: true,
  crmStatus: true,
  crmAttempts: true,
  crmSyncedAt: true,
  crmError: true,
  smsSentAt: true,
  smsError: true,
  smsCount: true,
  smsFailures: true,
  createdAt: true,
  updatedAt: true,
  completedAt: true,
  abandonedAt: true,
}

/** A mobile number in the forms an order may have stored it in: 09…, 9…, 989…, +989…. */
function phoneForms(phone) {
  const local = normalizeMobile(phone)
  if (!/^09\d{9}$/.test(local)) return []
  const bare = local.slice(1)
  return [local, bare, `98${bare}`, `+98${bare}`]
}

/**
 * Adds `deposit` to each row: the latest paid بیعانه (a PAID order for an ERP course,
 * a course's deposit or a pre-registration's), found by the submitter's account or by
 * the phone typed into the questionnaire, or null.
 */
async function withDeposits(rows) {
  const userIds = [...new Set(rows.map((r) => r.userId).filter(Boolean))]
  const phones = [...new Set(rows.flatMap((r) => phoneForms(r.phone)))]
  if (!userIds.length && !phones.length) return rows.map((r) => ({ ...r, deposit: null }))
  const orders = await prisma.order.findMany({
    where: {
      status: 'PAID',
      total: { gt: 0 },
      items: { some: { erpProductId: { not: null } } },
      OR: [
        ...(userIds.length ? [{ userId: { in: userIds } }] : []),
        ...(phones.length ? [{ customerPhone: { in: phones } }] : []),
      ],
    },
    orderBy: { paidAt: 'desc' },
    select: { id: true, userId: true, customerPhone: true, total: true, paidAt: true, items: { select: { title: true } } },
  })
  const byUser = new Map()
  const byPhone = new Map()
  for (const o of orders) {
    const deposit = { orderId: o.id, total: o.total, paidAt: o.paidAt, title: o.items.map((i) => i.title).join('، ') }
    if (o.userId && !byUser.has(o.userId)) byUser.set(o.userId, deposit)
    const phone = normalizeMobile(o.customerPhone)
    if (phone && !byPhone.has(phone)) byPhone.set(phone, deposit)
  }
  return rows.map((r) => ({ ...r, deposit: (r.userId && byUser.get(r.userId)) || byPhone.get(normalizeMobile(r.phone)) || null }))
}

function adminId(req) {
  const id = Number(req.params.id)
  return Number.isInteger(id) && id > 0 ? id : null
}

// Whether a mobile number has a completed questionnaire. Asked server to server
// by the class site (livekit) before it lets a visitor into a public webinar
// that requires the questionnaire, with an API token. Says only yes or no and
// when: no answers, scores or names leave through here.
router.get('/completed', authRequired, allow('questionnaires'), async (req, res) => {
  const phone = normalizeMobile(req.query.phone)
  if (!/^09\d{9}$/.test(phone)) return res.status(400).json({ message: 'شماره موبایل معتبر نیست' })
  const row = await prisma.questionnaireSubmission.findFirst({
    where: { phone, status: 'COMPLETED' },
    orderBy: { completedAt: 'desc' },
    select: { completedAt: true },
  })
  res.json({ completed: Boolean(row), completedAt: row?.completedAt ?? null })
})

router.get('/admin/all', authRequired, allow('questionnaires'), async (req, res) => {
  const rows = await prisma.questionnaireSubmission.findMany({
    orderBy: { createdAt: 'desc' },
    take: 500,
    select: ADMIN_LIST_FIELDS,
  })
  res.json(await withDeposits(rows))
})

// ---------- The completion SMS from the questionnaire table ----------
// Defined before /admin/:id, which would otherwise take «sms-settings» for an id.
const realAdminOnly = (req, res, next) =>
  req.user?.isApiToken ? res.status(403).json({ message: 'ارسال پیامک فقط از پنل مدیریت امکان‌پذیر است' }) : next()

// Whether the SMS goes out on completion, and whether a text is set to send.
router.get('/admin/sms-settings', authRequired, allow('questionnaires'), async (req, res) => {
  const cfg = await readQuestionnaireSms()
  res.json({ enabled: cfg.enabled, hasText: Boolean(cfg.text) })
})

// Switches automatic sending on or off. The text and link stay in settings.
router.put('/admin/sms-settings', authRequired, allow('questionnaires'), realAdminOnly, async (req, res) => {
  const enabled = req.body?.enabled === true
  const cfg = await readQuestionnaireSms()
  if (enabled && !cfg.text) return res.status(400).json({ message: 'ابتدا متن پیامک را در تنظیمات ← پیامک پرسشنامه وارد کنید' })
  const value = enabled ? 'true' : 'false'
  await prisma.setting.upsert({ where: { key: 'questionnaireSmsEnabled' }, update: { value }, create: { key: 'questionnaireSmsEnabled', value } })
  await audit(req, 'settings.update', 'settings', '', `questionnaireSmsEnabled=${value}`)
  res.json({ enabled, hasText: Boolean(cfg.text) })
})

// Sends the SMS now to one submitter: one who has not had it (missed while it was off, or
// failed), or, with { again: true }, a resend to one who already did.
router.post('/admin/:id/sms', authRequired, allow('questionnaires'), realAdminOnly, async (req, res) => {
  const id = adminId(req)
  const row = id ? await prisma.questionnaireSubmission.findUnique({ where: { id } }) : null
  if (!row) return res.status(404).json({ message: 'پرسشنامه یافت نشد' })
  if (row.status !== 'COMPLETED') return res.status(400).json({ message: 'پیامک فقط برای پرسشنامه‌ی تکمیل‌شده ارسال می‌شود' })
  if (!row.phone) return res.status(400).json({ message: 'این پرسشنامه شماره تماس ندارد' })
  const again = req.body?.again === true
  if (row.smsSentAt && !again) return res.status(409).json({ message: 'پیامک قبلاً برای این شخص ارسال شده است' })
  if (!(await readQuestionnaireSms()).text) return res.status(400).json({ message: 'ابتدا متن پیامک را در تنظیمات ← پیامک پرسشنامه وارد کنید' })
  const r = await sendQuestionnaireSms(row, { manual: true, again })
  const updated = await prisma.questionnaireSubmission.findUnique({ where: { id }, select: ADMIN_LIST_FIELDS })
  if (!r.sent) return res.status(502).json({ message: `پیامک ارسال نشد: ${r.error || 'خطای نامشخص'}`, submission: updated })
  await audit(req, again ? 'questionnaire.sms.resend' : 'questionnaire.sms', 'questionnaire', String(id), row.phone)
  res.json({ ok: true, submission: updated })
})

// The completion SMS as set now (lib/questionnaire-sms.js), sent to one number to try it.
// Real SMS: only a signed-in admin, never an API token.
router.post('/admin/sms-test', authRequired, allow('questionnaires'), realAdminOnly, async (req, res) => {
  const phone = normalizeMobile(req.body?.phone)
  if (!/^09\d{9}$/.test(phone)) return res.status(400).json({ message: 'شماره موبایل معتبر نیست' })
  const cfg = await readQuestionnaireSms()
  if (!cfg.text) return res.status(400).json({ message: 'متن پیامک خالی است؛ ابتدا آن را ذخیره کنید' })
  const r = await sendTextSms(phone, fillQuestionnaireSms(cfg.text, { name: String(req.body?.name || ''), link: cfg.link }))
  if (!r.sent) return res.status(502).json({ message: `پیامک ارسال نشد: ${r.error || 'خطای نامشخص'}` })
  res.json({ ok: true })
})

// The charts above the admin table, over every submission (the table loads
// only the latest 500). `days` is the length of the daily trend.
router.get('/admin/stats', authRequired, allow('questionnaires'), async (req, res) => {
  const days = Math.min(365, Math.max(7, Number(req.query.days) || 30))
  const rows = await prisma.questionnaireSubmission.findMany({
    select: {
      status: true,
      answeredCount: true,
      educationScore: true,
      salesScore: true,
      combinedScore: true,
      temperature: true,
      crmStatus: true,
      attribution: true,
      createdAt: true,
      completedAt: true,
      answers: true,
    },
  })
  res.json(questionnaireStats(rows, { days }))
})

// One submission with every question, the chosen answer and, for the test
// questions, whether it was correct. A signed-in submitter's account is read
// live from the SSO (this site keeps no copy of who people are).
router.get('/admin/:id', authRequired, allow('questionnaires'), async (req, res) => {
  const id = adminId(req)
  if (!id) return res.status(404).json({ message: 'پرسشنامه یافت نشد' })
  const row = await prisma.questionnaireSubmission.findUnique({
    where: { id },
    select: { ...ADMIN_LIST_FIELDS, answers: true, ip: true, user: true, visitorId: true },
  })
  if (!row) return res.status(404).json({ message: 'پرسشنامه یافت نشد' })

  const answers = row.answers && typeof row.answers === 'object' ? row.answers : {}
  const snapshot = questionnaireSnapshot(answers, scoreAnswers(answers, (await readLeadSettings()).questionnaire), row)
  let account = null
  if (row.user) {
    const identity = await withIdentity(row.user).catch(() => null)
    account = {
      id: row.user.id,
      ssoId: row.user.ssoId,
      createdAt: row.user.createdAt,
      name: identity?.name || '',
      phone: identity?.phone || null,
      email: identity?.email || null,
    }
  }
  // The pages and campaigns before this questionnaire, from this browser and any other
  // the account signed in from.
  const journey = await visitorJourney({ visitorIds: [row.visitorId, row.attribution?.visitorId].filter(Boolean), userId: row.userId || undefined })
  const { answers: _a, user: _u, ...rest } = row
  res.json({ ...rest, account, journey, questions: snapshot.questions, report: row.status === 'COMPLETED' ? assessmentReport(answers) : null })
})

// Send one lead to the CRM again, whatever its earlier outcome. The attempt
// counter restarts so the background sweeper may retry it too if this fails.
router.post('/admin/:id/resend', authRequired, allow('questionnaires'), async (req, res) => {
  const id = adminId(req)
  if (!id) return res.status(404).json({ message: 'پرسشنامه یافت نشد' })
  const row = await prisma.questionnaireSubmission.findUnique({ where: { id } })
  if (!row) return res.status(404).json({ message: 'پرسشنامه یافت نشد' })
  if (!row.phone) return res.status(400).json({ message: 'این پرسشنامه شماره تماس ندارد و به CRM ارسال نمی‌شود' })

  const reset = await prisma.questionnaireSubmission.update({
    where: { id },
    data: { crmAttempts: 0, crmError: null },
  })
  const result = await syncQuestionnaireLead(reset)
  const updated = await prisma.questionnaireSubmission.findUnique({ where: { id }, select: ADMIN_LIST_FIELDS })
  res.json({ ok: result.ok, status: result.status, submission: updated })
})

// Every lead whose CRM send failed, sent again one by one.
router.post('/admin/resend-failed', authRequired, allow('questionnaires'), async (req, res) => {
  const due = await prisma.questionnaireSubmission.findMany({
    where: { crmStatus: { in: ['FAILED', 'INVALID'] }, phone: { not: '' } },
    orderBy: { updatedAt: 'asc' },
    take: 100,
  })
  let sent = 0
  let failed = 0
  for (const row of due) {
    const reset = await prisma.questionnaireSubmission.update({
      where: { id: row.id },
      data: { crmAttempts: 0, crmError: null },
    })
    const result = await syncQuestionnaireLead(reset)
    if (result.ok) sent += 1
    else failed += 1
  }
  res.json({ checked: due.length, sent, failed })
})

export default router
