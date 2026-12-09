import { createHash, randomInt } from 'node:crypto'
import { prisma } from '../config.js'
import { normalizePhone, isValidIranMobile, sendOtpSms } from './ippanel.js'
import { lookupSsoAccount, createSsoAccount, markSsoPhoneVerified } from './sso.js'
import { localUserFor } from '../routes/sso.js'

/**
 * Checkout's sign-in by SMS code (routes/otp.js), without the SSO's page.
 *
 * This server proves the number itself, then signs in as the SSO account holding
 * it (creating one for a new number), so the CRM lead and the ERP case are the
 * same ones an SSO sign-in reaches: both follow the SSO subject and the phone.
 * Responses never tell whether a number has an account.
 */

export const OTP_TTL_MS = 5 * 60_000
export const OTP_MAX_ATTEMPTS = 5
export const OTP_RESEND_MS = 60_000
const PHONE_SENDS_PER_HOUR = 5
const IP_SENDS_PER_HOUR = 20
const HOUR_MS = 60 * 60_000

const hash = (phone, code) => createHash('sha256').update(`${phone}:${code}`).digest('hex')

/** ip → send times in the last hour. One process serves the site, so memory is enough. */
const ipSends = new Map()
export function resetOtpLimits() { ipSends.clear() }

function ipAllowed(ip, now) {
  const recent = (ipSends.get(ip) || []).filter((t) => now - t < HOUR_MS)
  ipSends.set(ip, recent)
  return recent.length < IP_SENDS_PER_HOUR
}

const fail = (status, message, extra = {}) => ({ ok: false, status, message, ...extra })

/** Make and text a code for `rawPhone`. */
export async function issueOtp(rawPhone, ip, now = Date.now()) {
  const phone = normalizePhone(rawPhone)
  if (!isValidIranMobile(phone)) return fail(400, 'شماره‌ی همراه معتبر نیست')
  const last = await prisma.otpCode.findFirst({ where: { phone }, orderBy: { createdAt: 'desc' } })
  if (last && now - new Date(last.createdAt).getTime() < OTP_RESEND_MS) {
    const wait = Math.ceil((OTP_RESEND_MS - (now - new Date(last.createdAt).getTime())) / 1000)
    return fail(429, `برای ارسال دوباره ${wait} ثانیه صبر کنید`, { resendIn: wait })
  }
  const sentLastHour = await prisma.otpCode.count({ where: { phone, createdAt: { gte: new Date(now - HOUR_MS) } } })
  if (sentLastHour >= PHONE_SENDS_PER_HOUR || !ipAllowed(ip || 'unknown', now)) {
    return fail(429, 'تعداد درخواست کد زیاد است؛ کمی بعد دوباره تلاش کنید')
  }
  ipSends.get(ip || 'unknown').push(now)
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0')
  // A new code retires the older ones: only the latest SMS works.
  await prisma.otpCode.updateMany({ where: { phone, used: false }, data: { used: true } })
  await prisma.otpCode.create({ data: { phone, code: hash(phone, code), expiresAt: new Date(now + OTP_TTL_MS) } })
  const sms = await sendOtpSms(phone, code)
  if (!sms.sent && sms.provider !== 'console') return fail(502, 'ارسال پیامک ممکن نشد؛ کمی بعد دوباره تلاش کنید')
  return { ok: true, phone, resendIn: OTP_RESEND_MS / 1000 }
}

/**
 * Check `code` for `rawPhone` without using it up: returns the row to consume once
 * the sign-in behind it has worked, so an SSO outage does not cost the buyer their code.
 */
export async function checkOtp(rawPhone, rawCode, now = Date.now()) {
  const phone = normalizePhone(rawPhone)
  const code = String(rawCode ?? '').replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).trim()
  if (!isValidIranMobile(phone) || !/^\d{6}$/.test(code)) return fail(400, 'کد واردشده معتبر نیست')
  const row = await prisma.otpCode.findFirst({ where: { phone, used: false }, orderBy: { createdAt: 'desc' } })
  if (!row || new Date(row.expiresAt).getTime() < now || row.attempts >= OTP_MAX_ATTEMPTS) {
    return fail(400, 'کد منقضی شده است؛ کد تازه بگیرید')
  }
  if (row.code !== hash(phone, code)) {
    const attempts = row.attempts + 1
    await prisma.otpCode.update({ where: { id: row.id }, data: { attempts, ...(attempts >= OTP_MAX_ATTEMPTS ? { used: true } : {}) } })
    return fail(400, attempts >= OTP_MAX_ATTEMPTS ? 'تعداد تلاش‌ها تمام شد؛ کد تازه بگیرید' : 'کد اشتباه است')
  }
  return { ok: true, phone, rowId: row.id }
}

/** Use the code up; false when another request already did (the same code sent twice). */
export async function consumeOtp(rowId) {
  const { count } = await prisma.otpCode.updateMany({ where: { id: rowId, used: false }, data: { used: true } })
  return count === 1
}

/** The local user for the SSO account holding `phone` (proven by SMS), creating the account for a new number. */
export async function signInWithPhone(phone) {
  let sub = (await lookupSsoAccount({ phone }))?.id
  if (!sub) sub = (await createSsoAccount({ phone })).sub
  // The number was just proven here; the panel and CRM read this flag.
  await markSsoPhoneVerified(sub, phone)
  return localUserFor({ sub, phoneNumber: phone })
}
