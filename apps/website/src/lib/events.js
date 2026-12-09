/**
 * Helpers for a gathering (دورهمی) as the pages show it. The gatherings themselves
 * come from the ERP (lib/courses.js `getAllEvents`). `src/data/events.json` is no
 * longer shown on the site; the server still reads it to label the seats sold from it.
 */

/** `status.soldOut`, or past `status.soldOutAt`. Reads the clock — call it after mount. */
export function isSoldOutNow(event, now = Date.now()) {
  return Boolean(event?.soldOut || (event?.soldOutAt && Date.parse(event.soldOutAt) <= now))
}

export function isClosed(event, now = Date.now()) {
  return Boolean(event?.closesAt && Date.parse(event.closesAt) <= now)
}

/** Shown on every surface of a `status.newcomersOnly` gathering. */
export const NEWCOMERS_NOTICE = 'این نشست برای متقاضیان جدید می‌باشد'

// Iran-local calendar and clock, whatever the visitor's or the build's zone.
const TZ = 'Asia/Tehran'

/** "جمعه ۲۹ آبان ۱۴۰۵". Built from parts: ICU's own ordering comes out as "۱۴۰۵ آبان ۲۹, جمعه". */
export function formatEventDate(iso) {
  if (!iso) return ''
  const parts = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: TZ,
  }).formatToParts(new Date(iso))
  const get = (type) => parts.find((p) => p.type === type)?.value || ''
  return [get('weekday'), get('day'), get('month'), get('year')].filter(Boolean).join(' ')
}

export function formatEventTime(iso) {
  if (!iso) return ''
  return new Intl.DateTimeFormat('fa-IR', { hour: '2-digit', minute: '2-digit', timeZone: TZ }).format(new Date(iso))
}

export function formatEventTimeRange(event) {
  if (event.timeLabel) return event.timeLabel
  if (event.noTime) return '' // ERP gathering with no start time: show no clock at all
  const from = formatEventTime(event.startsAt)
  const to = formatEventTime(event.endsAt)
  return from && to ? `${from} تا ${to}` : from
}
