'use client'

import { useEffect, useState } from 'react'
import { api, AUTH_EVENT } from '@/lib/api.js'
import { getAttribution } from '@/lib/attribution.js'
import {
  FiMapPin,
  FiPhone,
  FiMail,
  FiClock,
  FiSend,
  FiCheckCircle,
  FiMessageSquare,
  FiNavigation,
  FiExternalLink,
} from 'react-icons/fi'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { RevealGroup } from '@/components/Reveal.jsx'
import { isValidMobile, normalizeMobile, MOBILE_ERROR } from '@/lib/validators.js'

// What the visitor typed when sending failed, so a reload or a later visit does not make them type it again.
const DRAFT_KEY = 'kiawosch.contactDraft'
const DRAFT_FIELDS = ['name', 'phone', 'email', 'subject', 'message']

function saveDraft(form) {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(Object.fromEntries(DRAFT_FIELDS.map((key) => [key, String(form[key] ?? '')]))))
  } catch {
    // Storage blocked: the fields still hold the text on this page.
  }
}

function readDraft() {
  try {
    const draft = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null')
    if (!draft || typeof draft !== 'object') return null
    return Object.fromEntries(DRAFT_FIELDS.filter((key) => typeof draft[key] === 'string' && draft[key]).map((key) => [key, draft[key]]))
  } catch {
    return null
  }
}

function clearDraft() {
  try {
    localStorage.removeItem(DRAFT_KEY)
  } catch {
    // Nothing to clear.
  }
}

export default function ContactView() {
  const [user, setUser] = useState(null)
  const [form, setForm] = useState({
    name: '',
    phone: '',
    email: '',
    subject: 'درخواست مشاوره دوره',
    message: '',
  })
  const [state, setState] = useState({ error: '', success: '', loading: false })
  const [phoneError, setPhoneError] = useState('')

  // localStorage is read after mount: reading it during render breaks the prerender.
  useEffect(() => {
    const draft = readDraft()
    if (draft) setForm((prev) => ({ ...prev, ...draft }))
  }, [])

  useEffect(() => {
    let live = true
    function prefillFromAuth() {
      api
        .get('/auth/me')
        .then((u) => {
          if (!live) return
          setUser(u)
          const email = u.email && !u.email.endsWith('@kiawosch.local') ? u.email : ''
          setForm((prev) => ({
            ...prev,
            name: prev.name || u.name || '',
            phone: prev.phone || u.phone || '',
            email: prev.email || email,
          }))
        })
        .catch(() => {})
    }
    prefillFromAuth()
    window.addEventListener(AUTH_EVENT, prefillFromAuth)
    window.addEventListener('storage', prefillFromAuth)
    return () => {
      live = false
      window.removeEventListener(AUTH_EVENT, prefillFromAuth)
      window.removeEventListener('storage', prefillFromAuth)
    }
  }, [])

  async function submit(e) {
    e.preventDefault()
    if (!isValidMobile(form.phone)) {
      setPhoneError(MOBILE_ERROR)
      return
    }
    setState({ error: '', success: '', loading: true })
    try {
      const res = await api.post('/messages', {
        ...form,
        phone: normalizeMobile(form.phone),
        source: 'وب‌سایت کیاوش - صفحه تماس و مشاوره',
        ...getAttribution(),
      })
      setState({
        success: res.message || 'درخواست شما با موفقیت ثبت شد. مشاوران موسسه کیاوش به زودی با شما تماس خواهند گرفت.',
        error: '',
        loading: false,
      })
      clearDraft()
      const email = user?.email && !user.email.endsWith('@kiawosch.local') ? user.email : ''
      setForm({
        name: user?.name || '',
        phone: user?.phone || '',
        email,
        subject: 'درخواست مشاوره دوره',
        message: '',
      })
    } catch (err) {
      saveDraft(form)
      setState({ error: err.message, success: '', loading: false })
    }
  }

  return (
    <>
      <section className="page-hero">
        <div className="container">
          <span className="badge badge-gold">ارتباط با موسسه کیاوش</span>
          <h1 className="mt-2">تماس با ما و درخواست مشاوره VIP</h1>
          <p className="muted-sub mt-1">مشاوران و اساتید کیاوش همواره برای راهنمایی شما آماده هستند</p>
        </div>
      </section>

      <section className="section">
        <div className="container" style={{ maxWidth: 1040 }}>
          <RevealGroup className="grid grid-2 contact-grid" style={{ gap: 32, alignItems: 'start' }}>
            {/* Left: Contact Info Cards */}
            <div>
              <div className="card" style={{ textAlign: 'right', padding: 26, marginBottom: 20 }}>
                <h3 style={{ fontSize: 18, fontWeight: 900, marginBottom: 18, color: 'var(--green)' }}>
                  اطلاعات تماس موسسه
                </h3>

                <div className="row mt-2" style={{ alignItems: 'flex-start' }}>
                  <div className="icon" style={{ width: 42, height: 42, flexShrink: 0, margin: 0 }}>
                    <FiMapPin />
                  </div>
                  <div>
                    <strong>آدرس موسسه</strong>
                    <p className="muted" style={{ fontSize: 13.5, marginTop: 2 }}>تهران، فرمانیه، خیابان لواسانی</p>
                  </div>
                </div>

                <div className="row mt-2" style={{ alignItems: 'flex-start' }}>
                  <div className="icon" style={{ width: 42, height: 42, flexShrink: 0, margin: 0 }}>
                    <FiPhone />
                  </div>
                  <div>
                    <strong>شماره تماس مستقیم</strong>
                    <p className="muted" dir="ltr" style={{ fontSize: 14, marginTop: 2, textAlign: 'right' }}>
                      ۰۲۱-۲۲۲۹۲۴۰۸
                    </p>
                  </div>
                </div>

                <div className="row mt-2" style={{ alignItems: 'flex-start' }}>
                  <div className="icon" style={{ width: 42, height: 42, flexShrink: 0, margin: 0 }}>
                    <FiMail />
                  </div>
                  <div>
                    <strong>پست الکترونیک</strong>
                    <p className="muted" style={{ fontSize: 13.5, marginTop: 2 }}>support@kiawosch.com</p>
                  </div>
                </div>

                <div className="row mt-2" style={{ alignItems: 'flex-start' }}>
                  <div className="icon" style={{ width: 42, height: 42, flexShrink: 0, margin: 0 }}>
                    <FiClock />
                  </div>
                  <div>
                    <strong>ساعات کاری و پاسخگویی</strong>
                    <p className="muted" style={{ fontSize: 13.5, marginTop: 2 }}>یکشنبه تا جمعه: ۱۰ صبح الی ۱۸ عصر</p>
                  </div>
                </div>
              </div>

              {/* Map Box */}
              <div
                className="card"
                style={{
                  padding: 0,
                  overflow: 'hidden',
                  border: '1px solid var(--border)',
                  borderRadius: 12,
                }}
              >
                <div style={{ padding: '14px 18px', background: 'var(--bg-2)', borderBottom: '1px solid var(--border)' }}>
                  <div className="row-between">
                    <span style={{ fontSize: 14, fontWeight: 700 }}>
                      <FiNavigation style={{ verticalAlign: -2, marginInlineEnd: 4 }} /> موقعیت تقریبی موسسه (فرمانیه)
                    </span>
                    <a
                      href="https://maps.google.com/?q=Farmaniyeh,Tehran,Iran"
                      target="_blank"
                      rel="noreferrer"
                      className="hero-link"
                      style={{ fontSize: 12 }}
                    >
                      گوگل مپ <FiExternalLink style={{ verticalAlign: -2 }} />
                    </a>
                  </div>
                </div>

                {/* Dark Styled Map Visual Representation */}
                <div
                  style={{
                    height: 200,
                    background: 'radial-gradient(ellipse at center, #0a2b21 0%, #010403 100%)',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    position: 'relative',
                  }}
                >
                  {/* Map Grid Pattern */}
                  <svg
                    style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0.2 }}
                    xmlns="http://www.w3.org/2000/svg"
                  >
                    <defs>
                      <pattern id="grid" width="30" height="30" patternUnits="userSpaceOnUse">
                        <path d="M 30 0 L 0 0 0 30" fill="none" stroke="#2fbf8f" strokeWidth="0.5" />
                      </pattern>
                    </defs>
                    <rect width="100%" height="100%" fill="url(#grid)" />
                  </svg>

                  {/* Pin */}
                  <div
                    style={{
                      width: 48,
                      height: 48,
                      borderRadius: '50%',
                      background: 'rgba(13, 109, 77, 0.2)',
                      border: '2px solid var(--green)',
                      display: 'grid',
                      placeItems: 'center',
                      color: 'var(--green)',
                      boxShadow: '0 0 20px rgba(13, 109, 77, 0.5)',
                      zIndex: 2,
                    }}
                  >
                    <FiMapPin size={22} />
                  </div>
                  <span style={{ fontSize: 13, fontWeight: 800, marginTop: 8, color: '#f7faf8', zIndex: 2 }}>
                    موسسه آموزشی کیاوش — تهران، فرمانیه
                  </span>
                </div>
              </div>
            </div>

            {/* Right: Lead & Consultation Request Form (Directly Connected to CRM) */}
            <div className="card" style={{ padding: 32, textAlign: 'right' }}>
              <h3 style={{ fontSize: 20, fontWeight: 900, marginBottom: 8 }}>
                فرم ثبت درخواست مشاوره و پیام
              </h3>
              <p className="muted" style={{ fontSize: 13.5, marginBottom: 20 }}>
                اطلاعات خود را وارد کنید؛ اطلاعات شما مستقیماً در سامانه مدیریت مشتریان (CRM) کیاوش ثبت شده و کارشناس مربوطه با شما ارتباط خواهد گرفت.
              </p>

              <form onSubmit={submit}>
                <div className="field">
                  <label>نام و نام خانوادگی *</label>
                  <Input
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="مثلا: رضا احمدی"
                    required
                  />
                </div>

                <div className="field-row">
                  <div className={`field${phoneError ? ' has-error' : ''}`}>
                    <label>شماره تماس مستقیم (موبایل) *</label>
                    <Input
                      type="tel"
                      value={form.phone}
                      onChange={(e) => {
                        setForm({ ...form, phone: e.target.value })
                        setPhoneError('')
                      }}
                      onBlur={() => setPhoneError(form.phone.trim() && !isValidMobile(form.phone) ? MOBILE_ERROR : '')}
                      placeholder="۰۹۱۲۳۴۵۶۷۸۹"
                      required
                      inputMode="tel"
                      autoComplete="tel"
                      dir="ltr"
                      style={{ textAlign: 'right' }}
                      aria-invalid={!!phoneError}
                    />
                    {phoneError && <span className="field-error" role="alert">{phoneError}</span>}
                  </div>
                  <div className="field">
                    <label>پست الکترونیک (ایمیل)</label>
                    <Input
                      type="email"
                      value={form.email}
                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                      placeholder="you@example.com"
                    />
                  </div>
                </div>

                <div className="field">
                  <label>موضوع درخواست</label>
                  <Select value={form.subject} onValueChange={(v) => setForm({ ...form, subject: v })}>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="انتخاب موضوع" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="درخواست مشاوره دوره">درخواست مشاوره دوره‌های آموزشی</SelectItem>
                      <SelectItem value="مشاوره بسته VIP">مشاوره اختصاصی و منتورینگ VIP</SelectItem>
                      <SelectItem value="پشتیبانی آموزشی">پشتیبانی و سوالات فنی</SelectItem>
                      <SelectItem value="همکاری و پیشنهادات">همکاری و سایر امور</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="field">
                  <label>پیام یا توضیحات شما *</label>
                  <Textarea
                    value={form.message}
                    onChange={(e) => setForm({ ...form, message: e.target.value })}
                    placeholder="سطح آشنایی خود با بازارهای مالی یا سوالات خود را بنویسید..."
                    style={{ minHeight: 120 }}
                    required
                  />
                </div>

                {/* Result right above the button that produced it. */}
                {state.error && <div className="alert alert-error" role="alert">{state.error}</div>}
                {state.success && (
                  <div className="alert alert-ok" role="status" style={{ fontSize: 14 }}>
                    <FiCheckCircle style={{ verticalAlign: -2, marginInlineEnd: 6 }} />
                    {state.success}
                  </div>
                )}

                <button className="btn btn-gold" style={{ width: '100%' }} disabled={state.loading}>
                  <FiSend style={{ verticalAlign: -2 }} />
                  {state.loading ? 'در حال ثبت در سیستم CRM...' : 'ارسال درخواست مشاوره'}
                </button>
              </form>
            </div>
          </RevealGroup>
        </div>
      </section>
    </>
  )
}
