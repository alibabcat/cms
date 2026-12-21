// «محاسبهٔ دوباره» in /admin/lead-scoring: every questionnaire scored again with the
// current settings (lib/lead-settings.js), and the CRM leads corrected to match.
//
// The CRM is corrected through its update endpoint (services/crm.js
// updateLeadValuesInCrm), never by sending the lead again: a lead sent again through
// `inbound` counts as a new form, goes back to the sales team's follow-up queue, may get
// a new owner and is queued for Kiana. A lead holds the last questionnaire sent for its
// number, so only that one is corrected: an older questionnaire of the same person must
// not overwrite a newer one.

import { prisma } from '../config.js'
import { scoreAnswers, scoringModelName } from '../lib/questionnaire.js'
import { readLeadSettings } from '../lib/lead-settings.js'
import { updateLeadValuesInCrm, normalizeMobile } from './crm.js'
import { questionnaireScoreValues } from './questionnaire-crm.js'
import { forgetScoredLeads, leadTemperatureFor } from './leads.js'

const BATCH = 200
const SCORE_FIELDS = ['correctCount', 'educationScore', 'salesScore', 'combinedScore', 'temperature']

/** What the new scores of one stored row would be, or null when nothing changes. */
export function rescore(row, model) {
  const answers = row.answers && typeof row.answers === 'object' && !Array.isArray(row.answers) ? row.answers : {}
  const s = scoreAnswers(answers, model)
  const next = { correctCount: s.correctCount, educationScore: s.educationScore, salesScore: s.salesScore, combinedScore: s.combinedScore, temperature: s.temperature }
  return SCORE_FIELDS.some((k) => row[k] !== next[k]) ? next : null
}

/**
 * For each mobile number, the id of the questionnaire the CRM lead shows: the one sent
 * there last. `rows` need `id`, `phone`, `crmStatus` and `crmSyncedAt`.
 */
export function crmHeldIds(rows) {
  const latest = new Map()
  for (const r of rows) {
    if (r.crmStatus !== 'SYNCED' || !r.crmSyncedAt) continue
    const phone = normalizeMobile(r.phone)
    if (!phone) continue
    const seen = latest.get(phone)
    if (!seen || new Date(r.crmSyncedAt) > new Date(seen.crmSyncedAt)) latest.set(phone, r)
  }
  return new Set([...latest.values()].map((r) => r.id))
}

let job = null

/** The CRM correction under way or last run: `{ running, total, done, updated, notFound, failed, error }`, or null. */
export const crmUpdateStatus = () => job && { ...job }

/**
 * Scores every scored questionnaire again. With `dryRun` nothing is written: the counts
 * say what a real run would do. Returns `{ checked, changed, crmUpdates, temperatureMoves }`,
 * where temperatureMoves counts rows by «old→new» temperature.
 */
export async function recomputeQuestionnaires({ dryRun = false } = {}) {
  if (!dryRun && job?.running) return { error: 'به‌روزرسانی قبلی CRM هنوز تمام نشده است' }
  const model = (await readLeadSettings()).questionnaire
  let lastId = 0
  let checked = 0
  const changed = new Set()
  const synced = []
  const temperatureMoves = {}

  for (;;) {
    const rows = await prisma.questionnaireSubmission.findMany({
      // A draft nobody has scored yet is scored when it is sent; there is nothing to correct.
      where: { id: { gt: lastId }, OR: [{ combinedScore: { not: null } }, { status: { in: ['COMPLETED', 'ABANDONED'] } }] },
      orderBy: { id: 'asc' },
      take: BATCH,
      select: { id: true, answers: true, phone: true, crmStatus: true, crmSyncedAt: true, ...Object.fromEntries(SCORE_FIELDS.map((k) => [k, true])) },
    })
    if (!rows.length) break
    lastId = rows[rows.length - 1].id
    checked += rows.length

    for (const row of rows) {
      if (row.crmStatus === 'SYNCED') synced.push({ id: row.id, phone: row.phone, crmStatus: row.crmStatus, crmSyncedAt: row.crmSyncedAt })
      const next = rescore(row, model)
      if (!next) continue
      changed.add(row.id)
      if (row.temperature !== next.temperature) {
        const move = `${row.temperature || '—'}→${next.temperature}`
        temperatureMoves[move] = (temperatureMoves[move] || 0) + 1
      }
      if (!dryRun) await prisma.questionnaireSubmission.update({ where: { id: row.id }, data: next })
    }
  }

  const targets = [...crmHeldIds(synced)].filter((id) => changed.has(id))
  if (!dryRun) {
    forgetScoredLeads()
    if (targets.length) pushScoresToCrm(targets, scoringModelName(model))
  }
  return { checked, changed: changed.size, crmUpdates: targets.length, temperatureMoves }
}

/**
 * Sends the current scores of every questionnaire a CRM lead shows, changed or not: the
 * retry for a correction that stopped (the CRM was down or not yet updated). Safe to run
 * again and again, as it only corrects values. Returns how many it will send.
 */
export async function resendAllScoresToCrm() {
  if (job?.running) return { error: 'به‌روزرسانی قبلی CRM هنوز تمام نشده است' }
  const model = (await readLeadSettings()).questionnaire
  const synced = await prisma.questionnaireSubmission.findMany({
    where: { crmStatus: 'SYNCED', phone: { not: '' } },
    select: { id: true, phone: true, crmStatus: true, crmSyncedAt: true },
  })
  const ids = [...crmHeldIds(synced)]
  if (ids.length) pushScoresToCrm(ids, scoringModelName(model))
  return { crmUpdates: ids.length }
}

/**
 * Corrects the CRM leads of these questionnaires one at a time, in the background, with
 * a short pause so the CRM is not flooded. Never throws; progress is in crmUpdateStatus().
 */
export async function pushScoresToCrm(ids, scoringModel, { pauseMs = 250 } = {}) {
  job = { running: true, total: ids.length, done: 0, updated: 0, notFound: 0, failed: 0, error: '' }
  try {
    // The lead's temperature is the site's (services/leads.js), scored once for the whole run.
    forgetScoredLeads()
    for (const id of ids) {
      const row = await prisma.questionnaireSubmission.findUnique({ where: { id } })
      job.done += 1
      if (!row?.phone) continue
      const leadTemperature = await leadTemperatureFor(row.phone)
      const result = await updateLeadValuesInCrm(row.phone, questionnaireScoreValues({ ...row, scoringModel }, leadTemperature))
      if (result.ok) job.updated += 1
      else if (result.notFound) job.notFound += 1
      else if (result.missingEndpoint || result.skipped) {
        job.error = result.missingEndpoint ? 'نسخهٔ CRM هنوز امکان به‌روزرسانی لید را ندارد؛ CRM را به‌روز کنید و دوباره اجرا کنید.' : result.error
        break
      } else job.failed += 1
      if (pauseMs) await new Promise((resolve) => setTimeout(resolve, pauseMs))
    }
  } catch (e) {
    job.error = e.message
  } finally {
    job.running = false
  }
}
