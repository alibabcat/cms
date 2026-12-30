'use client'

import { useEffect, useMemo, useState } from 'react'
import { api } from '@/lib/api.js'
import { Pager, TableSearch, useTable } from './TableControls.jsx'
import { Input } from '@/components/ui/input'
import QuestionnaireCharts from './QuestionnaireCharts.jsx'
import {
  FiClipboard,
  FiCheckCircle,
  FiClock,
  FiTarget,
  FiAlertTriangle,
  FiSearch,
  FiInfo,
  FiX,
  FiRefreshCw,
  FiUser,
  FiCheck,
  FiDollarSign,
  FiSend,
  FiMessageSquare,
} from 'react-icons/fi'

const STATUS = {
  COMPLETED: { label: 'تکمیل‌شده', cls: 'badge' },
  IN_PROGRESS: { label: 'در حال پاسخ', cls: 'badge badge-gold' },
  ABANDONED: { label: 'رهاشده', cls: 'badge badge-fail' },
}

const CRM = {
  PENDING: { label: 'در انتظار ارسال', cls: 'badge badge-gold' },
  SYNCED: { label: 'ارسال شد', cls: 'badge' },
  SKIPPED: { label: 'CRM تنظیم نشده', cls: 'badge badge-gold' },
  FAILED: { label: 'ناموفق', cls: 'badge badge-fail' },
  INVALID: { label: 'رد شده توسط CRM', cls: 'badge badge-fail' },
}

const SECTION = {
  profile: 'پروفایل',
  education: 'آزمون',
  sales: 'آمادگی خرید',
}

const STATUS_FILTERS = [
  { key: 'all', label: 'همه' },
  { key: 'COMPLETED', label: 'تکمیل‌شده' },
  { key: 'IN_PROGRESS', label: 'در حال پاسخ' },
  { key: 'ABANDONED', label: 'رهاشده' },
]

const ACCOUNT_FILTERS = [
  { key: 'all', label: 'همه افراد' },
  { key: 'user', label: 'کاربران واردشده' },
  { key: 'guest', label: 'مهمان' },
]

// Who finished the questionnaire with a name and phone, and of those, who paid a بیعانه
// (the server's `deposit`: a paid course deposit found by account or phone).
const LEAD_FILTERS = [
  { key: 'all', label: 'همه' },
  { key: 'complete', label: 'تکمیل ۱۰۰٪ با نام و موبایل' },
  { key: 'deposit', label: 'تکمیل ۱۰۰٪ + بیعانه' },
]

// The completion SMS per row: sent (the gateway took it), failed, not sent yet (the server
// retries it), a repeat by a phone that already had it, or not due: the questionnaire is not
// completed. Delivery to the phone is not known here. The repeat rule is the server's
// (lib/questionnaire-sms.js): the phone had the SMS after this row or in the 30 days before it.
const SMS_PHONE_DAYS_MS = 30 * 86400000
const phoneTail = (phone) => String(phone || '').replace(/\D/g, '').slice(-10)
function lastSmsByPhone(rows) {
  const last = new Map()
  for (const r of rows) {
    if (r.smsSentAt) last.set(phoneTail(r.phone), Math.max(last.get(phoneTail(r.phone)) || 0, Date.parse(r.smsSentAt)))
  }
  return last
}
function smsState(r, lastSms) {
  if (r.smsSentAt) return 'sent'
  if (r.status !== 'COMPLETED' || !r.phone) return 'notDue'
  if ((lastSms.get(phoneTail(r.phone)) || 0) >= Date.parse(r.completedAt) - SMS_PHONE_DAYS_MS) return 'repeat'
  return r.smsError ? 'failed' : 'none'
}
const SMS = {
  sent: { label: 'ارسال شد', cls: 'badge' },
  failed: { label: 'ناموفق', cls: 'badge badge-fail' },
  none: { label: 'در صف ارسال', cls: 'badge badge-gold' },
  repeat: { label: 'تکراری (قبلاً ارسال شده)', cls: 'badge' },
  notDue: { label: 'تکمیل نشده', cls: 'muted' },
}

const isFullyComplete = (r) => r.status === 'COMPLETED' && r.progress === 100 && Boolean(r.name?.trim()) && Boolean(r.phone)

function faDateTime(value) {
  if (!value) return '—'
  return new Date(value).toLocaleString('fa-IR', { dateStyle: 'short', timeStyle: 'short' })
}

function fa(n) {
  return n === null || n === undefined ? '—' : Number(n).toLocaleString('fa-IR')
}


function Row({ label, value, ltr = false }) {
  if (value === null || value === undefined || value === '') return null
  return (
    <div className="row-between" style={{ gap: 12 }}>
      <span className="muted">{label}:</span>
      <strong dir={ltr ? 'ltr' : undefined} style={{ wordBreak: 'break-all', textAlign: 'end' }}>{value}</strong>
    </div>
  )
}

/** The campaign a row's visitor arrived with: `{ utm, landingPage, referrer }`, or {}. */
function attributionOf(row) {
  const a = row?.attribution
  return a && typeof a === 'object' && !Array.isArray(a) ? a : {}
}

/** utm_source / utm_medium for the table, or a dash when the visitor had no UTM. */
function SourceCell({ row }) {
  const utm = attributionOf(row).utm
  if (!utm?.utm_source && !utm?.utm_campaign) return <span className="muted">—</span>
  return (
    <span dir="ltr" style={{ fontSize: 12, whiteSpace: 'nowrap' }} title={[utm.utm_campaign && `campaign: ${utm.utm_campaign}`, utm.utm_date && `date: ${utm.utm_date}`].filter(Boolean).join(' · ') || undefined}>
      {utm.utm_source || '?'}{utm.utm_medium ? ` / ${utm.utm_medium}` : ''}
      {utm.utm_date ? <div className="muted" style={{ fontSize: 11 }}>{utm.utm_date}</div> : null}
    </span>
  )
}

const JOURNEY_DAY = (iso) => new Date(iso).toLocaleDateString('fa-IR', { year: 'numeric', month: 'long', day: 'numeric' })
const utmLine = (u) => [u.source, u.medium, u.campaign, u.utmDate].filter(Boolean).join(' / ')

// The visitor's path through the site before this questionnaire (lib/journey.js on the
// server): first visit and campaign, every campaign since, pages read and actions.
function JourneyBox({ journey: j }) {
  if (j === undefined) return null
  if (!j) return <Row label="مسیر بازدید" value="بازدیدی از این مرورگر ثبت نشده است" />
  return (
    <div className="card" style={{ padding: 12, background: 'var(--bg-2)', fontSize: 12.5, lineHeight: 1.9, textAlign: 'start' }}>
      <strong>مسیر بازدید در سایت</strong>
      <div>اولین بازدید: {JOURNEY_DAY(j.firstSeen)}{j.firstTouch && utmLine(j.firstTouch) ? <> از <span dir="ltr">{utmLine(j.firstTouch)}</span></> : ' (ورود مستقیم)'}{j.firstTouch?.landingPage ? <> — <span dir="ltr">{j.firstTouch.landingPage}</span></> : null}</div>
      <div>آخرین بازدید: {JOURNEY_DAY(j.lastSeen)} · {fa(j.days)} روز · {fa(j.pageViews)} بازدید صفحه{j.readingMinutes ? ` · ${fa(j.readingMinutes)} دقیقه مطالعه` : ''}</div>
      {j.campaigns?.length ? (
        <div>کمپین‌ها: {j.campaigns.map((c) => <span key={`${utmLine(c)}|${c.content}`} className="badge" dir="ltr" style={{ marginInlineEnd: 4 }}>{utmLine(c)}</span>)}</div>
      ) : null}
      {j.pages?.length ? (
        <div>صفحات: {j.pages.slice(0, 10).map((p) => <span key={p.path} className="badge" dir="ltr" style={{ marginInlineEnd: 4 }}>{p.path} ×{p.views}</span>)}</div>
      ) : null}
      {j.videoPlays || j.contactClicks || j.formsSubmitted ? (
        <div className="muted">{[j.videoPlays && `${fa(j.videoPlays)} پخش ویدئو`, j.contactClicks && `${fa(j.contactClicks)} کلیک تماس/پیام‌رسان`, j.formsSubmitted && `${fa(j.formsSubmitted)} فرم ارسال‌شده`].filter(Boolean).join(' · ')}</div>
      ) : null}
    </div>
  )
}

/** The mean combined score of the completed questionnaires, or null when there are none. */
function averageScore(rows) {
  const scores = rows.filter((r) => r.status === 'COMPLETED' && Number.isFinite(r.combinedScore)).map((r) => r.combinedScore)
  return scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null
}

export default function AdminQuestionnaires() {
  const [rows, setRows] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [status, setStatus] = useState('all')
  const [account, setAccount] = useState('all')
  const [lead, setLead] = useState('all')
  const [smsFilter, setSmsFilter] = useState('all')
  const [smsCfg, setSmsCfg] = useState(null) // { enabled, hasText }
  const [smsBusy, setSmsBusy] = useState(null) // 'toggle', or a row id being sent
  const [q, setQ] = useState('')
  const [detail, setDetail] = useState(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [resending, setResending] = useState(null) // a row id, or 'all'
  const [chartsKey, setChartsKey] = useState(0)

  function load() {
    return api.get('/questionnaire/admin/all').then(setRows).catch((e) => setError(e.message))
  }

  useEffect(() => {
    load()
    api.get('/questionnaire/admin/sms-settings').then(setSmsCfg).catch(() => {})
    // /admin/questionnaires?open=12 — the users page links straight to a submission.
    const open = Number(new URLSearchParams(window.location.search).get('open'))
    if (Number.isInteger(open) && open > 0) openDetail(open)
  }, [])

  async function openDetail(id) {
    setDetail({ id })
    setDetailLoading(true)
    try {
      setDetail(await api.get(`/questionnaire/admin/${id}`))
    } catch (e) {
      setError(e.message)
      setDetail(null)
    }
    setDetailLoading(false)
  }

  function replaceRow(updated) {
    // A resend answers without `deposit`; the row keeps the one it was loaded with.
    setRows((prev) => prev && prev.map((r) => (r.id === updated.id ? { ...r, ...updated } : r)))
    setDetail((prev) => (prev && prev.id === updated.id ? { ...prev, ...updated } : prev))
  }

  async function resend(id) {
    setResending(id)
    setNotice('')
    setError('')
    try {
      const res = await api.post(`/questionnaire/admin/${id}/resend`, {})
      if (res.submission) replaceRow(res.submission)
      setChartsKey((k) => k + 1)
      setNotice(res.ok ? `پرسشنامه #${fa(id)} به CRM ارسال شد.` : `ارسال پرسشنامه #${fa(id)} ناموفق بود.`)
    } catch (e) {
      setError(e.message)
    }
    setResending(null)
  }

  async function toggleSms() {
    const enabled = !smsCfg?.enabled
    // Switching on also sends to everyone who completed it while it was off (the server's retry).
    const waiting = all.filter((r) => ['none', 'failed'].includes(smsState(r, lastSms))).length
    const backlog = waiting
      ? `\n\n${fa(waiting)} نفر که پرسشنامه را کامل کرده‌اند و هنوز پیامک نگرفته‌اند هم پیامک می‌گیرند (قدیمی‌ترها روزانه حداکثر ${fa(200)} پیامک، ساعت ۹ تا ۲۱).`
      : ''
    if (!window.confirm(enabled ? `ارسال خودکار پیامک به هر کسی که پرسشنامه را کامل کند روشن شود؟${backlog}` : 'ارسال خودکار پیامک پرسشنامه خاموش شود؟')) return
    setSmsBusy('toggle')
    setNotice('')
    setError('')
    try {
      setSmsCfg(await api.put('/questionnaire/admin/sms-settings', { enabled }))
      setNotice(enabled ? 'ارسال خودکار پیامک روشن شد.' : 'ارسال خودکار پیامک خاموش شد.')
    } catch (e) {
      setError(e.message)
    }
    setSmsBusy(null)
  }

  // A first send, or (`again`) a resend to someone who already has it.
  async function sendSms(r, again = false) {
    const who = `${r.name || 'این شخص'} (${r.phone})`
    const question = again
      ? `پیامک قبلاً ${fa(r.smsCount || 1)} بار برای ${who} ارسال شده است (آخرین بار ${faDateTime(r.smsSentAt)}). دوباره ارسال شود؟`
      : `پیامک پرسشنامه به ${who} ارسال شود؟`
    if (!window.confirm(question)) return
    setSmsBusy(r.id)
    setNotice('')
    setError('')
    try {
      const res = await api.post(`/questionnaire/admin/${r.id}/sms`, again ? { again: true } : {})
      if (res.submission) replaceRow(res.submission)
      setNotice(again ? `پیامک برای پرسشنامه #${fa(r.id)} دوباره ارسال شد.` : `پیامک برای پرسشنامه #${fa(r.id)} ارسال شد.`)
    } catch (e) {
      setError(e.message)
      // A failed send is recorded on the row; show it.
      load()
    }
    setSmsBusy(null)
  }

  async function resendFailed() {
    if (!window.confirm(`${fa(failedCount)} پرسشنامه ناموفق دوباره به CRM ارسال شوند؟`)) return
    setResending('all')
    setNotice('')
    setError('')
    try {
      const res = await api.post('/questionnaire/admin/resend-failed', {})
      setNotice(`ارسال مجدد: ${fa(res.sent)} موفق، ${fa(res.failed)} ناموفق.`)
      await load()
      setChartsKey((k) => k + 1)
    } catch (e) {
      setError(e.message)
    }
    setResending(null)
  }

  const all = rows || []
  const lastSms = useMemo(() => lastSmsByPhone(rows || []), [rows])
  const failedCount = all.filter((r) => r.crmStatus === 'FAILED' || r.crmStatus === 'INVALID').length
  const cards = [
    { label: 'کل پرسشنامه‌ها', value: rows ? fa(all.length) : '—', Icon: FiClipboard },
    { label: 'تکمیل‌شده', value: rows ? fa(all.filter((r) => r.status === 'COMPLETED').length) : '—', Icon: FiCheckCircle },
    { label: 'ناتمام یا رهاشده', value: rows ? fa(all.filter((r) => r.status !== 'COMPLETED').length) : '—', Icon: FiClock },
    // The questionnaire has a score, no temperature: a lead's temperature is the site's (/admin/leads).
    { label: 'میانگین امتیاز کل تکمیل‌شده‌ها', value: rows ? fa(averageScore(all)) : '—', Icon: FiTarget },
    { label: 'تکمیل‌شده و بیعانه پرداخت‌کرده', value: rows ? fa(all.filter((r) => isFullyComplete(r) && r.deposit).length) : '—', Icon: FiDollarSign },
    { label: 'ارسال ناموفق به CRM', value: rows ? fa(failedCount) : '—', Icon: FiAlertTriangle },
  ]

  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return all.filter((r) => {
      if (status !== 'all' && r.status !== status) return false
      if (account === 'user' && !r.userId) return false
      if (account === 'guest' && r.userId) return false
      if (lead !== 'all' && !isFullyComplete(r)) return false
      if (lead === 'deposit' && !r.deposit) return false
      if (smsFilter !== 'all' && smsState(r, lastSms) !== smsFilter) return false
      if (!needle) return true
      return [r.name, r.phone, r.email, String(r.id), ...Object.values(attributionOf(r).utm || {})].some((v) => (v || '').toLowerCase().includes(needle))
    })
  }, [all, lastSms, status, account, lead, smsFilter, q])
  // The screen searches and filters on its own; this only pages what it kept.
  const table = useTable(visible, { resetKey: [status, account, lead, smsFilter, q].join('|') })

  return (
    <>
      <h2 style={{ fontSize: 24, fontWeight: 900, marginBottom: 20 }}>پرسشنامه‌ها و آزمون</h2>
      {error && <div className="alert alert-error">{error}</div>}
      {notice && <div className="alert alert-ok">{notice}</div>}

      <div className="grid mb-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }}>
        {cards.map(({ label, value, Icon }) => (
          <div className="card" key={label} style={{ textAlign: 'start' }}>
            <div className="icon" style={{ marginBlock: '0 14px', marginInline: 0 }}>
              <Icon size={22} />
            </div>
            <div style={{ fontSize: 24, fontWeight: 900, color: 'var(--gold)' }}>{value}</div>
            <div className="muted" style={{ fontSize: 13.5, marginTop: 4 }}>{label}</div>
          </div>
        ))}
      </div>

      <QuestionnaireCharts refreshKey={chartsKey} />

      {smsCfg && (
        <div className="card mb-2 row-between" style={{ flexWrap: 'wrap', gap: 12, textAlign: 'start' }}>
          <div className="row" style={{ gap: 10, alignItems: 'center' }}>
            <FiMessageSquare className="muted" />
            <span>پیامک خودکار پس از تکمیل پرسشنامه:</span>
            <span className={smsCfg.enabled ? 'badge' : 'badge badge-fail'}>{smsCfg.enabled ? 'روشن' : 'خاموش'}</span>
            {!smsCfg.hasText && <span className="muted" style={{ fontSize: 12.5 }}>متن پیامک در تنظیمات ← پیامک پرسشنامه وارد نشده است</span>}
          </div>
          <div className="row" style={{ gap: 12, alignItems: 'center', fontSize: 13 }}>
            <span className="muted">
              ارسال شد {fa(all.filter((r) => smsState(r, lastSms) === 'sent').length)} · ناموفق {fa(all.filter((r) => smsState(r, lastSms) === 'failed').length)} · {smsCfg.enabled ? 'در صف ارسال' : 'ارسال نشده'} {fa(all.filter((r) => smsState(r, lastSms) === 'none').length)}
            </span>
            <button
              type="button"
              className={`btn btn-sm ${smsCfg.enabled ? 'btn-outline' : 'btn-gold'}`}
              disabled={smsBusy !== null || (!smsCfg.enabled && !smsCfg.hasText)}
              onClick={toggleSms}
            >
              {smsBusy === 'toggle' ? 'در حال ذخیره...' : smsCfg.enabled ? 'خاموش کردن' : 'روشن کردن'}
            </button>
          </div>
        </div>
      )}

      <div className="row-between mb-2" style={{ flexWrap: 'wrap', gap: 12 }}>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          {STATUS_FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setStatus(f.key)}
              className={`btn btn-sm ${status === f.key ? 'btn-gold' : 'btn-outline'}`}
            >
              {f.label}
            </button>
          ))}
          <span style={{ width: 1, alignSelf: 'stretch', background: 'var(--border)' }} />
          {ACCOUNT_FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setAccount(f.key)}
              className={`btn btn-sm ${account === f.key ? 'btn-gold' : 'btn-outline'}`}
            >
              {f.label}
            </button>
          ))}
          <span style={{ width: 1, alignSelf: 'stretch', background: 'var(--border)' }} />
          {LEAD_FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setLead(f.key)}
              className={`btn btn-sm ${lead === f.key ? 'btn-gold' : 'btn-outline'}`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div className="row" style={{ gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <select
            value={smsFilter}
            onChange={(e) => setSmsFilter(e.target.value)}
            className="btn btn-outline btn-sm"
            aria-label="فیلتر پیامک"
          >
            <option value="all">پیامک: همه</option>
            {Object.entries(SMS).map(([key, v]) => (
              <option key={key} value={key}>پیامک: {v.label}</option>
            ))}
          </select>
          <div className="row" style={{ gap: 6, alignItems: 'center' }}>
            <FiSearch className="muted" />
            <Input
              placeholder="جستجوی نام، موبایل، ایمیل، شماره یا UTM"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              className="min-w-[240px]"
            />
          </div>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            disabled={!failedCount || resending !== null}
            onClick={resendFailed}
          >
            <FiRefreshCw /> {resending === 'all' ? 'در حال ارسال...' : `ارسال مجدد ناموفق‌ها (${fa(failedCount)})`}
          </button>
        </div>
      </div>

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>شخص</th>
              <th>موبایل</th>
              <th>وضعیت</th>
              <th>پاسخ آزمون</th>
              <th>امتیاز آموزشی</th>
              <th>امتیاز فروش</th>
              <th>امتیاز کل</th>
              <th>بیعانه</th>
              <th>پیامک</th>
              <th>CRM</th>
              <th>منبع (UTM)</th>
              <th>تاریخ</th>
              <th>جزئیات</th>
            </tr>
          </thead>
          <tbody>
            {table.rows.map((r) => {
              const st = STATUS[r.status] || { label: r.status, cls: 'badge' }
              const crm = CRM[r.crmStatus] || { label: r.crmStatus, cls: 'badge' }
              return (
                <tr key={r.id}>
                  <td>{fa(r.id)}</td>
                  <td>
                    {r.name ? <strong>{r.name}</strong> : <span className="muted">بدون نام</span>}
                    {r.userId ? (
                      <span className="badge" style={{ marginInlineStart: 6, fontSize: 11, whiteSpace: 'nowrap' }} title="هنگام پرکردن وارد حساب کاربری بوده است">
                        <FiUser style={{ verticalAlign: -2 }} /> کاربر #{fa(r.userId)}
                      </span>
                    ) : (
                      <span className="badge badge-gold" style={{ marginInlineStart: 6, fontSize: 11 }}>مهمان</span>
                    )}
                    {r.email && <div className="muted" dir="ltr" style={{ fontSize: 12, textAlign: 'start' }}>{r.email}</div>}
                  </td>
                  <td dir="ltr" style={{ textAlign: 'start' }}>{r.phone || '—'}</td>
                  <td>
                    <span className={st.cls} style={{ whiteSpace: 'nowrap' }}>{st.label}</span>
                    {r.status !== 'COMPLETED' && <div className="muted" style={{ fontSize: 12 }}>{fa(r.progress)}٪</div>}
                  </td>
                  <td>{r.correctCount === null ? '—' : `${fa(r.correctCount)} از ۶`}</td>
                  <td>{fa(r.educationScore)}</td>
                  <td>{fa(r.salesScore)}</td>
                  <td><strong>{fa(r.combinedScore)}</strong></td>
                  <td>
                    {r.deposit ? (
                      <span className="badge" style={{ whiteSpace: 'nowrap' }} title={`${r.deposit.title} — سفارش #${fa(r.deposit.orderId)} — ${faDateTime(r.deposit.paidAt)}`}>
                        <FiCheck style={{ verticalAlign: -2 }} /> پرداخت شد
                      </span>
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                  <td>
                    <span
                      className={SMS[smsState(r, lastSms)].cls}
                      style={{ whiteSpace: 'nowrap' }}
                      title={r.smsSentAt ? faDateTime(r.smsSentAt) : r.smsError || ''}
                    >
                      {smsState(r, lastSms) === 'none' && !smsCfg?.enabled ? 'ارسال نشده' : SMS[smsState(r, lastSms)].label}
                      {r.smsCount > 1 ? ` (${fa(r.smsCount)} بار)` : ''}
                    </span>
                    {r.status === 'COMPLETED' && r.phone && (
                      <button
                        type="button"
                        className="btn-icon"
                        style={{ width: 28, height: 28, fontSize: 13, borderRadius: 8, marginInlineStart: 6 }}
                        title={r.smsSentAt ? 'ارسال دوباره پیامک' : 'ارسال پیامک'}
                        aria-label={r.smsSentAt ? 'ارسال دوباره پیامک' : 'ارسال پیامک'}
                        disabled={smsBusy !== null || smsCfg?.hasText === false}
                        onClick={() => sendSms(r, Boolean(r.smsSentAt))}
                      >
                        {r.smsSentAt
                          ? <FiRefreshCw className={smsBusy === r.id ? 'spin' : undefined} />
                          : <FiSend className={smsBusy === r.id ? 'spin' : undefined} />}
                      </button>
                    )}
                  </td>
                  <td>
                    <span className={crm.cls} style={{ whiteSpace: 'nowrap' }} title={r.crmError || ''}>{crm.label}</span>
                    {r.crmStatus !== 'SYNCED' && r.phone && (
                      <button
                        type="button"
                        className="btn-icon"
                        style={{ width: 28, height: 28, fontSize: 13, borderRadius: 8, marginInlineStart: 6 }}
                        title="ارسال مجدد به CRM"
                        aria-label="ارسال مجدد به CRM"
                        disabled={resending !== null}
                        onClick={() => resend(r.id)}
                      >
                        <FiRefreshCw className={resending === r.id ? 'spin' : undefined} />
                      </button>
                    )}
                  </td>
                  <td><SourceCell row={r} /></td>
                  <td style={{ whiteSpace: 'nowrap' }}>{faDateTime(r.completedAt || r.updatedAt)}</td>
                  <td>
                    <button
                      type="button"
                      className="btn-icon"
                      style={{ width: 30, height: 30, fontSize: 14, borderRadius: 8 }}
                      title="پاسخ‌ها و جزئیات"
                      aria-label="پاسخ‌ها و جزئیات"
                      onClick={() => openDetail(r.id)}
                    >
                      <FiInfo />
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        <Pager table={table} />
      </div>
      {rows && visible.length === 0 && <div className="empty">پرسشنامه‌ای با این مشخصات یافت نشد</div>}

      {detail && (
        <div className="liquid-modal-overlay">
          <div onClick={() => setDetail(null)} className="liquid-modal-backdrop" />
          <div
            className="liquid-glass-card"
            style={{ direction: 'rtl', textAlign: 'start', maxWidth: 760, maxHeight: '88vh', overflowY: 'auto' }}
          >
            <div className="row-between mb-2" style={{ position: 'relative', zIndex: 3 }}>
              <strong style={{ fontSize: 16 }}>
                پرسشنامه #{fa(detail.id)}{detail.name ? ` — ${detail.name}` : ''}
              </strong>
              <button
                type="button"
                onClick={() => setDetail(null)}
                className="btn-icon"
                style={{ width: 34, height: 34, fontSize: 16, borderRadius: 10 }}
                aria-label="بستن"
              >
                <FiX />
              </button>
            </div>

            {detailLoading ? (
              <p className="muted" style={{ position: 'relative', zIndex: 3 }}>در حال بارگذاری...</p>
            ) : (
              <div style={{ position: 'relative', zIndex: 3, fontSize: 13.5, display: 'grid', gap: 10 }}>
                {/* A signed-in submitter is shown as their account; a guest only
                    by what they typed into the form. */}
                {detail.account ? (
                  <>
                    <strong style={{ color: 'var(--gold)' }}>
                      <FiUser style={{ verticalAlign: -2 }} /> حساب کاربری #{fa(detail.account.id)}
                    </strong>
                    <Row label="نام در حساب" value={detail.account.name} />
                    <Row label="موبایل حساب" value={detail.account.phone} ltr />
                    <Row label="ایمیل حساب" value={detail.account.email} ltr />
                    <Row label="عضویت از" value={faDateTime(detail.account.createdAt)} />
                    {!detail.account.name && !detail.account.phone && (
                      <p className="muted" style={{ fontSize: 12 }}>مشخصات حساب از سامانه هویت در دسترس نبود.</p>
                    )}
                    <div className="muted" style={{ fontSize: 12 }}>
                      اطلاعات واردشده در فرم: {detail.name} · <span dir="ltr">{detail.phone}</span>
                      {detail.email ? <> · <span dir="ltr">{detail.email}</span></> : null}
                    </div>
                  </>
                ) : (
                  <>
                    <strong style={{ color: 'var(--gold)' }}>اطلاعات واردشده (مهمان)</strong>
                    <Row label="نام" value={detail.name} />
                    <Row label="موبایل" value={detail.phone} ltr />
                    <Row label="ایمیل" value={detail.email} ltr />
                  </>
                )}

                <div style={{ borderTop: '1px dashed var(--border)', paddingTop: 10, marginTop: 2 }} />

                <Row label="وضعیت" value={STATUS[detail.status]?.label} />
                <Row label="پیشرفت" value={detail.progress !== undefined ? `${fa(detail.progress)}٪ (${fa(detail.answeredCount)} پاسخ)` : ''} />
                <Row label="پاسخ صحیح آزمون" value={detail.correctCount === null || detail.correctCount === undefined ? '' : `${fa(detail.correctCount)} از ۶`} />
                <Row label="امتیاز آموزشی / فروش / کل" value={detail.combinedScore === null || detail.combinedScore === undefined ? '' : `${fa(detail.educationScore)} / ${fa(detail.salesScore)} / ${fa(detail.combinedScore)}`} />
                <Row label="شروع" value={faDateTime(detail.createdAt)} />
                <Row label="تکمیل" value={detail.completedAt ? faDateTime(detail.completedAt) : ''} />
                <Row label="رهاشده" value={detail.abandonedAt ? faDateTime(detail.abandonedAt) : ''} />
                {(() => {
                  const deposit = all.find((r) => r.id === detail.id)?.deposit
                  return <Row label="بیعانه" value={deposit ? `${deposit.title} — ${fa(deposit.total)} تومان — ${faDateTime(deposit.paidAt)} (سفارش #${fa(deposit.orderId)})` : 'پرداخت نشده'} />
                })()}
                <Row label="پیامک تکمیل" value={detail.smsSentAt ? `ارسال شد${detail.smsCount > 1 ? ` (${fa(detail.smsCount)} بار)` : ''} — آخرین بار ${faDateTime(detail.smsSentAt)}` : detail.smsError ? `ارسال نشد: ${detail.smsError}` : ''} />
                {attributionOf(detail).utm ? (
                  <div className="row-between" style={{ gap: 12, alignItems: 'flex-start' }}>
                    <span className="muted">UTM:</span>
                    <span className="row" style={{ gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                      {Object.entries(attributionOf(detail).utm).map(([key, value]) => (
                        <span key={key} className="badge" dir="ltr">{key}: {value}</span>
                      ))}
                    </span>
                  </div>
                ) : (
                  <Row label="UTM" value="بدون UTM" />
                )}
                <Row label="صفحه ورود" value={attributionOf(detail).landingPage} ltr />
                <Row label="ارجاع‌دهنده" value={attributionOf(detail).referrer} ltr />
                <JourneyBox journey={detail.journey} />
                <div className="row-between" style={{ gap: 12 }}>
                  <span className="muted">CRM:</span>
                  <span className="row" style={{ gap: 8, alignItems: 'center' }}>
                    <span className={CRM[detail.crmStatus]?.cls || 'badge'}>{CRM[detail.crmStatus]?.label || detail.crmStatus}</span>
                    <span className="muted" style={{ fontSize: 12 }}>{fa(detail.crmAttempts)} تلاش</span>
                    {detail.crmStatus && detail.phone && (
                      <button type="button" className="btn btn-outline btn-sm" disabled={resending !== null} onClick={() => resend(detail.id)}>
                        <FiRefreshCw /> {resending === detail.id ? 'در حال ارسال...' : 'ارسال مجدد'}
                      </button>
                    )}
                  </span>
                </div>
                {detail.crmError && <div className="alert alert-error" style={{ fontSize: 12, margin: 0 }}>{detail.crmError}</div>}

                {detail.report?.insights?.length > 0 && (
                  <>
                    <div style={{ borderTop: '1px dashed var(--border)', paddingTop: 10, marginTop: 2 }} />
                    <strong>نتیجه‌ای که به کاربر نمایش داده شد</strong>
                    <div className="muted" style={{ fontSize: 12.5 }}>
                      {detail.report.knowledge.headline} · سطح تجربه: {detail.report.stage}
                    </div>
                    <div style={{ display: 'grid', gap: 6 }}>
                      {detail.report.dimensions.map((d) => (
                        <div key={d.key} className="row-between" style={{ gap: 10 }}>
                          <span className="muted">{d.label}</span>
                          <strong>{fa(d.score)}٪</strong>
                        </div>
                      ))}
                    </div>
                    <ul style={{ margin: 0, paddingInlineStart: 18, display: 'grid', gap: 4 }}>
                      {detail.report.insights.map((i) => (
                        <li key={i.title} style={{ color: i.tone === 'good' ? 'var(--green)' : i.tone === 'warn' ? '#f59e0b' : undefined }}>
                          {i.title}
                        </li>
                      ))}
                    </ul>
                  </>
                )}

                {detail.questions && (
                  <>
                    <div style={{ borderTop: '1px dashed var(--border)', paddingTop: 10, marginTop: 2 }} />
                    <strong>پاسخ‌ها</strong>
                    <ol style={{ display: 'grid', gap: 10, paddingInlineStart: 0, listStyle: 'none', margin: 0 }}>
                      {detail.questions.map((question) => (
                        <li key={question.id} className="card" style={{ padding: 12, textAlign: 'start' }}>
                          <div className="row-between" style={{ gap: 8, alignItems: 'flex-start' }}>
                            <span>
                              <span className="muted">{fa(question.id)}. </span>
                              {question.question}
                            </span>
                            <span className="badge badge-gold" style={{ fontSize: 11, whiteSpace: 'nowrap' }}>
                              {SECTION[question.section] || question.section}
                            </span>
                          </div>
                          <div style={{ marginTop: 8 }}>
                            {question.answer ? (
                              <strong
                                style={{
                                  color: question.is_correct === true ? 'var(--green)' : question.is_correct === false ? '#ef4444' : undefined,
                                }}
                              >
                                {question.is_correct === true && <FiCheck style={{ verticalAlign: -2 }} />}
                                {question.is_correct === false && <FiX style={{ verticalAlign: -2 }} />} {question.answer}
                              </strong>
                            ) : (
                              <span className="muted">بدون پاسخ</span>
                            )}
                          </div>
                          {question.is_correct === false && question.correct_answer && (
                            <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>پاسخ صحیح: {question.correct_answer}</div>
                          )}
                          {question.section === 'sales' && question.earned_score !== null && (
                            <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
                              امتیاز فروش: {fa(question.earned_score)} از {fa(question.max_score)}
                            </div>
                          )}
                        </li>
                      ))}
                    </ol>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  )
}
