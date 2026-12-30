// The admin's scheduled events (/admin/schedule): lives, webinars, launches, each a
// time and a link out. Not the gatherings (catalogue.js), which are sold with seats.
// The public /events page and the home strip count down to them.

/** With no end time, an event shows as «در حال برگزاری» this long after it starts. */
export const DEFAULT_LIVE_MS = 3 * 60 * 60 * 1000

/** How many past events the public page lists. */
export const PAST_LIMIT = 6

const text = (v, max) => String(v ?? '').trim().slice(0, max)

function toDate(v) {
  if (v === undefined || v === null || v === '') return null
  const d = new Date(v)
  return Number.isNaN(d.getTime()) ? undefined : d
}

/** An http(s) address or a path on this site; anything else is ''. */
export function cleanLink(v) {
  const s = text(v, 2000)
  if (!s) return ''
  if (s.startsWith('/') && !s.startsWith('//')) return s
  try {
    const u = new URL(s)
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : ''
  } catch {
    return ''
  }
}

/** An image: https or a path on this site only, so the https page never loads it over http. */
export function cleanImage(v) {
  const s = cleanLink(v)
  return s.startsWith('/') || s.startsWith('https:') ? s : ''
}

/** The admin form, cleaned: `{ data }`, or `{ error }` in Persian for the form. */
export function cleanScheduleInput(body = {}) {
  const title = text(body.title, 200)
  if (!title) return { error: 'عنوان رویداد الزامی است' }

  const startsAt = toDate(body.startsAt)
  if (!startsAt) return { error: 'زمان شروع رویداد معتبر نیست' }
  const endsAt = toDate(body.endsAt)
  if (endsAt === undefined) return { error: 'زمان پایان رویداد معتبر نیست' }
  if (endsAt && endsAt <= startsAt) return { error: 'زمان پایان باید بعد از زمان شروع باشد' }

  const linkUrl = cleanLink(body.linkUrl)
  if (text(body.linkUrl, 2000) && !linkUrl) return { error: 'لینک رویداد باید با https:// یا / شروع شود' }
  const imageUrl = cleanImage(body.imageUrl)
  if (text(body.imageUrl, 2000) && !imageUrl) return { error: 'نشانی تصویر باید با https:// یا / شروع شود' }

  return {
    data: {
      title,
      description: text(body.description, 5000),
      startsAt,
      endsAt,
      linkUrl,
      linkLabel: text(body.linkLabel, 60),
      imageUrl,
      published: body.published !== false,
    },
  }
}

export function endOf(event) {
  return event.endsAt ? new Date(event.endsAt) : new Date(new Date(event.startsAt).getTime() + DEFAULT_LIVE_MS)
}

/** 'upcoming', 'live' or 'past' at `now`. */
export function phaseOf(event, now = new Date()) {
  if (now < new Date(event.startsAt)) return 'upcoming'
  return now < endOf(event) ? 'live' : 'past'
}

function toPublic(e, now) {
  return {
    id: e.id,
    title: e.title,
    description: e.description || '',
    startsAt: new Date(e.startsAt).toISOString(),
    endsAt: endOf(e).toISOString(),
    linkUrl: e.linkUrl || '',
    linkLabel: e.linkLabel || '',
    imageUrl: e.imageUrl || '',
    phase: phaseOf(e, now),
  }
}

/**
 * What the site gets: the server's clock (the countdown runs from it, not the
 * visitor's), live and upcoming events soonest first, and the latest past ones.
 */
export function publicSchedule(rows, now = new Date()) {
  const list = rows.filter((e) => e.published).map((e) => toPublic(e, now))
  const byStart = (a, b) => a.startsAt.localeCompare(b.startsAt)
  return {
    now: now.toISOString(),
    upcoming: list.filter((e) => e.phase !== 'past').sort(byStart),
    past: list.filter((e) => e.phase === 'past').sort((a, b) => byStart(b, a)).slice(0, PAST_LIMIT),
  }
}
