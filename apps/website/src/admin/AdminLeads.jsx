'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { api } from '@/lib/api.js'
import { Input } from '@/components/ui/input'
import { FiThermometer, FiSearch, FiPhone, FiRefreshCw, FiSliders, FiUsers } from 'react-icons/fi'

// The people most likely to buy now, hottest first (server services/leads.js). Each row
// says why it scored, so the sales team knows what to talk about when they call.

const TEMPERATURE = {
  HOT: { label: 'داغ', color: '#ef4444' },
  WARM: { label: 'گرم', color: '#f59e0b' },
  COLD: { label: 'سرد', color: '#38bdf8' },
}
// The questionnaire's own temperature, which has a fourth step.
const Q_TEMPERATURE = { ...TEMPERATURE, LUKEWARM: { label: 'نیمه‌گرم', color: '#eab308' } }

const fa = (n) => (n === null || n === undefined ? '—' : Number(n).toLocaleString('fa-IR'))

function ago(iso) {
  if (!iso) return '—'
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000)
  if (days <= 0) return 'امروز'
  if (days === 1) return 'دیروز'
  return `${fa(days)} روز پیش`
}

function Badge({ value, map = TEMPERATURE }) {
  const t = map[value]
  if (!t) return <span className="muted">—</span>
  return (
    <span className="badge" style={{ background: `${t.color}22`, color: t.color, borderColor: `${t.color}55`, whiteSpace: 'nowrap' }}>
      {t.label}
    </span>
  )
}

export default function AdminLeads() {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [temperature, setTemperature] = useState('HOT')
  const [q, setQ] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(false)
  const [canTune, setCanTune] = useState(false)

  useEffect(() => {
    api.get('/auth/me').then((me) => setCanTune((me.permissions || []).includes('lead-scoring'))).catch(() => {})
  }, [])

  // The search box waits for a pause in typing before asking the server.
  useEffect(() => {
    const t = setTimeout(() => { setSearch(q.trim()); setPage(1) }, 350)
    return () => clearTimeout(t)
  }, [q])

  async function load(fresh = false) {
    setLoading(true)
    setError('')
    try {
      const params = new URLSearchParams({ page: String(page) })
      if (temperature) params.set('temperature', temperature)
      if (search) params.set('q', search)
      if (fresh) params.set('fresh', '1')
      setData(await api.get(`/leads/admin?${params}`))
    } catch (e) {
      setError(e.message)
    }
    setLoading(false)
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [temperature, search, page])

  const counts = data?.counts || {}
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1
  const filters = [
    { key: 'HOT', label: `داغ (${fa(counts.HOT)})` },
    { key: 'WARM', label: `گرم (${fa(counts.WARM)})` },
    { key: 'COLD', label: `سرد (${fa(counts.COLD)})` },
    { key: '', label: 'همه' },
  ]

  return (
    <>
      <div className="row-between" style={{ marginBottom: 20, flexWrap: 'wrap', gap: 12 }}>
        <h2 style={{ fontSize: 24, fontWeight: 900 }}>لیدهای داغ</h2>
        {canTune && (
          <Link href="/admin/lead-scoring" className="btn btn-outline btn-sm">
            <FiSliders /> تنظیمات امتیازدهی
          </Link>
        )}
      </div>
      <p className="muted" style={{ fontSize: 13.5, marginBottom: 16, lineHeight: 1.9 }}>
        هر کسی که شماره‌اش در پرسشنامه، فرم تماس یا سفارش ثبت شده، با کارهایی که در سایت کرده امتیاز می‌گیرد. کار تازه‌تر امتیاز بیشتری دارد و کسی که اخیراً خرید کرده در این فهرست نیست.
      </p>
      {error && <div className="alert alert-error">{error}</div>}

      <div className="grid mb-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }}>
        {[
          { label: 'لید داغ', value: counts.HOT, Icon: FiThermometer },
          { label: 'لید گرم', value: counts.WARM, Icon: FiThermometer },
          { label: 'همهٔ افراد امتیازدار', value: data ? (counts.HOT || 0) + (counts.WARM || 0) + (counts.COLD || 0) : null, Icon: FiUsers },
        ].map(({ label, value, Icon }) => (
          <div className="card" key={label} style={{ textAlign: 'start' }}>
            <div className="icon" style={{ marginBlock: '0 14px', marginInline: 0 }}><Icon size={22} /></div>
            <div style={{ fontSize: 24, fontWeight: 900, color: 'var(--gold)' }}>{data ? fa(value) : '—'}</div>
            <div className="muted" style={{ fontSize: 13.5, marginTop: 4 }}>{label}</div>
          </div>
        ))}
      </div>

      <div className="row-between mb-2" style={{ flexWrap: 'wrap', gap: 12 }}>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          {filters.map((f) => (
            <button key={f.key || 'all'} type="button" onClick={() => { setTemperature(f.key); setPage(1) }} className={`btn btn-sm ${temperature === f.key ? 'btn-gold' : 'btn-outline'}`}>
              {f.label}
            </button>
          ))}
        </div>
        <div className="row" style={{ gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <div className="row" style={{ gap: 6, alignItems: 'center' }}>
            <FiSearch className="muted" />
            <Input placeholder="جستجوی نام یا موبایل" value={q} onChange={(e) => setQ(e.target.value)} className="min-w-[220px]" />
          </div>
          <button type="button" className="btn btn-outline btn-sm" disabled={loading} onClick={() => load(true)}>
            <FiRefreshCw /> {loading ? 'در حال محاسبه...' : 'محاسبهٔ تازه'}
          </button>
        </div>
      </div>

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>امتیاز</th>
              <th>شخص</th>
              <th>موبایل</th>
              <th>چرا</th>
              <th>پرسشنامه</th>
              <th>آخرین فعالیت</th>
              <th>منبع</th>
            </tr>
          </thead>
          <tbody>
            {data && !data.rows.length && (
              <tr><td colSpan={7} className="muted" style={{ textAlign: 'center', padding: 24 }}>کسی در این دسته نیست</td></tr>
            )}
            {(data?.rows || []).map((r) => (
              <tr key={r.phone}>
                <td>
                  <strong style={{ fontSize: 18 }}>{fa(r.score)}</strong>
                  <div><Badge value={r.temperature} /></div>
                </td>
                <td>
                  {r.name ? <strong>{r.name}</strong> : <span className="muted">بدون نام</span>}
                  {r.paidOrders > 0 && <div className="muted" style={{ fontSize: 12 }}>قبلاً {fa(r.paidOrders)} خرید داشته</div>}
                </td>
                <td dir="ltr" style={{ textAlign: 'start', whiteSpace: 'nowrap' }}>
                  <a href={`tel:${r.phone}`} title="تماس"><FiPhone style={{ verticalAlign: -2 }} /> {r.phone}</a>
                </td>
                <td style={{ fontSize: 12.5, lineHeight: 1.9, minWidth: 260 }}>
                  {r.reasons.slice(0, 4).map((x) => (
                    <div key={x.key}>
                      {x.label}
                      {x.count > 1 ? ` ×${fa(x.count)}` : ''}
                      <span className="muted"> · {ago(x.lastAt)} · +{fa(x.points)}</span>
                    </div>
                  ))}
                </td>
                <td>
                  {r.questionnaire ? (
                    <>
                      <Badge value={r.questionnaire.temperature} map={Q_TEMPERATURE} />
                      <div className="muted" style={{ fontSize: 12 }}>امتیاز {fa(r.questionnaire.combinedScore)}{r.questionnaire.status !== 'COMPLETED' ? ' · ناتمام' : ''}</div>
                    </>
                  ) : <span className="muted">—</span>}
                </td>
                <td style={{ whiteSpace: 'nowrap' }}>{ago(r.lastActivity)}</td>
                <td dir="ltr" style={{ fontSize: 12, textAlign: 'start' }}>{r.source || <span className="muted">—</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {pages > 1 && (
        <div className="row" style={{ gap: 8, justifyContent: 'center', marginTop: 16 }}>
          <button type="button" className="btn btn-outline btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>قبلی</button>
          <span className="muted" style={{ alignSelf: 'center' }}>صفحهٔ {fa(page)} از {fa(pages)}</span>
          <button type="button" className="btn btn-outline btn-sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>بعدی</button>
        </div>
      )}
    </>
  )
}
