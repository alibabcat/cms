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
