'use client'

import { useState } from 'react'
import { FiPhoneCall, FiCheck } from 'react-icons/fi'
import { api } from '@/lib/api.js'
import { getAttribution } from '@/lib/attribution.js'
import { track } from '@/lib/track.js'
import { isValidMobile, normalizeMobile, MOBILE_ERROR } from '@/lib/validators.js'

/**
 * «درخواست مشاوره» on a teacher's profile (MP-16): saved as a contact message and sent
 * to the CRM like the contact form (routes/messages.js, with its retries), marked with
 * the teacher, so the sales team calls back about this teacher's class.
 */
export default function ConsultRequestForm({ instructor, courseTitle = '' }) {
  const [form, setForm] = useState({ name: '', phone: '', message: '' })
  const [state, setState] = useState({ sending: false, done: '', error: '' })
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })

  async function submit(e) {
    e.preventDefault()
    if (!isValidMobile(form.phone)) {
      setState({ sending: false, done: '', error: MOBILE_ERROR })
      return
    }
    setState({ sending: true, done: '', error: '' })
    try {
      const res = await api.post('/messages', {
        name: form.name,
        phone: normalizeMobile(form.phone),
        subject: `مشاوره انتخاب مدرس: ${instructor.name}`,
        message: [
          `درخواست مشاوره برای کلاس ${instructor.name}${courseTitle ? ` (${courseTitle})` : ''}.`,
          form.message.trim(),
        ].filter(Boolean).join('\n'),
        source: `instructor-consult:${instructor.slug}`,
        ...getAttribution(),
      })
      track('consult_request', { instructor: instructor.slug })
      setState({ sending: false, done: res.message || 'درخواست شما ثبت شد؛ کارشناسان ما به‌زودی تماس می‌گیرند.', error: '' })
    } catch (err) {
      setState({ sending: false, done: '', error: err.message })
    }
  }

  if (state.done) {
    return <p className="pf-consult-done" role="status"><FiCheck /> {state.done}</p>
  }

  return (
    <form className="pf-consult" onSubmit={submit}>
      <div className="pf-consult-fields">
        <label>
          <span>نام و نام خانوادگی</span>
          <input value={form.name} onChange={set('name')} required autoComplete="name" />
        </label>
        <label>
          <span>شماره موبایل</span>
          <input value={form.phone} onChange={set('phone')} required type="tel" inputMode="tel" dir="ltr" autoComplete="tel" placeholder="۰۹۱۲۳۴۵۶۷۸۹" aria-invalid={state.error === MOBILE_ERROR} />
        </label>
      </div>
      <label>
        <span>سؤال شما (اختیاری)</span>
        <textarea value={form.message} onChange={set('message')} rows={3} maxLength={1000} />
      </label>
      {state.error && <p className="pf-consult-error" role="alert">{state.error}</p>}
      <button type="submit" className="btn btn-gold btn-matte" disabled={state.sending}>
        <FiPhoneCall /> {state.sending ? 'در حال ارسال…' : 'درخواست تماس مشاور'}
      </button>
      <small className="muted">شماره شما فقط برای تماس کارشناس آموزش استفاده می‌شود.</small>
    </form>
  )
}
