'use client'

import { useState } from 'react'
import { api } from '@/lib/api.js'
import { FiEye, FiEyeOff } from 'react-icons/fi'
import { Input } from '@/components/ui/input'

/**
 * Panel sign-in. The public site signs in with an OTP on a phone; the admin
 * panel does not — it takes the username and password set in the root .env
 * (ADMIN_USERNAME / ADMIN_PASSWORD) and posts them to /auth/admin-login.
 */
export default function AdminLoginView() {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      // The API sets the session as an HttpOnly cookie; nothing to store here.
      await api.post('/auth/admin-login', { username, password })
      window.location.href = '/admin'
    } catch (err) {
      setError(err.message)
      setPassword('')
      setLoading(false)
    }
  }

  return (
    <section className="section" style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}>
      <div className="card form-card" style={{ width: 420, textAlign: 'start' }}>
        <div className="logo" style={{ justifyContent: 'center', marginBottom: 20 }}>
          <img
            src="/uploads/kiawosch.png"
            alt="کیاوش"
            style={{ width: 40, height: 40, objectFit: 'contain' }}
            onError={(e) => {
              e.currentTarget.style.display = 'none'
              if (e.currentTarget.nextElementSibling) {
                e.currentTarget.nextElementSibling.style.display = 'grid'
              }
            }}
          />
          <span className="logo-badge" style={{ display: 'none' }}>ک</span>
          <span style={{ fontSize: 18 }}>ورود به پنل مدیریت</span>
        </div>

        {error && <div className="alert alert-error">{error}</div>}

        <form onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="admin-username">نام کاربری</label>
            <Input
              id="admin-username"
              name="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="admin"
              autoComplete="username"
              autoFocus
              required
              dir="ltr"
              style={{ textAlign: 'start' }}
            />
          </div>

          <div className="field">
            <label htmlFor="admin-password">رمز عبور</label>
            <div dir="ltr" style={{ position: 'relative' }}>
              <Input
                id="admin-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                autoComplete="current-password"
                required
                dir="ltr"
                style={{ textAlign: 'start', paddingInlineEnd: 38 }}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'پنهان کردن رمز عبور' : 'نمایش رمز عبور'}
                style={{
                  position: 'absolute',
                  insetInlineEnd: 8,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  color: 'var(--muted)',
                  display: 'grid',
                  placeItems: 'center',
                }}
              >
                {showPassword ? <FiEyeOff size={16} /> : <FiEye size={16} />}
              </button>
            </div>
          </div>

          <button className="btn btn-gold" style={{ width: '100%' }} disabled={loading}>
            {loading ? 'در حال بررسی...' : 'ورود به پنل'}
          </button>
        </form>
      </div>
    </section>
  )
}
