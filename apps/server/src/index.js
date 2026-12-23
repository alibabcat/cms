import express from 'express'
import Layer from 'express/lib/router/layer.js'
import cors from 'cors'
import path from 'path'
import { fileURLToPath } from 'url'
import { PORT, SITE_ORIGINS } from './config.js'
import { serveFromBucket, s3Enabled, S3 } from './lib/storage.js'
import { retryUnreportedDeposits } from './services/erp.js'
import authRoutes from './routes/auth.js'
import articleRoutes from './routes/articles.js'
import orderRoutes from './routes/orders.js'
import settingRoutes from './routes/settings.js'
import uploadRoutes from './routes/uploads.js'
import statsRoutes from './routes/stats.js'
import messageRoutes from './routes/messages.js'
import tokenRoutes from './routes/tokens.js'
import couponRoutes from './routes/coupons.js'
import scheduleRoutes from './routes/schedule.js'
import notificationRoutes from './routes/notifications.js'
import userRoutes from './routes/users.js'
import eventRoutes from './routes/events.js'
import serviceRoutes from './routes/service.js'
import ssoRoutes from './routes/sso.js'
import handoffRoutes from './routes/handoff.js'
import otpRoutes from './routes/otp.js'
import questionnaireRoutes from './routes/questionnaire.js'
import leadRoutes from './routes/leads.js'
import instructorRoutes from './routes/instructors.js'
import studentRoutes from './routes/students.js'
import analyticsRoutes, { ingestEvents } from './routes/analytics.js'
import linkRoutes from './routes/links.js'
import staffRoutes from './routes/staff.js'
import panelUserRoutes from './routes/panel-users.js'
import { syncStaleQuestionnaireLeads } from './services/questionnaire-sync.js'
import { retryUnsyncedMessages } from './services/contact-sync.js'
import { pushLeadScoresToCrm } from './services/lead-score-crm.js'
import { retryUnsentQuestionnaireSms } from './lib/questionnaire-sms.js'

// Express 4 drops a rejected async handler, and Node then exits on the unhandled
// rejection: one failing route took the whole API down. Hand it to the error handler.
const handleRequest = Layer.prototype.handle_request
Layer.prototype.handle_request = function (req, res, next) {
  if (this.handle.length > 3) return handleRequest.call(this, req, res, next)
  try {
    const result = this.handle(req, res, next)
    if (typeof result?.catch === 'function') result.catch(next)
  } catch (err) {
    next(err)
  }
}

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const app = express()

app.use(cors({ origin: [...SITE_ORIGINS, 'http://localhost:3000', 'http://127.0.0.1:3000'], credentials: true }))
app.use(express.json({ limit: '2mb' }))

// uploaded files
app.use('/uploads', express.static(path.join(__dirname, '..', 'uploads')))
// Then the S3-compatible bucket, when one is configured (lib/storage.js).
app.use('/uploads', serveFromBucket)

// Student sign-in through the KiaWosch SSO; see routes/sso.js.
app.use('/api/auth/sso', ssoRoutes)
// Carrying a sign-in between kiawosch.com and kiawosch.co; see routes/handoff.js.
app.use('/api/auth/handoff', handoffRoutes)
// Checkout's in-page sign-in by SMS code; see routes/otp.js.
app.use('/api/auth/otp', otpRoutes)
app.use('/api/auth', authRoutes)
app.use('/api/articles', articleRoutes)
app.use('/api/orders', orderRoutes)
app.use('/api/settings', settingRoutes)
app.use('/api/uploads', uploadRoutes)
app.use('/api/stats', statsRoutes)
app.use('/api/messages', messageRoutes)
app.use('/api/tokens', tokenRoutes)
app.use('/api/coupons', couponRoutes)
app.use('/api/schedule', scheduleRoutes)
// Support tickets are switched off for now: no page offers them (students use the
// academy panel) and /api/tickets answers 404. routes/tickets.js and the stored
// tickets are kept; to bring them back, import it and mount it here again, and
// restore the admin page (apps/website/src/app/admin/(panel)/tickets) and its menu link.
app.use('/api/notifications', notificationRoutes)
app.use('/api/users', userRoutes)
app.use('/api/events', eventRoutes)
app.use('/api/questionnaire', questionnaireRoutes)
app.use('/api/leads', leadRoutes)
app.use('/api/instructors', instructorRoutes)
app.use('/api/students', studentRoutes)
app.use('/api/analytics', analyticsRoutes)
// The same events intake on a neutral path: ad blockers drop requests to /analytics/.
app.post('/api/s/e', ...ingestEvents)
app.use('/api/staff', staffRoutes)
// «کاربران پنل»: SSO accounts with per-section access to /admin (admin-only).
app.use('/api/panel-users', panelUserRoutes)
// Short links (kiawosch.co/l/<slug>); see routes/links.js.
app.use('/api/links', linkRoutes)
// Server-to-server only (the academy portal); see routes/service.js.
app.use('/api/service', serviceRoutes)

app.get('/api/health', (req, res) => res.json({ ok: true }))

// error handler
app.use((err, req, res, next) => {
  console.error(err)
  res.status(err.status || 500).json({ message: err.message || 'خطای داخلی سرور' })
})

app.listen(PORT, () => {
  console.log(`API server running on http://localhost:${PORT}`)
  console.log(s3Enabled() ? `[storage] uploads go to bucket "${S3.bucket}" at ${S3.endpoint}` : '[storage] uploads stay on local disk (S3_ENDPOINT/S3_BUCKET not set)')
})

// Paid بیعانه the ERP has not recorded yet (services/erp.js): its case may not have
// existed at payment time, or the ERP was down.
setInterval(() => retryUnreportedDeposits().catch((e) => console.error('[erp] retry failed:', e.message)), 2 * 60_000)

// Incomplete questionnaire drafts become CRM leads after 15 quiet minutes;
// this also retries complete leads whose first CRM delivery failed.
setInterval(() => syncStaleQuestionnaireLeads().catch((e) => console.error('[questionnaire] lead sync failed:', e.message)), 5 * 60_000)

// Contact-form messages whose CRM delivery failed (network error, CRM down, 5xx).
setInterval(() => retryUnsyncedMessages().catch((e) => console.error('[messages] CRM retry failed:', e.message)), 5 * 60_000)
// The site's lead score onto each CRM lead, when switched on in /admin/lead-scoring
// (services/lead-score-crm.js); only changed scores are written.
setInterval(() => pushLeadScoresToCrm(), 30 * 60_000)

// Completed questionnaires whose SMS never went out (lib/questionnaire-sms.js).
setInterval(() => retryUnsentQuestionnaireSms(), 10 * 60_000)
