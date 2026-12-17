'use client'

import { useCallback, useEffect, useState } from 'react'
import { api } from '@/lib/api.js'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { FiMessageSquare, FiSend, FiSmartphone, FiAlertTriangle, FiCheckCircle } from 'react-icons/fi'

const EVENT_LINK = 'https://event.kiawosch.com/'

/**
 * Suggested text. The placeholders are filled by the server at send time from
 * the gathering as it is then, so a changed date never goes out stale:
 * {name} each buyer's name, {title} the gathering, {date} its day,
 * {time} its hours, {when} day and hours together.
 */
const DEFAULT_MESSAGE = [
  '{name} گرامی، با سلام و احترام',
  'از ثبت‌نام شما در «{title}» سپاسگزاریم.',
  'دعوت‌نامه رسمی شما، شامل زمان و نشانی محل برگزاری و جزئیات ورود، آماده است. لطفاً آن را از طریق لینک زیر دریافت فرمایید:',
  EVENT_LINK,
  'زمان برگزاری: {when}',
  'مشتاق دیدار شما هستیم.',
  'با احترام، موسسه کیاوش',
].join('\n')

const PLACEHOLDERS = [
  ['{name}', 'نام خریدار'],
  ['{title}', 'نام دورهمی'],
  ['{date}', 'تاریخ'],
  ['{time}', 'ساعت'],
  ['{when}', 'تاریخ و ساعت'],
]

/**
 * A text saved before the placeholders existed has this gathering's date
 * written out: turn it back into the placeholders so it follows the date.
 */
function withPlaceholders(text, vars) {
  let out = text
  for (const key of ['when', 'date', 'title']) {
    const value = vars?.[key]
    if (value && value.length > 3) out = out.replaceAll(value, `{${key}}`)
  }
  return out
}

function fillPreview(text, vars) {
  return text
    .replaceAll('{name}', 'علی محمدی')
    .replaceAll('{title}', vars?.title || '')
    .replaceAll('{date}', vars?.date || '')
    .replaceAll('{time}', vars?.time || '')
    .replaceAll('{when}', vars?.when || '')
}

/**
 * Persian SMS are UCS-2: 70 characters fit in one message, and a longer text
 * is split into parts of 67. Shown so the admin knows what a send costs.
 */
function smsParts(text) {
  const n = [...text].length
  if (n === 0) return 0
  return n <= 70 ? 1 : Math.ceil(n / 67)
}

/**
 * Free-text SMS (ippanel) to everyone who paid for a gathering. The server
 * only allows the send-to-all after the gathering's registration has closed,
 * records every number that got it, and never sends the same number twice —
 * pressing the button again only reaches whoever failed or paid since.
 */
export default function EventSmsPanel() {
  // events.json's gatherings and the ERP's, from the server.
  const [events, setEvents] = useState([])
  const [eventId, setEventId] = useState('')
  const [info, setInfo] = useState(null)
  const [message, setMessage] = useState('')
  // Empty = the signed-in admin's own number.
  const [testPhone, setTestPhone] = useState('')
  const [busy, setBusy] = useState('')
  const [result, setResult] = useState(null)
  useEffect(() => {
    api
      .get('/notifications/event-sms')
      .then((list) => {
        setEvents(list)
        setEventId((current) => current || (list[0] ? String(list[0].id) : ''))
      })
      .catch((err) => setResult({ type: 'error', text: err.message }))
  }, [])

  const load = useCallback(() => {
    if (!eventId) return
    api
      .get(`/notifications/event-sms/${eventId}`)
      .then((d) => {
        setInfo(d)
        // What was last sent for this gathering, else the suggested text.
        setMessage(d.lastMessage ? withPlaceholders(d.lastMessage, d.vars) : DEFAULT_MESSAGE)
      })
      .catch((err) => setResult({ type: 'error', text: err.message }))
  }, [eventId])

  useEffect(() => {
    setInfo(null)
    setResult(null)
    load()
  }, [load])

  const sample = fillPreview(message, info?.vars)
  const parts = smsParts(sample)
  const pending = info ? info.recipients - info.alreadySent : 0

  async function sendTest() {
    setBusy('test')
    setResult(null)
    try {
      const r = await api.post(`/notifications/event-sms/${eventId}`, { message, test: true, testPhone: testPhone.trim() })
      setResult({
        type: 'ok',
        text:
          r.provider === 'console'
            ? 'ippanel تنظیم نشده؛ پیامک آزمایشی فقط در کنسول سرور چاپ شد.'
            : `پیامک آزمایشی به شماره ${r.to} ارسال شد. لطفاً متن و لینک را روی گوشی بررسی کنید.${testPhone.trim() ? ' (به‌جای {name} یک نام نمونه گذاشته شد.)' : ''}`,
      })
    } catch (err) {
      setResult({ type: 'error', text: err.message })
    } finally {
      setBusy('')
    }
  }

  async function sendAll() {
    if (!info || pending <= 0) return
    const ok = window.confirm(
      `این پیامک برای ${pending.toLocaleString('fa-IR')} خریدار «${info.title}» ارسال می‌شود ` +
        `(هر نفر ${parts.toLocaleString('fa-IR')} پیامک). این کار قابل برگشت نیست. ادامه می‌دهید؟`,
    )
    if (!ok) return
    setBusy('all')
    setResult(null)
    try {
      const r = await api.post(`/notifications/event-sms/${eventId}`, { message })
      const lines = [`${r.sent.toLocaleString('fa-IR')} پیامک ارسال شد.`]
      if (r.skipped) lines.push(`${r.skipped.toLocaleString('fa-IR')} نفر قبلاً این پیامک را گرفته بودند و دوباره ارسال نشد.`)
      if (r.failed) lines.push(`${r.failed.toLocaleString('fa-IR')} ارسال ناموفق بود؛ با زدن دوباره دکمه فقط برای همین افراد تکرار می‌شود.`)
      setResult({ type: r.failed ? 'error' : 'ok', text: lines.join(' ') })
      load()
    } catch (err) {
      setResult({ type: 'error', text: err.message })
    } finally {
      setBusy('')
    }
  }

  if (!events.length) return null

  return (
    <div className="card" style={{ padding: 24, maxWidth: 640, marginTop: 28 }}>
      <h3 style={{ fontSize: 18, fontWeight: 900, marginBottom: 6 }}>
        <FiMessageSquare style={{ verticalAlign: -2 }} /> پیامک به خریداران دورهمی
      </h3>
      <p className="muted" style={{ fontSize: 13, marginBottom: 16, lineHeight: 1.9 }}>
        برای همه کسانی که پرداختشان کامل شده، از طریق ippanel ارسال می‌شود. ارسال به همه پس از پایان زمان ثبت‌نام فعال است.
        <br />
        جایگزین‌ها هنگام ارسال از اطلاعات فعلی دورهمی پر می‌شوند:{' '}
        {PLACEHOLDERS.map(([key, label], i) => (
          <span key={key}>
            {i > 0 && '، '}
            <code>{key}</code> {label}
          </span>
        ))}
      </p>

      {events.length > 1 && (
        <div className="field">
          <label>دورهمی</label>
          <Select value={eventId} onValueChange={setEventId}>
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {events.map((e) => (
                <SelectItem key={e.id} value={String(e.id)}>
                  {e.title}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {info && (
        <div className="card mb-2" style={{ background: 'var(--bg-2)', padding: 14, fontSize: 13.5, lineHeight: 2 }}>
          <div>
            خریداران با پرداخت کامل: <strong>{info.recipients.toLocaleString('fa-IR')} نفر</strong>
          </div>
          <div>
            پیامک قبلاً ارسال‌شده: <strong>{info.alreadySent.toLocaleString('fa-IR')} نفر</strong>
          </div>
          <div style={{ color: info.closed ? 'var(--green)' : 'var(--red)', fontWeight: 700 }}>
            {info.closed ? 'زمان ثبت‌نام تمام شده — ارسال به همه فعال است' : 'ثبت‌نام هنوز باز است — فعلاً فقط ارسال آزمایشی'}
          </div>
        </div>
      )}

      <div className="field">
        <label>متن پیامک</label>
        <Textarea value={message} onChange={(e) => setMessage(e.target.value)} style={{ minHeight: 190 }} />
        <span className="muted" style={{ fontSize: 12, marginTop: 6, display: 'block' }}>
          {[...sample].length.toLocaleString('fa-IR')} کاراکتر — {parts.toLocaleString('fa-IR')} پیامک برای هر نفر (با یک نام نمونه)
        </span>
        {info?.vars && (
          <div className="card" style={{ background: 'var(--bg-2)', padding: 12, marginTop: 10, fontSize: 13, lineHeight: 2 }}>
            <div className="muted" style={{ fontSize: 12, marginBottom: 4 }}>مقدار جایگزین‌ها برای این دورهمی:</div>
            {PLACEHOLDERS.map(([key, label]) => {
              const value = key === '{name}' ? 'نام هر خریدار (مثلاً علی محمدی)' : info.vars[key.slice(1, -1)]
              return (
                <div key={key} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <code dir="ltr">{key}</code>
                  <span className="muted">{label}:</span>
                  <strong>{value || '—'}</strong>
                </div>
              )
            })}
          </div>
        )}
        {info && sample !== message && (
          <div className="card" style={{ background: 'var(--bg-2)', padding: 12, marginTop: 10, fontSize: 13, lineHeight: 1.9, whiteSpace: 'pre-line' }}>
            <div className="muted" style={{ fontSize: 12, marginBottom: 4 }}>پیش‌نمایش:</div>
            {sample}
          </div>
        )}
      </div>

      {result && (
        <div className={`alert ${result.type === 'ok' ? 'alert-ok' : 'alert-error'}`} role="alert">
          {result.type === 'ok' ? <FiCheckCircle style={{ verticalAlign: -2, marginInlineEnd: 6 }} /> : <FiAlertTriangle style={{ verticalAlign: -2, marginInlineEnd: 6 }} />}
          {result.text}
        </div>
      )}

      <div className="field">
        <label>شماره برای ارسال آزمایشی</label>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <Input
            value={testPhone}
            onChange={(e) => setTestPhone(e.target.value)}
            placeholder="۰۹۱۲۳۴۵۶۷۸۹ — خالی = شماره خودم"
            dir="ltr"
            inputMode="tel"
            className="text-end"
            style={{ flex: '1 1 200px' }}
          />
          <button type="button" className="btn btn-outline" onClick={sendTest} disabled={!!busy || message.trim().length < 10}>
            <FiSmartphone /> {busy === 'test' ? 'در حال ارسال...' : testPhone.trim() ? 'ارسال آزمایشی به این شماره' : 'ارسال آزمایشی به شماره من'}
          </button>
        </div>
        <span className="muted" style={{ fontSize: 12, marginTop: 6, display: 'block' }}>
          فقط برای بررسی متن و لینک؛ حداکثر ۲۰ ارسال آزمایشی در ساعت.
        </span>
      </div>

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <button
          type="button"
          className="btn btn-gold"
          onClick={sendAll}
          disabled={!!busy || !info?.closed || pending <= 0 || message.trim().length < 10}
        >
          <FiSend />{' '}
          {busy === 'all'
            ? 'در حال ارسال...'
            : pending > 0
              ? `ارسال به ${pending.toLocaleString('fa-IR')} خریدار`
              : 'همه خریداران پیامک را گرفته‌اند'}
        </button>
      </div>
    </div>
  )
}
