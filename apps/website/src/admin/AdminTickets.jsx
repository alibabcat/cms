'use client'

import { useEffect, useState } from 'react'
import { api } from '@/lib/api.js'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  FiHeadphones,
  FiSend,
  FiArrowUpCircle,
  FiCheckCircle,
  FiChevronDown,
  FiChevronUp,
  FiUser,
  FiClock,
} from 'react-icons/fi'

const statusMap = {
  OPEN: { label: 'باز', cls: 'badge-gold' },
  ANSWERED: { label: 'پاسخ داده شده', cls: 'badge' },
  ESCALATED: { label: 'ارجاع به مدیر', cls: 'badge-gold' },
  CLOSED: { label: 'بسته شده', cls: 'badge' },
}

export default function AdminTickets() {
  const [tickets, setTickets] = useState(null)
  const [error, setError] = useState('')
  const [expanded, setExpanded] = useState(null)
  const [replyText, setReplyText] = useState({})
  const [filter, setFilter] = useState('ALL')

  async function load() {
    const url = filter === 'ALL' ? '/tickets/admin/all' : `/tickets/admin/all?status=${filter}`
    setTickets(await api.get(url))
  }

  useEffect(() => {
    load().catch((e) => setError(e.message))
  }, [filter])

  async function adminReply(id) {
    const msg = replyText[id]
    if (!msg?.trim()) return
    try {
      await api.post(`/tickets/${id}/admin-reply`, { message: msg })
      setReplyText((prev) => ({ ...prev, [id]: '' }))
      load()
    } catch (e) {
      setError(e.message)
    }
  }

  async function escalate(id) {
    await api.put(`/tickets/${id}/escalate`)
    load()
  }

  async function closeTicket(id) {
    await api.put(`/tickets/${id}/close`)
    load()
  }

  return (
    <>
      <div className="row-between mb-4" style={{ flexWrap: 'wrap', gap: 12 }}>
        <h2 style={{ fontSize: 24, fontWeight: 900 }}>
          <FiHeadphones style={{ verticalAlign: -2 }} /> تیکت‌های پشتیبانی
        </h2>
        <Select value={filter} onValueChange={setFilter}>
          <SelectTrigger className="w-[180px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">همه تیکت‌ها</SelectItem>
            <SelectItem value="OPEN">باز</SelectItem>
            <SelectItem value="ANSWERED">پاسخ داده شده</SelectItem>
            <SelectItem value="ESCALATED">ارجاع به مدیر</SelectItem>
            <SelectItem value="CLOSED">بسته شده</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {tickets && tickets.length === 0 && (
        <div className="empty">هیچ تیکتی ثبت نشده است.</div>
      )}

      <div className="grid" style={{ gap: 14 }}>
        {(tickets || []).map((t) => {
          const s = statusMap[t.status] || { label: t.status, cls: '' }
          const isOpen = expanded === t.id
          return (
            <div key={t.id} className="card" style={{ padding: 18 }}>
              <div
                className="row-between"
                style={{ cursor: 'pointer', flexWrap: 'wrap', gap: 8 }}
                onClick={() => setExpanded(isOpen ? null : t.id)}
              >
                <div className="row" style={{ gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                  <strong>#{t.id} — {t.subject}</strong>
                  <span className={`badge ${s.cls}`}>{s.label}</span>
                  {t.escalated && (
                    <span className="badge badge-gold" style={{ fontSize: 11 }}>
                      <FiArrowUpCircle style={{ verticalAlign: -2 }} /> ارجاع شده
                    </span>
                  )}
                </div>
                <span className="muted" style={{ fontSize: 12 }}>
                  {isOpen ? <FiChevronUp /> : <FiChevronDown />}
                </span>
              </div>

              <div className="muted" style={{ fontSize: 12, marginTop: 8, display: 'flex', gap: 16, flexWrap: 'wrap' }}>
                <span><FiUser style={{ verticalAlign: -2 }} /> {t.user?.name || '—'} ({t.user?.phone || '—'})</span>
                <span><FiClock style={{ verticalAlign: -2 }} /> {new Date(t.createdAt).toLocaleDateString('fa-IR')}</span>
              </div>

              <p style={{ fontSize: 13.5, marginTop: 10, lineHeight: 1.8 }}>{t.message}</p>

              {isOpen && (
                <div style={{ marginTop: 16, borderTop: '1px solid var(--border)', paddingTop: 16 }}>
                  {/* Replies */}
                  {t.replies && t.replies.length > 0 && (
                    <div className="grid" style={{ gap: 10, marginBottom: 16 }}>
                      {t.replies.map((r) => (
                        <div
                          key={r.id}
                          style={{
                            padding: '10px 14px',
                            borderRadius: 10,
                            background: r.fromAdmin ? 'linear-gradient(135deg, rgba(230, 184, 64, 0.08), var(--bg-2))' : 'var(--bg-2)',
                            border: r.fromAdmin ? '1px solid rgba(230, 184, 64, 0.25)' : '1px solid var(--border)',
                          }}
                        >
                          <div className="row-between" style={{ fontSize: 12, marginBottom: 4 }}>
                            <strong style={{ color: r.fromAdmin ? 'var(--gold)' : 'var(--text)' }}>
                              {r.fromAdmin ? `پشتیبانی (${r.authorName})` : 'کاربر'}
                            </strong>
                            <span className="muted" style={{ fontSize: 11 }}>{new Date(r.createdAt).toLocaleDateString('fa-IR')}</span>
                          </div>
                          <p style={{ fontSize: 13, lineHeight: 1.8 }}>{r.message}</p>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Admin reply box */}
                  {t.status !== 'CLOSED' && (
                    <div className="grid" style={{ gap: 10 }}>
                      <Textarea
                        value={replyText[t.id] || ''}
                        onChange={(e) => setReplyText((prev) => ({ ...prev, [t.id]: e.target.value }))}
                        placeholder="پاسخ به کاربر..."
                        style={{ minHeight: 80 }}
                      />
                      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                        <button onClick={() => adminReply(t.id)} className="btn btn-gold btn-sm">
                          <FiSend /> ارسال پاسخ
                        </button>
                        {t.status !== 'ESCALATED' && (
                          <button onClick={() => escalate(t.id)} className="btn btn-outline btn-sm">
                            <FiArrowUpCircle /> ارجاع به مدیر
                          </button>
                        )}
                        <button onClick={() => closeTicket(t.id)} className="btn btn-outline btn-sm">
                          <FiCheckCircle /> بستن تیکت
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </>
  )
}
