import { Router } from 'express'
import { authRequired, allow } from '../middleware/auth.js'
import { audit } from '../lib/audit.js'
import { LEAD_DEFAULTS, LEAD_SIGNALS, readLeadSettings, saveLeadSettings } from '../lib/lead-settings.js'
import { scoredLeads, forgetScoredLeads } from '../services/leads.js'
import { recomputeQuestionnaires, resendAllScoresToCrm, crmUpdateStatus } from '../services/lead-recompute.js'
import { pushLeadScoresToCrm, leadScorePushStatus } from '../services/lead-score-crm.js'

// /admin/leads (the hottest people to call, permission `leads`) and /admin/lead-scoring
// (how they are scored, permission `lead-scoring`).
const router = Router()
const PAGE_SIZE = 50
// Express 4 does not pass a rejected handler's error on; this does.
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next)

router.get('/admin', authRequired, allow('leads'), wrap(async (req, res) => {
  const { rows } = await scoredLeads({ fresh: req.query.fresh === '1' })
  const counts = { HOT: 0, WARM: 0, COLD: 0 }
  for (const r of rows) counts[r.temperature] += 1

  const temperature = ['HOT', 'WARM', 'COLD'].includes(req.query.temperature) ? req.query.temperature : ''
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : ''
  const filtered = rows.filter((r) => (!temperature || r.temperature === temperature) && (!q || r.name.includes(q) || r.phone.includes(q)))
  const page = Math.max(1, Number(req.query.page) || 1)
  res.json({
    counts,
    total: filtered.length,
    page,
    pageSize: PAGE_SIZE,
    rows: filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
  })
}))

router.get('/admin/settings', authRequired, allow('lead-scoring'), wrap(async (req, res) => {
  res.json({ settings: await readLeadSettings(), defaults: LEAD_DEFAULTS, signals: LEAD_SIGNALS.map(({ key, label, scaled }) => ({ key, label, scaled: !!scaled })) })
}))

router.put('/admin/settings', authRequired, allow('lead-scoring'), wrap(async (req, res) => {
  const saved = await saveLeadSettings(req.body)
  if (saved.error) return res.status(400).json({ message: saved.error })
  forgetScoredLeads()
  await audit(req, 'lead-scoring.update', 'settings', 'leadScoring', `وزن دانش در پرسشنامه ${saved.value.questionnaire.educationWeight}٪`)
  res.json({ settings: saved.value })
}))

// Score every questionnaire again with the saved settings and correct the CRM leads.
// `dryRun: true` only counts.
router.post('/admin/recompute', authRequired, allow('lead-scoring'), wrap(async (req, res) => {
  const dryRun = req.body?.dryRun === true
  const result = await recomputeQuestionnaires({ dryRun })
  if (result.error) return res.status(409).json({ message: result.error })
  if (!dryRun) await audit(req, 'lead-scoring.recompute', 'questionnaire', '', `${result.changed} تغییر، ${result.crmUpdates} لید CRM به‌روز می‌شود`)
  res.json({ ...result, dryRun })
}))

// Write the stored scores of every questionnaire a CRM lead shows, changed or not.
router.post('/admin/crm-resend-scores', authRequired, allow('lead-scoring'), wrap(async (req, res) => {
  const result = await resendAllScoresToCrm()
  if (result.error) return res.status(409).json({ message: result.error })
  await audit(req, 'lead-scoring.crm-resend', 'questionnaire', '', `${result.crmUpdates} لید`)
  res.json(result)
}))

// Write the site's lead scores to the CRM now, whether or not the half-hourly push is on.
router.post('/admin/push-lead-scores', authRequired, allow('lead-scoring'), wrap(async (req, res) => {
  pushLeadScoresToCrm({ force: true })
  res.json({ started: true })
}))

router.get('/admin/crm-status', authRequired, allow('lead-scoring'), wrap(async (req, res) => {
  res.json({ questionnaires: crmUpdateStatus(), leadScores: leadScorePushStatus() })
}))

export default router
