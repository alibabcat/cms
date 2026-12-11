// utm_date: not a standard UTM key, the Jalali date a link was published, written
// 1405_09_10. Variants of that date (1405-9-10, 1405/09/10, Persian or Arabic digits)
// are folded into that one form so they count as one date; any other text is kept as
// it was sent, so nothing a link carried is lost.

const DATE_RE = /^(\d{4})[_\-/.](\d{1,2})[_\-/.](\d{1,2})$/

export function normalizeUtmDate(value) {
  if (typeof value !== 'string') return ''
  const text = value
    .trim()
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
  const m = DATE_RE.exec(text)
  if (!m) return text.slice(0, 40)
  const [, year, month, day] = m
  if (Number(month) < 1 || Number(month) > 12 || Number(day) < 1 || Number(day) > 31) return text.slice(0, 40)
  return `${year}_${month.padStart(2, '0')}_${day.padStart(2, '0')}`
}
