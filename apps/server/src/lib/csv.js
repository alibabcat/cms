// Exports for Excel (AD-14, BI-15): CSV with a UTF-8 byte-order mark, which Excel needs
// to read Persian text, and CRLF line ends.

/**
 * A cell as CSV text. A value Excel would run as a formula (starting =, +, - or @) is
 * prefixed with an apostrophe, so an exported name or comment cannot execute anything.
 */
export function csvCell(value) {
  if (value == null) return ''
  let text = value instanceof Date ? value.toISOString() : String(value)
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

/** `columns`: [[header, (row) => value], ...]. */
export function toCsv(columns, rows) {
  const lines = [columns.map(([h]) => csvCell(h)).join(',')]
  for (const row of rows) lines.push(columns.map(([, get]) => csvCell(get(row))).join(','))
  return '﻿' + lines.join('\r\n') + '\r\n'
}

/** Sends `csv` as a download named `<name>-<date>.csv`. */
export function sendCsv(res, name, csv) {
  const date = new Date().toISOString().slice(0, 10)
  res.setHeader('Content-Type', 'text/csv; charset=utf-8')
  res.setHeader('Content-Disposition', `attachment; filename="${name}-${date}.csv"`)
  res.setHeader('Cache-Control', 'no-store')
  res.send(csv)
}
