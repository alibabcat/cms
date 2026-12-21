// A person's lead score: how likely they are to buy now, from everything they did on the
// site. Pure: services/leads.js gathers the person's rows and calls leadScore().
//
// Each signal (lib/lead-settings.js LEAD_SIGNALS) is worth its points on the day it
// happened and fades by half every `halfLifeDays`, so someone active yesterday ranks
// above someone far more active a month ago. Only the `max` strongest occurrences of a
// signal count, so one person reloading a page cannot run their score up. The total is
// capped at 100.

import { LEAD_SIGNALS } from './lead-settings.js'

const DAY_MS = 86_400_000
const TEHRAN_OFFSET_MS = 3.5 * 3600 * 1000
const tehranDay = (date) => new Date(new Date(date).getTime() + TEHRAN_OFFSET_MS).toISOString().slice(0, 10)

export const LEAD_TEMPERATURES = { HOT: 'داغ', WARM: 'گرم', COLD: 'سرد' }

/**
 * The CRM's «دمای لید» (`lead_temperature`, `lead_temperature_label`) from a person's
 * scored row (services/leads.js scoredLeads), or COLD for someone not on the list (no
 * score left, or a recent buyer). The questionnaire has no temperature of its own in the
 * CRM: its score is one of the signals that make up this one.
 */
export function leadTemperatureValues(row) {
  const temperature = LEAD_TEMPERATURES[row?.temperature] ? row.temperature : 'COLD'
  return { lead_temperature: temperature, lead_temperature_label: LEAD_TEMPERATURES[temperature] }
}

const CONTACT_CLICKS = new Set(['tel', 'whatsapp', 'telegram'])
const COURSE_EVENTS = new Set(['course_view', 'profile_view', 'picker_view'])

/** Whether a contact-form message asked for a consultation rather than anything else. */
export function isConsultMessage(m) {
  return String(m.form || '').startsWith('instructor-consult') || /مشاوره/.test(String(m.subject || ''))
}

/**
 * Occurrences of each signal from a person's rows: `{ [signalKey]: [{ at, factor }] }`.
 * `factor` scales the points (1, or the questionnaire's combined score / 100).
 */
export function collectSignals({ events = [], messages = [], orders = [], questionnaires = [] } = {}) {
  const out = Object.fromEntries(LEAD_SIGNALS.map((s) => [s.key, []]))
  const add = (key, at, factor = 1) => at && out[key].push({ at: new Date(at), factor })

  for (const o of orders) if (o.status !== 'PAID') add('orderUnpaid', o.createdAt)
  for (const m of messages) add(isConsultMessage(m) ? 'consultRequest' : 'contactMessage', m.createdAt)
  for (const q of questionnaires) {
    if (Number.isFinite(q.combinedScore)) add('questionnaire', q.completedAt || q.abandonedAt || q.updatedAt || q.createdAt, q.combinedScore / 100)
  }

  const days = new Map()
  for (const e of events) {
    if (e.name === 'checkout_view') add('checkoutView', e.createdAt)
    else if (e.name === 'consult_request') {
      // The consult form also leaves a Message; count the event only when no message did.
      if (!messages.some(isConsultMessage)) add('consultRequest', e.createdAt)
    } else if (e.name === 'click' && CONTACT_CLICKS.has(e.kind)) add('contactClick', e.createdAt)
    else if (e.name === 'instructor_choose') add('instructorChoose', e.createdAt)
    else if (COURSE_EVENTS.has(e.name)) add('courseView', e.createdAt)
    else if (e.name === 'compare_add' || e.name === 'favorite_add') add('compareFavorite', e.createdAt)
    else if (e.name === 'video_complete') add('videoComplete', e.createdAt)
    if (e.name === 'page_view') {
      const day = tehranDay(e.createdAt)
      if (!days.has(day) || new Date(e.createdAt) > days.get(day)) days.set(day, new Date(e.createdAt))
    }
  }
  for (const at of days.values()) add('activeDay', at)
  return out
}

/**
 * The score of one person: `{ score, temperature, reasons, lastActivity }`. `reasons`
 * lists what earned the points, strongest first, for the sales team to read.
 */
export function leadScore(rows, settings, now = new Date()) {
  const { signals, halfLifeDays, windowDays, hot, warm } = settings
  const since = now.getTime() - windowDays * DAY_MS
  const collected = collectSignals(rows)
  const reasons = []
  let total = 0
  let lastActivity = null

  for (const def of LEAD_SIGNALS) {
    const { points, max } = signals[def.key] || { points: 0, max: 0 }
    const hits = collected[def.key].filter((h) => h.at.getTime() >= since && h.at.getTime() <= now.getTime() + 60_000)
    for (const h of hits) if (!lastActivity || h.at > lastActivity) lastActivity = h.at
    if (!points || !max || !hits.length) continue
    const worth = hits
      .map((h) => {
        const ageDays = Math.max(0, (now.getTime() - h.at.getTime()) / DAY_MS)
        const decay = halfLifeDays > 0 ? 0.5 ** (ageDays / halfLifeDays) : 1
        return points * h.factor * decay
      })
      .sort((a, b) => b - a)
      .slice(0, max)
    const earned = worth.reduce((a, b) => a + b, 0)
    if (earned < 0.5) continue
    total += earned
    const latest = hits.reduce((a, h) => (h.at > a ? h.at : a), hits[0].at)
    reasons.push({ key: def.key, label: def.label, count: hits.length, points: Math.round(earned), lastAt: latest.toISOString() })
  }

  const score = Math.min(100, Math.round(total))
  return {
    score,
    temperature: score >= hot ? 'HOT' : score >= warm ? 'WARM' : 'COLD',
    reasons: reasons.sort((a, b) => b.points - a.points),
    lastActivity: lastActivity ? lastActivity.toISOString() : null,
  }
}
