import { Router } from 'express'
import { getClientIp } from '../middleware/auth.js'
import { setOtpSession } from '../lib/session.js'
import { issueOtp, checkOtp, consumeOtp, signInWithPhone } from '../services/otp.js'
import { isPanelRole } from '../lib/roles.js'

/**
 * Checkout's sign-in by phone and SMS code, in place on the page (services/otp.js).
 * The header's «ورود / عضویت» and /login still go through the SSO.
 */

const router = Router()

router.post('/request', async (req, res) => {
  try {
    const result = await issueOtp(req.body?.phone, getClientIp(req))
    if (!result.ok) return res.status(result.status).json({ message: result.message, resendIn: result.resendIn })
    res.json({ resendIn: result.resendIn })
  } catch (e) {
    console.error('[otp] request failed:', e.message)
    res.status(500).json({ message: 'ارسال کد ممکن نشد؛ کمی بعد دوباره تلاش کنید' })
  }
})

router.post('/verify', async (req, res) => {
  const checked = await checkOtp(req.body?.phone, req.body?.code).catch((e) => {
    console.error('[otp] check failed:', e.message)
    return { ok: false, status: 500, message: 'بررسی کد ممکن نشد؛ دوباره تلاش کنید' }
  })
  if (!checked.ok) return res.status(checked.status).json({ message: checked.message })

  // The code is used up only once the sign-in behind it worked, so an SSO outage
  // leaves the buyer free to try the same code again.
  let user
  try {
    user = await signInWithPhone(checked.phone)
  } catch (e) {
    console.error('[otp] SSO sign-in failed:', e.message)
    return res.status(502).json({ message: 'ورود موقتاً ممکن نیست؛ چند لحظه بعد همین کد را دوباره بزنید' })
  }
  // The admin signs in at /admin with a password, never by an SMS code here.
  if (isPanelRole(user.role)) return res.status(403).json({ message: 'این حساب از این صفحه وارد نمی‌شود' })
  if (!(await consumeOtp(checked.rowId))) return res.status(400).json({ message: 'کد منقضی شده است؛ کد تازه بگیرید' })

  setOtpSession(res, user)
  res.json({ ok: true })
})

export default router
