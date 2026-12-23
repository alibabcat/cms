// Times for the scheduled events (/events, the home strip, /admin/schedule). Every
// time is Tehran's: the admin types it as Tehran time and the site shows it so,
// whatever the visitor's own time zone. Iran has kept +03:30 all year since 1401.
import DateObject from 'react-date-object'
import persian from 'react-date-object/calendars/persian'
import persian_fa from 'react-date-object/locales/persian_fa'
import gregorian from 'react-date-object/calendars/gregorian'
import gregorian_en from 'react-date-object/locales/gregorian_en'
import { formatEventDate, formatEventTime } from './events.js'

const OFFSET_MS = 3.5 * 60 * 60 * 1000
const pad = (n) => String(n).padStart(2, '0')
const latinDigits = (s) => String(s || '').replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))

/** A Jalali date (`۱۴۰۵/۱۰/۰۵`) and a time (`20:30`) in Tehran, as an ISO string; '' if either is missing. */
export function tehranToIso(jalaliDate, time) {
  const t = latinDigits(time)
  if (!jalaliDate || !/^\d{1,2}:\d{2}$/.test(t)) return ''
  const d = new DateObject({ date: latinDigits(jalaliDate), format: 'YYYY/MM/DD', calendar: persian, locale: persian_fa })
  if (!d.isValid) return ''
  const day = d.convert(gregorian, gregorian_en).format('YYYY-MM-DD')
  const [h, m] = t.split(':')
  return new Date(`${day}T${pad(h)}:${m}:00+03:30`).toISOString()
}

/** An ISO time as Tehran's `{ date: '۱۴۰۵/۱۰/۰۵', time: '20:30' }`, for the admin form. */
export function isoToTehran(iso) {
  if (!iso) return { date: '', time: '' }
  const t = new Date(new Date(iso).getTime() + OFFSET_MS)
  const day = `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`
  const date = new DateObject({ date: day, format: 'YYYY-MM-DD', calendar: gregorian, locale: gregorian_en })
    .convert(persian, persian_fa)
    .format('YYYY/MM/DD')
  return { date, time: `${pad(t.getUTCHours())}:${pad(t.getUTCMinutes())}` }
}

/** «جمعه ۵ دی ۱۴۰۵، ساعت ۲۰:۳۰» */
export function formatFa(iso) {
  return iso ? `${formatEventDate(iso)}، ساعت ${formatEventTime(iso)}` : ''
}

/** 'upcoming', 'live' or 'past' at `now` (ms), from the times the API sent. */
export function phaseAt(event, now) {
  if (now < Date.parse(event.startsAt)) return 'upcoming'
  return now < Date.parse(event.endsAt) ? 'live' : 'past'
}

/** Whole days, hours, minutes, seconds left until `target` (ms). */
export function splitLeft(ms) {
  const s = Math.max(0, Math.floor(ms / 1000))
  return { days: Math.floor(s / 86400), hours: Math.floor((s % 86400) / 3600), minutes: Math.floor((s % 3600) / 60), seconds: s % 60 }
}

export const isExternal = (url) => /^https?:\/\//i.test(url || '')
