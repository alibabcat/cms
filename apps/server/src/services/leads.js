// Every person the site has a phone number for, scored by lib/lead-score.js: the
// «لیدهای داغ» list in /admin/leads.
//
// A person is a mobile number. Their rows are the questionnaires, contact messages and
// orders under that number; their browsing is the analytics events of every browser id
// on those rows, and of every browser they used signed in to an account on them
// (VisitorIdentity). Worked out on each request (cached for a minute): there is no
// stored score to go stale when the settings change.

import { prisma } from '../config.js'
import { normalizeMobile } from './crm.js'
import { leadScore, leadTemperatureValues } from '../lib/lead-score.js'
import { readLeadSettings } from '../lib/lead-settings.js'

const DAY_MS = 86_400_000
const CACHE_MS = 60_000
const EVENT_NAMES = [
  'page_view', 'click', 'checkout_view', 'consult_request', 'instructor_choose', 'course_view',
  'profile_view', 'picker_view', 'compare_add', 'favorite_add', 'video_complete',
]
const VISITOR_RE = /^[A-Za-z0-9_-]{8,64}$/

let cache = null

const visitorOf = (row) => [row.visitorId, row.attribution?.visitorId].filter((v) => typeof v === 'string' && VISITOR_RE.test(v))
const utmOf = (row) => {
  const utm = row.attribution?.utm
  return utm && typeof utm === 'object' ? [utm.utm_source, utm.utm_medium, utm.utm_campaign].filter(Boolean).join(' / ') : ''
}

/**
 * People and their rows, grouped by mobile number. `only`: one normalized mobile,
 * to load and score that person alone (a request path) rather than everyone.
 */
async function loadPeople(settings, now, { only = null } = {}) {
  // Rows are matched on the number's last ten digits, which every stored form
  // (09…, +989…, 00989…) ends with; person() below still checks the full number.
  const tail = only ? only.slice(-10) : null
  const [questionnaires, messages, orders] = await Promise.all([
    prisma.questionnaireSubmission.findMany({
      where: tail ? { phone: { endsWith: tail } } : { phone: { not: '' } },
      select: { id: true, name: true, phone: true, userId: true, visitorId: true, attribution: true, status: true, combinedScore: true, temperature: true, createdAt: true, updatedAt: true, completedAt: true, abandonedAt: true },
    }),
    prisma.message.findMany({
      ...(tail ? { where: { phone: { endsWith: tail } } } : {}),
      select: { id: true, name: true, phone: true, visitorId: true, attribution: true, form: true, subject: true, createdAt: true },
    }),
    prisma.order.findMany({
      ...(tail ? { where: { customerPhone: { endsWith: tail } } } : {}),
      select: { id: true, customerName: true, customerPhone: true, userId: true, visitorId: true, attribution: true, status: true, total: true, createdAt: true, paidAt: true },
    }),
  ])

  const people = new Map()
  const person = (phoneRaw) => {
    const phone = normalizeMobile(phoneRaw)
    if (!/^09\d{9}$/.test(phone)) return null
    if (!people.has(phone)) people.set(phone, { phone, names: [], questionnaires: [], messages: [], orders: [], visitorIds: new Set(), userIds: new Set(), lastUtm: null })
    return people.get(phone)
  }
  const note = (p, row, name, at) => {
    if (name) p.names.push({ name, at })
    for (const v of visitorOf(row)) p.visitorIds.add(v)
    if (row.userId) p.userIds.add(row.userId)
    const utm = utmOf(row)
    if (utm && (!p.lastUtm || at > p.lastUtm.at)) p.lastUtm = { utm, at }
  }
  for (const q of questionnaires) {
    const p = person(q.phone)
    if (!p) continue
    p.questionnaires.push(q)
    note(p, q, q.name, q.updatedAt)
  }
  for (const m of messages) {
    const p = person(m.phone)
    if (!p) continue
    p.messages.push(m)
    note(p, m, m.name, m.createdAt)
  }
  for (const o of orders) {
    const p = person(o.customerPhone)
    if (!p) continue
    p.orders.push(o)
    note(p, o, o.customerName, o.createdAt)
  }
  if (only) for (const phone of [...people.keys()]) if (phone !== only) people.delete(phone)

  // Browsers used while signed in to an account that is on one of the person's rows.
  const byUser = new Map()
  for (const p of people.values()) for (const u of p.userIds) byUser.set(u, p)
  if (byUser.size) {
    const links = await prisma.visitorIdentity.findMany({ where: { userId: { in: [...byUser.keys()] } }, select: { visitorId: true, userId: true } })
    for (const l of links) byUser.get(l.userId)?.visitorIds.add(l.visitorId)
  }

  // Their browsing in the scoring window.
  const since = new Date(now.getTime() - settings.windowDays * DAY_MS)
  const owner = new Map()
  for (const p of people.values()) for (const v of p.visitorIds) owner.set(v, p)
  const ids = [...owner.keys()]
  for (let i = 0; i < ids.length; i += 1000) {
    const events = await prisma.analyticsEvent.findMany({
      where: { visitorId: { in: ids.slice(i, i + 1000) }, createdAt: { gte: since }, name: { in: EVENT_NAMES } },
      select: { name: true, kind: true, visitorId: true, createdAt: true },
    })
    for (const e of events) {
      const p = owner.get(e.visitorId)
      if (p) (p.events ||= []).push(e)
    }
  }
  return people
}

/** One person's row on the list, or null when they are left off it (a recent buyer, or no score). */
function scorePerson(p, lead, now) {
  const buyersSince = lead.excludeBuyersDays > 0 ? now.getTime() - lead.excludeBuyersDays * DAY_MS : null
  const paid = p.orders.filter((o) => o.status === 'PAID')
  const lastPaid = paid.reduce((a, o) => (o.paidAt && (!a || o.paidAt > a) ? o.paidAt : a), null)
  if (buyersSince && lastPaid && lastPaid.getTime() >= buyersSince) return null

  const result = leadScore({ events: p.events || [], messages: p.messages, orders: p.orders, questionnaires: p.questionnaires }, lead, now)
  if (!result.score) return null
  const latestQ = [...p.questionnaires].sort((a, b) => b.updatedAt - a.updatedAt)[0]
  const name = [...p.names].sort((a, b) => b.at - a.at).find((n) => n.name)?.name || ''
  return {
    phone: p.phone,
    name,
    ...result,
    questionnaire: latestQ ? { id: latestQ.id, status: latestQ.status, combinedScore: latestQ.combinedScore, temperature: latestQ.temperature } : null,
    messages: p.messages.length,
    unpaidOrders: p.orders.filter((o) => o.status !== 'PAID').length,
    paidOrders: paid.length,
    lastPaidAt: lastPaid ? lastPaid.toISOString() : null,
    source: p.lastUtm?.utm || '',
  }
}

/** Every scored person, hottest first, and the settings they were scored with. Cached a minute. */
export async function scoredLeads({ fresh = false, now = new Date() } = {}) {
  const settings = await readLeadSettings()
  const key = JSON.stringify(settings.lead)
  if (!fresh && cache && cache.key === key && now.getTime() - cache.at < CACHE_MS) return cache.value

  const lead = settings.lead
  const people = await loadPeople(lead, now)
  const rows = []
  for (const p of people.values()) {
    const row = scorePerson(p, lead, now)
    if (row) rows.push(row)
  }
  rows.sort((a, b) => b.score - a.score || String(b.lastActivity).localeCompare(String(a.lastActivity)))
  const value = { rows, settings }
  cache = { key, at: now.getTime(), value }
  return value
}

export function forgetScoredLeads() {
  cache = null
}

/**
 * The CRM's «دمای لید» values for one mobile number (lib/lead-score.js
 * leadTemperatureValues). `fresh` scores this one person now, from their own rows,
 * rather than use the minute-old list: for a lead sent right after what they just
 * did. It loads only that number's rows, so it is cheap enough for a public request.
 */
export async function leadTemperatureFor(phone, { fresh = false, now = new Date() } = {}) {
  const mobile = normalizeMobile(phone)
  if (!fresh) {
    const { rows } = await scoredLeads()
    return leadTemperatureValues(rows.find((r) => r.phone === mobile))
  }
  if (!/^09\d{9}$/.test(mobile)) return leadTemperatureValues(undefined)
  const { lead } = await readLeadSettings()
  const people = await loadPeople(lead, now, { only: mobile })
  const p = people.get(mobile)
  return leadTemperatureValues(p ? scorePerson(p, lead, now) || undefined : undefined)
}
