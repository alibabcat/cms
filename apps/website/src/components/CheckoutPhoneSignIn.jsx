'use client'

import { useEffect, useState } from 'react'
import { FiCheck, FiLoader } from 'react-icons/fi'
import { api } from '@/lib/api.js'
import { Input } from '@/components/ui/input'
import { InputOTP, InputOTPGroup, InputOTPSlot, InputOTPSeparator } from '@/components/ui/input-otp'

/**
 * Checkout's sign-in in place: phone number, then the SMS code (server routes/otp.js).
 * A number with an account signs into it; a new number gets one. Calls `onSignedIn`
 * once the session cookie is set, and the page reads /auth/me again.
 */

const toLatin = (v) => String(v || '').replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0)).replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))

export default function CheckoutPhoneSignIn({ initialPhone = '', intro, onSignedIn }) {
  const [step, setStep] = useState('phone')
  const [phone, setPhone] = useState(initialPhone)
  const [code, setCode] = useState('')
  const [wait, setWait] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  // The code boxes' look: idle, checking (light sweeps across), ok (green wave), wrong (shake).
  const [otpState, setOtpState] = useState('idle')
  // Bumped on every wrong code so the shake replays even twice in a row.
  const [shakeKey, setShakeKey] = useState(0)

  useEffect(() => {
    if (wait <= 0) return
    const t = setTimeout(() => setWait((w) => w - 1), 1000)
    return () => clearTimeout(t)
  }, [wait])

  async function sendCode(e) {
    e?.preventDefault()
    const number = toLatin(phone).replace(/\D/g, '')
    if (!/^09\d{9}$/.test(number)) return setError('شماره همراه را به شکل ۰۹xxxxxxxxx وارد کنید')
    setBusy(true)
    setError('')
    try {
      const res = await api.post('/auth/otp/request', { phone: number })
      setPhone(number)
      setCode('')
      setOtpState('idle')
      setStep('code')
      setWait(res.resendIn || 60)
    } catch (err) {
      setError(err.message)
      // Asked too soon: still show the code step with the time left.
      if (err.data?.resendIn) {
        setPhone(number)
        setStep('code')
        setWait(err.data.resendIn)
      }
    } finally {
      setBusy(false)
    }
  }

  async function verify(e, value = code) {
    e?.preventDefault()
    const digits = toLatin(value).replace(/\D/g, '')
    if (digits.length !== 6) return setError('کد ۶ رقمی پیامک‌شده را وارد کنید')
    if (busy) return
    setBusy(true)
    setError('')
    setOtpState('checking')
    try {
      await api.post('/auth/otp/verify', { phone, code: digits })
      setOtpState('ok')
      // Let the green wave play before the card gives way to the signed-in view.
      await new Promise((r) => setTimeout(r, 900))
      await onSignedIn?.()
    } catch (err) {
      setError(err.message)
      setOtpState('wrong')
      setShakeKey((k) => k + 1)
      setBusy(false)
    }
  }

  return (
    <div className="card mb-2" style={{ background: 'var(--bg-2)', padding: 16, fontSize: 13.5 }}>
      {step === 'phone' ? (
        <form onSubmit={sendCode} noValidate>
          <p style={{ marginBottom: 12 }}>{intro || 'برای ثبت‌نام، شماره همراه خود را وارد کنید تا کد تأیید برایتان پیامک شود.'}</p>
          <div className="field" style={{ marginBottom: 10 }}>
            <label htmlFor="checkout-phone">شماره همراه</label>
            <Input
              id="checkout-phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              dir="ltr"
              className="text-end"
              placeholder="09123456789"
              maxLength={14}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              aria-invalid={!!error}
              autoFocus
            />
          </div>
          {error && <p className="field-error" role="alert" style={{ marginBottom: 10 }}>{error}</p>}
          <button className="btn btn-gold btn-sm" disabled={busy}>
            {busy && <FiLoader className="spin" style={{ verticalAlign: -2 }} />} ارسال کد
          </button>
        </form>
      ) : (
        <form onSubmit={verify} noValidate>
          <p style={{ marginBottom: 12 }}>
            کد ۶ رقمی پیامک‌شده به <strong dir="ltr">{phone}</strong> را وارد کنید.
          </p>
          <div className="field" style={{ marginBottom: 10 }}>
            <label htmlFor="checkout-code">کد تأیید</label>
            {/* Digits run left to right; the row is centred under the label. */}
            <div dir="ltr" className="otp-wrap">
              <InputOTP
                id="checkout-code"
                maxLength={6}
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="^[0-9۰-۹٠-٩]*$"
                value={code}
                onChange={(v) => {
                  setCode(toLatin(v).replace(/\D/g, '').slice(0, 6))
                  setError('')
                  if (otpState !== 'checking' && otpState !== 'ok') setOtpState('idle')
                }}
                // A full code goes off by itself, as on most sign-in pages.
                onComplete={(v) => verify(null, v)}
                autoFocus
                containerClassName="otp-row"
              >
                <div key={shakeKey} className={`otp-slots otp-${otpState}`} data-state={otpState}>
                  <InputOTPGroup>
                    {[0, 1, 2].map((i) => <InputOTPSlot key={i} index={i} className="otp-slot" style={{ '--i': i }} aria-invalid={otpState === 'wrong'} />)}
                  </InputOTPGroup>
                  <InputOTPSeparator className="otp-sep" />
                  <InputOTPGroup>
                    {[3, 4, 5].map((i) => <InputOTPSlot key={i} index={i} className="otp-slot" style={{ '--i': i }} aria-invalid={otpState === 'wrong'} />)}
                  </InputOTPGroup>
                </div>
              </InputOTP>
            </div>
            {otpState === 'ok' && (
              <p className="otp-ok-text" role="status">
                <span className="otp-check" aria-hidden="true"><FiCheck /></span> کد تأیید شد
              </p>
            )}
          </div>
          {error && <p className="field-error" role="alert" style={{ marginBottom: 10 }}>{error}</p>}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <button className="btn btn-gold btn-sm" disabled={busy || code.length !== 6}>
              {busy && otpState !== 'ok' && <FiLoader className="spin" style={{ verticalAlign: -2 }} />} تأیید و ادامه
            </button>
            <button type="button" className="btn btn-outline btn-sm" disabled={busy || wait > 0} onClick={sendCode}>
              {wait > 0 ? `ارسال دوباره (${wait.toLocaleString('fa-IR')} ثانیه)` : 'ارسال دوباره'}
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={busy}
              onClick={() => { setStep('phone'); setCode(''); setError(''); setOtpState('idle') }}
            >
              تغییر شماره
            </button>
          </div>
        </form>
      )}
    </div>
  )
}
