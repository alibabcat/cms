// Mirrors apps/server/src/lib/validators.js — standard Iranian national-ID
// checksum: 10 digits, the 10th is a control digit derived from a weighted
// sum of the first 9 (weights 10..2, mod 11).
export function isValidNationalCode(code) {
  const s = String(code ?? '').trim()
  if (!/^\d{10}$/.test(s)) return false
  if (/^(\d)\1{9}$/.test(s)) return false
  const digits = s.split('').map(Number)
  const check = digits[9]
  const sum = digits.slice(0, 9).reduce((acc, d, i) => acc + d * (10 - i), 0)
  const remainder = sum % 11
  return remainder < 2 ? check === remainder : check === 11 - remainder
}

// Mirrors normalizeMobile in apps/server/src/services/crm.js: Persian/Arabic digits to
// Latin, separators dropped, +98 / 0098 / a missing leading 0 turned into 09…
export function normalizeMobile(value) {
  let p = String(value ?? '')
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[^\d]/g, '')
  if (p.startsWith('00989')) p = '09' + p.slice(5)
  else if (p.startsWith('989')) p = '09' + p.slice(3)
  else if (p.startsWith('9') && p.length === 10) p = '0' + p
  return p
}

// An Iranian mobile number: 09 followed by 9 digits, after normalizeMobile. The CRM takes no other.
export function isValidMobile(value) {
  return /^09\d{9}$/.test(normalizeMobile(value))
}

export const MOBILE_ERROR = 'شماره موبایل معتبر نیست؛ ۱۱ رقم و با ۰۹ شروع شود (مثال: ۰۹۱۲۳۴۵۶۷۸۹)'
