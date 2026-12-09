'use client'

import { useEffect } from 'react'
import { useSearchParams } from 'next/navigation'
import { FiShield, FiRefreshCw, FiArrowRight } from 'react-icons/fi'

/**
 * Sign-in and sign-up both happen on the KiaWosch SSO now, by SMS code. This page
 * only sends the browser there (via the API's /auth/sso/start, which also lets a
 * new number register) and shows what went wrong when it comes back with ?error=.
 * The way back in is the API's /auth/sso/callback, which sets the session as an
 * HttpOnly cookie and sends the browser on to where it was going.
 */

const ERRORS = {
  sso_denied: 'ورود از طریق سامانه هویت لغو شد.',
  sso_invalid_callback: 'پاسخ سامانه هویت ناقص بود. دوباره تلاش کنید.',
  sso_expired: 'درخواست ورود منقضی شده بود. دوباره تلاش کنید.',
  sso_unconfigured: 'ورود یکپارچه روی این سایت تنظیم نشده است.',
  ip_not_allowed: 'ورود از این IP مجاز نیست.',
}

export default function LoginView() {
  const params = useSearchParams()
  const error = params.get('error')
  // Only a path on this site is passed on, never a full URL; the API checks again.
  const requested = params.get('redirect')
  const next = requested && requested.startsWith('/') && !requested.startsWith('//') ? requested : ''
  const startUrl = `/api/auth/sso/start${next ? `?next=${encodeURIComponent(next)}` : ''}`

  useEffect(() => {
    if (!error) window.location.replace(startUrl)
  }, [error, startUrl])

  return (
    <div className="auth-page">
      <div className="auth-shell" dir="rtl">
        <div className="auth-card">
          <h1 className="auth-title">ورود یا ثبت‌نام</h1>
          {error ? (
            <>
              <div className="auth-msg auth-msg-error">
                {ERRORS[error] || 'ورود از طریق سامانه هویت ناموفق بود.'}
              </div>
              <button className="auth-submit" onClick={() => window.location.assign(startUrl)}>
                <FiRefreshCw style={{ verticalAlign: -2, marginInlineEnd: 6 }} />
                تلاش دوباره
              </button>
              {/* prompt=login: the SSO shows its sign-in screen instead of reusing the account that just failed. */}
              <a
                href={`/api/auth/sso/start?prompt=login${next ? `&next=${encodeURIComponent(next)}` : ''}`}
                className="auth-ghost"
                style={{ display: 'block', textAlign: 'center', marginTop: 12 }}
              >
                ورود با حساب دیگر
              </a>
              <a href="/"className="auth-ghost" style={{ display: 'block', textAlign: 'center', marginTop: 12 }}>
                <FiArrowRight style={{ verticalAlign: -2, marginInlineEnd: 4 }} />
                بازگشت به سایت
              </a>
            </>
          ) : (
            <p className="auth-sub">
              <FiShield style={{ verticalAlign: -2, marginInlineEnd: 6 }} />
              در حال انتقال به سامانه ورود...
            </p>
          )}
        </div>
      </div>
    </div>
  )
}
