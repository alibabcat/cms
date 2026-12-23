// The site's lead score (services/leads.js) written onto each person's CRM lead, so the
// sales team sees it there: site_lead_score, site_lead_temperature(_label),
// site_lead_reasons and site_lead_scored_at. Prefixed «site_» to keep it apart from the
// CRM's own score, which its scoring rules may still read as `custom:site_lead_score`.
// The lead's «دمای لید» (lead_temperature, lead_temperature_label) is written from the
// same temperature: it is the site's, not the questionnaire's.
//
// Runs every half hour when the setting `lead.pushToCrm` is on, through the CRM's update
// endpoint (services/crm.js updateLeadValuesInCrm), which changes nothing else on the
// lead. Scores fade a little every hour, so a lead is written only when its temperature
// changed or its score moved by MIN_CHANGE points since it was last written; what was
// last written is kept in the `Setting` table under PUSHED_KEY.

import { prisma } from '../config.js'
import { LEAD_TEMPERATURES, leadTemperatureValues } from '../lib/lead-score.js'
import { readLeadSettings } from '../lib/lead-settings.js'
import { scoredLeads } from './leads.js'
import { updateLeadValuesInCrm } from './crm.js'

// A new key when what is written changes, so every lead is written once more: v2 added
// lead_temperature.
export const PUSHED_KEY = 'leadScoreCrmPushed2'
export const MIN_CHANGE = 5

/** The values written onto the CRM lead for one scored person. */
export function leadScoreValues(row, now = new Date()) {
  return {
    site_lead_score: row.score,
    site_lead_temperature: row.temperature,
    site_lead_temperature_label: LEAD_TEMPERATURES[row.temperature] || '',
    site_lead_reasons: row.reasons.map((r) => `${r.label}${r.count > 1 ? ` ×${r.count}` : ''} (+${r.points})`).join('\n'),
    site_lead_scored_at: now.toISOString(),
    // The lead's own «دمای لید» is the site's too, not the questionnaire's.
    ...leadTemperatureValues(row),
  }
}

/**
 * Which people to write: `{ phone, values, entry }` for each whose score is new to the
 * CRM, changed temperature or moved by MIN_CHANGE, and a zero for each written before who
 * has left the list (their score faded to nothing, or they bought).
 */
export function planPush(rows, pushed, now = new Date()) {
  const plan = []
  const seen = new Set()
  for (const row of rows) {
    seen.add(row.phone)
    const prev = pushed[row.phone]
    if (prev && prev.t === row.temperature && Math.abs(prev.s - row.score) < MIN_CHANGE) continue
    plan.push({ phone: row.phone, values: leadScoreValues(row, now), entry: { s: row.score, t: row.temperature } })
  }
  for (const phone of Object.keys(pushed)) {
    if (seen.has(phone) || (pushed[phone].s === 0 && pushed[phone].t === 'COLD')) continue
    plan.push({ phone, values: leadScoreValues({ score: 0, temperature: 'COLD', reasons: [] }, now), entry: { s: 0, t: 'COLD' } })
  }
  return plan
}

// The keys PUSHED_KEY replaced, newest first.
const OLD_PUSHED_KEYS = ['leadScoreCrmPushed']
// What an entry carried over from an old key holds: never equal to a real one, so a
// person still on the list is written once more, and one who left it gets the zero.
const CARRIED = { s: -1000, t: 'CARRIED' }

const parsePushed = (raw) => {
  try {
    const value = JSON.parse(raw || '{}')
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {}
  } catch {
    return {}
  }
}

/**
 * What was last written per phone. On the first run under a new PUSHED_KEY, the
 * phones of the old key are carried over: without them, someone written under the
 * old key who has since left the list would keep their last score in the CRM.
 */
export async function readPushed() {
  const row = await prisma.setting.findUnique({ where: { key: PUSHED_KEY } }).catch(() => null)
  if (row) return parsePushed(row.value)
  for (const key of OLD_PUSHED_KEYS) {
    const old = await prisma.setting.findUnique({ where: { key } }).catch(() => null)
    if (!old) continue
    const carried = {}
    for (const [phone, e] of Object.entries(parsePushed(old.value))) {
      if (!(e?.s === 0 && e?.t === 'COLD')) carried[phone] = { ...CARRIED }
    }
    return carried
  }
  return {}
}

const savePushed = (pushed) => {
  const value = JSON.stringify(pushed)
  return prisma.setting.upsert({ where: { key: PUSHED_KEY }, create: { key: PUSHED_KEY, value }, update: { value } })
}
// A long run (the first under a new key writes every lead) saves its progress this
// often, so a restart part way picks up where it was rather than from the start.
const SAVE_EVERY = 25

let running = null
let last = null

/** The last run: `{ at, planned, updated, notFound, failed, error }`, or null. */
export const leadScorePushStatus = () => (last ? { ...last, running: !!running } : { running: !!running })

/** Writes changed lead scores to the CRM. `force` runs even with the setting off. Never throws. */
export function pushLeadScoresToCrm({ force = false, pauseMs = 200 } = {}) {
  if (running) return running
  running = (async () => {
    const settings = await readLeadSettings()
    if (!settings.lead.pushToCrm && !force) return null
    const now = new Date()
    const { rows } = await scoredLeads({ fresh: true, now })
    const pushed = await readPushed()
    const plan = planPush(rows, pushed, now)
    const result = { at: now.toISOString(), planned: plan.length, updated: 0, notFound: 0, failed: 0, error: '' }
    for (const [i, item] of plan.entries()) {
      if (i && i % SAVE_EVERY === 0) await savePushed(pushed)
      const r = await updateLeadValuesInCrm(item.phone, item.values)
      if (r.ok || r.notFound) {
        // A number with no CRM lead is remembered too, so it is not asked about every half hour.
        if (r.ok) result.updated += 1
        else result.notFound += 1
        if (item.entry.s === 0 && !rows.some((x) => x.phone === item.phone)) delete pushed[item.phone]
        else pushed[item.phone] = item.entry
      } else if (r.missingEndpoint || r.skipped) {
        result.error = r.missingEndpoint ? 'نسخهٔ CRM هنوز امکان به‌روزرسانی لید را ندارد' : r.error
        break
      } else result.failed += 1
      if (pauseMs) await new Promise((resolve) => setTimeout(resolve, pauseMs))
    }
    await savePushed(pushed)
    last = result
    return result
  })()
    .catch((e) => {
      console.error('[leads] lead score push failed:', e.message)
      last = { at: new Date().toISOString(), error: e.message }
      return last
    })
    .finally(() => {
      running = null
    })
  return running
}
