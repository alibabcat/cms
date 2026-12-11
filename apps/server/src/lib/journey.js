// A person's path through the site, from their browser's analytics events
// (AnalyticsEvent): when they first came and from which campaign, every campaign
// since, the pages they read and what they clicked. Sent to the CRM with their lead
// (services/visitor-journey.js) and shown in the admin.

const TEHRAN_OFFSET_MS = 3.5 * 3600 * 1000
const tehranDay = (date) => new Date(new Date(date).getTime() + TEHRAN_OFFSET_MS).toISOString().slice(0, 10)
const iso = (date) => new Date(date).toISOString()

const CONTACT_KINDS = new Set(['tel', 'whatsapp', 'telegram', 'instagram', 'email'])

function utmOf(e) {
  const utm = { source: e.source || '', medium: e.medium || '', campaign: e.campaign || '', utmDate: e.utmDate || '', content: e.content || '' }
  return utm.source || utm.medium || utm.campaign || utm.utmDate ? utm : null
}

const utmKey = (u) => [u.source, u.medium, u.campaign, u.utmDate, u.content].join('|')

/** `{ source, medium, campaign, utmDate }` as one line, e.g. «instagram / story / yalda / 1405_09_10». */
export function utmLine(u) {
  return [u.source, u.medium, u.campaign, u.utmDate].filter(Boolean).join(' / ')
}

/**
 * The journey from events in any order, or null when there are none. `visitorIds` are
 * the browsers the events came from (one person can use several).
 */
export function summarizeJourney(events, visitorIds = [], { maxPages = 15, maxClicks = 10, maxCampaigns = 20 } = {}) {
  const rows = [...(events || [])].filter((e) => e && e.createdAt).sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))
  if (!rows.length) return null

  const pages = new Map()
  const campaigns = new Map()
  const clicks = new Map()
  const days = new Set()
  let pageViews = 0
  let readingSec = 0
  let videoPlays = 0
  let formsSubmitted = 0
  let contactClicks = 0
  let firstTouch = null

  for (const e of rows) {
    days.add(tehranDay(e.createdAt))
    const utm = utmOf(e)
    if (utm) {
      const key = utmKey(utm)
      const seen = campaigns.get(key)
      if (seen) {
        seen.lastSeen = iso(e.createdAt)
        if (e.name === 'page_view') seen.pageViews++
      } else {
        campaigns.set(key, { ...utm, firstSeen: iso(e.createdAt), lastSeen: iso(e.createdAt), pageViews: e.name === 'page_view' ? 1 : 0 })
      }
    }
    if (e.name === 'page_view') {
      pageViews++
      if (e.path) pages.set(e.path, (pages.get(e.path) || 0) + 1)
      if (!firstTouch) firstTouch = { ...(utm || {}), landingPage: e.path || '', at: iso(e.createdAt) }
    } else if (e.name === 'page_leave') {
      readingSec += Number(e.durationSec) || 0
    } else if (e.name === 'video_play') {
      videoPlays++
    } else if (e.name === 'form_submit') {
      formsSubmitted++
    } else if (e.name === 'click') {
      if (CONTACT_KINDS.has(e.kind)) contactClicks++
      const key = `${e.kind}|${e.label}|${e.target}`
      const c = clicks.get(key) || { kind: e.kind || '', label: e.label || '', target: e.target || '', count: 0 }
      c.count++
      clicks.set(key, c)
    }
  }
  if (!firstTouch) {
    const utm = utmOf(rows[0])
    firstTouch = { ...(utm || {}), landingPage: rows[0].path || '', at: iso(rows[0].createdAt) }
  }

  const campaignList = [...campaigns.values()].slice(0, maxCampaigns)
  const lastUtm = [...rows].reverse().map(utmOf).find(Boolean) || null
  return {
    visitorIds: [...new Set(visitorIds.filter(Boolean))],
    firstSeen: iso(rows[0].createdAt),
    lastSeen: iso(rows[rows.length - 1].createdAt),
    days: days.size,
    pageViews,
    readingMinutes: Math.round(readingSec / 6) / 10,
    videoPlays,
    formsSubmitted,
    contactClicks,
    firstTouch,
    lastTouch: lastUtm,
    campaigns: campaignList,
    pages: [...pages].sort((a, b) => b[1] - a[1]).slice(0, maxPages).map(([path, views]) => ({ path, views })),
    clicks: [...clicks.values()].sort((a, b) => b.count - a.count).slice(0, maxClicks),
  }
}

/** The journey as a few Persian lines, for a CRM field or a message body. */
export function journeyText(j) {
  if (!j) return ''
  const day = (d) => tehranDay(d)
  const lines = [
    `اولین بازدید: ${day(j.firstSeen)}${j.firstTouch && utmLine(j.firstTouch) ? ` از ${utmLine(j.firstTouch)}` : ' (ورود مستقیم)'}${j.firstTouch?.landingPage ? ` — صفحه ${j.firstTouch.landingPage}` : ''}`,
    `آخرین بازدید: ${day(j.lastSeen)} — ${j.days} روز، ${j.pageViews} بازدید صفحه${j.readingMinutes ? `، ${j.readingMinutes} دقیقه مطالعه` : ''}`,
  ]
  if (j.campaigns.length) lines.push(`کمپین‌ها: ${j.campaigns.map((c) => `${utmLine(c)} (${day(c.firstSeen)})`).join('، ')}`)
  if (j.pages.length) lines.push(`صفحات: ${j.pages.slice(0, 8).map((p) => `${p.path} ×${p.views}`).join('، ')}`)
  const extras = [j.videoPlays && `${j.videoPlays} پخش ویدئو`, j.contactClicks && `${j.contactClicks} کلیک تماس/پیام‌رسان`, j.formsSubmitted && `${j.formsSubmitted} فرم ارسال‌شده`].filter(Boolean)
  if (extras.length) lines.push(extras.join('، '))
  return lines.join('\n')
}
