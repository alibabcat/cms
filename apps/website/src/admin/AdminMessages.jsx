'use client'

import { useEffect, useState } from 'react'
import { api } from '@/lib/api.js'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  FiMessageSquare,
  FiUser,
  FiPhone,
  FiClock,
  FiCheck,
  FiTrash2,
  FiRefreshCw,
} from 'react-icons/fi'

// Whether the message reached the CRM as a lead. UNKNOWN rows are from before this was tracked.
const CRM_STATUS = {
  PENDING: { label: 'در انتظار ارسال به CRM', className: 'badge-gold' },
  SYNCED: { label: 'ارسال‌شده به CRM', className: '' },
  FAILED: { label: 'ارسال به CRM ناموفق', className: 'badge-fail' },
  INVALID: { label: 'رد شده توسط CRM', className: 'badge-fail' },
  SKIPPED: { label: 'CRM تنظیم نشده', className: 'badge-fail' },
}
const MAX_CRM_ATTEMPTS = 5

export default function AdminMessages() {
  const [messages, setMessages] = useState(null)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState('ALL')
  const [resending, setResending] = useState(null)

  async function load() {
    setError('')
    setMessages(await api.get('/messages/admin/all'))
  }

  useEffect(() => {
    load().catch((e) => setError(e.message))
  }, [])

  async function markRead(id) {
    try {
      const updated = await api.put(`/messages/${id}/read`, {})
      setMessages((prev) => (prev || []).map((m) => (m.id === id ? updated : m)))
    } catch (e) {
      setError(e.message)
    }
  }

  async function resendToCrm(id) {
    setResending(id)
    try {
      const updated = await api.post(`/messages/${id}/crm-sync`, {})
      setMessages((prev) => (prev || []).map((m) => (m.id === id ? updated : m)))
    } catch (e) {
      setError(e.message)
    } finally {
      setResending(null)
    }
  }

  async function removeMessage(id) {
    try {
      await api.del(`/messages/${id}`)
      setMessages((prev) => (prev || []).filter((m) => m.id !== id))
    } catch (e) {
      setError(e.message)
    }
  }

  const list = (messages || []).filter((m) => {
    if (filter === 'UNREAD') return !m.read
    if (filter === 'READ') return m.read
    if (filter === 'CRM_FAILED') return ['FAILED', 'INVALID', 'SKIPPED'].includes(m.crmStatus)
    return true
  })

  const unreadCount = (messages || []).filter((m) => !m.read).length

  return (
    <>
      <div className="row-between mb-4" style={{ flexWrap: 'wrap', gap: 12 }}>
        <div className="row" style={{ gap: 10, alignItems: 'center' }}>
          <h2 style={{ fontSize: 24, fontWeight: 900 }}>
            <FiMessageSquare style={{ verticalAlign: -2 }} /> پیام‌ها و درخواست‌های مشاوره
          </h2>
          {unreadCount > 0 && (
            <span className="badge badge-gold">{unreadCount} خوانده‌نشده</span>
          )}
        </div>
        <Select value={filter} onValueChange={setFilter}>
          <SelectTrigger className="w-[180px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">همه پیام‌ها</SelectItem>
            <SelectItem value="UNREAD">خوانده‌نشده</SelectItem>
            <SelectItem value="READ">خوانده‌شده</SelectItem>
            <SelectItem value="CRM_FAILED">ارسال‌نشده به CRM</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {messages && list.length === 0 && (
        <div className="empty">هیچ پیامی یافت نشد.</div>
      )}

      <div className="grid" style={{ gap: 14 }}>
        {list.map((m) => (
          <div
            key={m.id}
            className="card"
            style={{
              padding: 18,
              textAlign: 'right',
              borderColor: m.read ? undefined : 'rgba(230, 184, 64, 0.4)',
            }}
          >
            <div className="row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
              <div className="row" style={{ gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                <strong style={{ fontSize: 15 }}>
                  <FiUser style={{ verticalAlign: -2, marginInlineEnd: 4 }} /> {m.name}
                </strong>
                <span className={`badge ${m.read ? '' : 'badge-gold'}`}>
                  {m.read ? 'خوانده‌شده' : 'جدید'}
                </span>
                {CRM_STATUS[m.crmStatus] && (
                  <span className={`badge ${CRM_STATUS[m.crmStatus].className}`} title={m.crmError || undefined}>
                    {CRM_STATUS[m.crmStatus].label}
                    {m.crmStatus === 'FAILED' && ` (${m.crmAttempts.toLocaleString('fa-IR')} از ${MAX_CRM_ATTEMPTS.toLocaleString('fa-IR')} تلاش)`}
                  </span>
                )}
              </div>

              <div className="row" style={{ gap: 8 }}>
                {['FAILED', 'INVALID', 'SKIPPED'].includes(m.crmStatus) && (
                  <button
                    type="button"
                    onClick={() => resendToCrm(m.id)}
                    disabled={resending === m.id}
                    className="btn btn-outline btn-sm"
                    style={{ padding: '6px 12px', fontSize: 12.5 }}
                  >
                    <FiRefreshCw /> {resending === m.id ? 'در حال ارسال…' : 'ارسال مجدد به CRM'}
                  </button>
                )}
                {!m.read && (
                  <button
                    type="button"
                    onClick={() => markRead(m.id)}
                    className="btn btn-outline btn-sm"
                    style={{ padding: '6px 12px', fontSize: 12.5 }}
                  >
                    <FiCheck /> علامت خوانده‌شده
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => removeMessage(m.id)}
                  className="btn btn-danger btn-sm"
                  style={{ padding: '6px 12px', fontSize: 12.5 }}
                >
                  <FiTrash2 /> حذف
                </button>
              </div>
            </div>

            <div className="muted" style={{ fontSize: 12.5, marginTop: 8, display: 'flex', gap: 16, flexWrap: 'wrap' }}>
              <a href={`tel:${m.phone}`} dir="ltr" style={{ color: 'var(--gold)', fontWeight: 700 }}>
                <FiPhone style={{ verticalAlign: -2, marginInlineEnd: 4 }} />
                {m.phone}
              </a>
              <span>
                <FiClock style={{ verticalAlign: -2, marginInlineEnd: 4 }} />
                {new Date(m.createdAt).toLocaleString('fa-IR')}
              </span>
            </div>

            {(m.subject || m.form) && (
              <div className="muted" style={{ fontSize: 12.5, marginTop: 8 }}>
                {m.subject && <span>موضوع: {m.subject}</span>}
                {m.subject && m.form && ' · '}
                {m.form && <span>فرم: {m.form}</span>}
              </div>
            )}

            <p style={{ fontSize: 13.5, marginTop: 12, lineHeight: 1.9, whiteSpace: 'pre-line' }}>
              {m.message}
            </p>

            {m.attribution?.utm && (
              <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
                {Object.entries(m.attribution.utm).map(([key, value]) => (
                  <span key={key} className="badge" dir="ltr">{key}: {value}</span>
                ))}
              </div>
            )}

            {m.crmError && ['FAILED', 'INVALID'].includes(m.crmStatus) && (
              <div className="muted" style={{ fontSize: 12, marginTop: 8 }} dir="ltr">
                CRM: {m.crmError}
              </div>
            )}
          </div>
        ))}
      </div>
    </>
  )
}
