'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { api, toman } from '@/lib/api.js'
import { Pager, TableSearch, useTable } from './TableControls.jsx'
import { Input } from '@/components/ui/input'
import SsoLinkModal from './SsoLinkModal.jsx'
import {
  FiUsers,
  FiUserPlus,
  FiShoppingCart,
  FiPercent,
  FiUserX,
  FiSearch,
  FiX,
  FiInfo,
  FiDownload,
  FiLink,
  FiCheckCircle,
} from 'react-icons/fi'

// The newest questionnaire this user filled while signed in (guests' ones are
// on the questionnaires page only), linking to its answers there.
function QuestionnaireCell({ value }) {
  if (!value) return <span className="muted">—</span>
  const label = value.status === 'COMPLETED'
    ? `امتیاز ${Number(value.combinedScore ?? 0).toLocaleString('fa-IR')}`
    : value.status === 'ABANDONED'
      ? 'رهاشده'
      : `ناتمام ${Number(value.progress || 0).toLocaleString('fa-IR')}٪`
  return (
    <Link
      href={`/admin/questionnaires?open=${value.id}`}
      className={`badge ${value.status === 'COMPLETED' ? '' : 'badge-gold'}`}
      style={{ whiteSpace: 'nowrap' }}
      title="مشاهده پاسخ‌ها"
    >
      {label}
    </Link>
  )
}

const FILTERS = [
  { key: 'all', label: 'همه کاربران' },
  { key: 'buyers', label: 'خریداران' },
  { key: 'nonBuyers', label: 'بدون خرید' },
]

function faDate(value) {
  if (!value) return '—'
  return new Date(value).toLocaleDateString('fa-IR')
}

function DetailRow({ label, value, ltr = false }) {
  if (value === null || value === undefined || value === '') return null
  return (
    <div className="row-between" style={{ gap: 12 }}>
      <span className="muted">{label}:</span>
      <strong dir={ltr ? 'ltr' : undefined} style={{ wordBreak: 'break-all', textAlign: 'end' }}>
        {value}
      </strong>
    </div>
  )
}

export default function AdminUsers() {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState('all')
  const [q, setQ] = useState('')
  const [detail, setDetail] = useState(null)
  // Linking local accounts to the KiaWosch SSO (see SsoLinkModal).
  const [ssoUser, setSsoUser] = useState(null)
  const [linkingAll, setLinkingAll] = useState(false)
  const [ssoReport, setSsoReport] = useState(null)

  useEffect(() => {
    api.get('/users/admin/all').then(setData).catch((e) => setError(e.message))
  }, [])

  const unlinked = (data?.users || []).filter((u) => !u.ssoId).length

  function markLinked(userId, ssoId) {
    setData((prev) => prev && { ...prev, users: prev.users.map((u) => (u.id === userId ? { ...u, ssoId } : u)) })
  }

  // Every account without an SSO link, one by one on the server: linked to the
  // SSO account with the same phone, or a new one created.
  async function linkAll() {
    if (!window.confirm(`${unlinked} کاربر به SSO متصل شوند؟ برای کسانی که حساب SSO ندارند، حساب ساخته می‌شود.`)) return
    setLinkingAll(true)
    setSsoReport(null)
    try {
      const { results } = await api.post('/users/admin/sso-link-all', {})
      setSsoReport(results)
      const fresh = await api.get('/users/admin/all')
      setData(fresh)
    } catch (e) {
      setError(e.message)
    }
    setLinkingAll(false)
  }

  const s = data?.summary
  const cards = [
    { label: 'کاربران ثبت‌نام‌شده', value: s?.registered ?? '—', Icon: FiUsers },
    { label: 'ثبت‌نام ۳۰ روز اخیر', value: s?.registeredLast30Days ?? '—', Icon: FiUserPlus },
    { label: 'کاربرانی که خرید کرده‌اند', value: s?.buyers ?? '—', Icon: FiShoppingCart },
    { label: 'نرخ تبدیل به خرید', value: s ? `${s.conversionRate}٪` : '—', Icon: FiPercent },
    { label: 'خرید بدون حساب کاربری', value: s?.guestBuyers ?? '—', Icon: FiUserX },
  ]

  // Filtering runs on the client: the whole list arrives in one request, so
  // there is nothing to re-fetch when the search box or the tab changes.
  const rows = useMemo(() => {
    const users = data?.users || []
    const needle = q.trim().toLowerCase()
    return users.filter((u) => {
      if (filter === 'buyers' && u.paidOrders === 0) return false
      if (filter === 'nonBuyers' && u.paidOrders > 0) return false
      if (!needle) return true
      return [u.name, u.email, u.phone].some((v) => (v || '').toLowerCase().includes(needle))
    })
  }, [data, filter, q])
  // The screen searches on its own (and the export takes all of `rows`); this only pages it.
  const table = useTable(rows, { resetKey: `${filter}|${q}` })
  const guestTable = useTable(data?.guestBuyers, { text: (g) => [g.name, g.phone] })

  // Exports exactly the rows on screen — `rows` already carries the active
  // filter tab and search box — with every field the user was asked for,
  // including the identity ones shown only in the details modal.
  function exportCsv() {
    const header = [
      'شناسه', 'نام', 'موبایل', 'ایمیل', 'تاریخ ثبت‌نام',
      'نام پدر', 'کد ملی', 'تاریخ تولد', 'استان', 'شهر', 'آدرس',
      'خرید موفق', 'مجموع پرداختی (تومان)', 'آخرین خرید', 'خریدها',
      'وضعیت پرسشنامه', 'امتیاز پرسشنامه',
    ]
    const csvRows = rows.map((u) => [
      u.id,
      u.name,
      u.phone || '',
      u.email || '',
      faDate(u.createdAt),
      u.fatherName || '',
      u.nationalCode || '',
      u.birthDate || '',
      u.province || '',
      u.city || '',
      u.address || '',
      u.paidOrders,
      u.totalSpent,
      faDate(u.lastPurchaseAt),
      u.courses.join('، '),
      u.questionnaire?.status || '',
      u.questionnaire?.combinedScore ?? '',
    ])
    // A leading =, +, -, or @ is escaped with a `'` so Excel treats the
    // cell as text instead of a formula (CSV/formula injection).
    function csvCell(value) {
      const s = String(value ?? '')
      const safe = /^[=+\-@]/.test(s) ? `'${s}` : s
      return `"${safe.replace(/"/g, '""')}"`
    }
    const csv = [header, ...csvRows]
      .map((r) => r.map(csvCell).join(','))
      .join('\r\n')
    // The BOM is what makes Excel read the file as UTF-8 — without it the
    // Persian text comes out as mojibake.
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `users-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <>
      <h2 style={{ fontSize: 24, fontWeight: 900, marginBottom: 20 }}>کاربران و خریدها</h2>
      {error && <div className="alert alert-error">{error}</div>}

      <div className="grid mb-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))' }}>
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

      <div className="row-between mb-2" style={{ flexWrap: 'wrap', gap: 12 }}>
        <div className="row" style={{ gap: 8 }}>
          {FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setFilter(f.key)}
              className={`btn btn-sm ${filter === f.key ? 'btn-gold' : 'btn-outline'}`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div className="row" style={{ gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <div className="row" style={{ gap: 6, alignItems: 'center' }}>
            <FiSearch className="muted" />
            <Input
              placeholder="جستجوی نام، ایمیل یا موبایل"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              className="min-w-[240px]"
            />
          </div>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            disabled={!unlinked || linkingAll}
            title="اتصال همه کاربران بدون حساب SSO"
            onClick={linkAll}
          >
            <FiLink /> {linkingAll ? 'در حال اتصال...' : `افزودن همه به SSO (${unlinked})`}
          </button>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            disabled={!rows.length}
            title={rows.length ? `خروجی CSV از ${rows.length} کاربر فیلترشده` : 'کاربری برای خروجی نیست'}
            onClick={exportCsv}
          >
            <FiDownload /> خروجی CSV
          </button>
        </div>
      </div>

      {ssoReport && (
        <div className="alert alert-ok" style={{ fontSize: 13 }}>
          {(() => {
            const count = (o) => ssoReport.filter((r) => r.outcome === o).length
            return `اتصال به SSO: ${count('linked')} متصل به حساب موجود، ${count('created')} حساب جدید، ${count('failed')} ناموفق.`
          })()}
          {ssoReport.filter((r) => r.outcome === 'failed').map((r) => (
            <div key={r.id} style={{ fontSize: 12 }}>#{r.id} {r.name}: {r.message}</div>
          ))}
        </div>
      )}

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>نام</th>
              <th>موبایل</th>
              <th>ایمیل</th>
              <th>تاریخ ثبت‌نام</th>
              <th>خرید موفق</th>
              <th>مجموع پرداختی (تومان)</th>
              <th>آخرین خرید</th>
              <th>خریدها</th>
              <th>پرسشنامه</th>
              <th>SSO</th>
              <th>جزئیات</th>
            </tr>
          </thead>
          <tbody>
            {table.rows.map((u) => (
              <tr key={u.id}>
                <td>{u.id}</td>
                <td>
                  <strong>{u.name}</strong>
                  {u.hasGuestPurchase && (
                    <span className="badge badge-gold" style={{ marginInlineStart: 6, fontSize: 11 }}>
                      خرید مهمان
                    </span>
                  )}
                </td>
                <td dir="ltr" style={{ textAlign: 'start' }}>{u.phone || '—'}</td>
                <td dir="ltr" style={{ textAlign: 'start' }}>{u.email || '—'}</td>
                <td>{faDate(u.createdAt)}</td>
                <td>
                  {u.paidOrders > 0 ? (
                    <span className="badge">{u.paidOrders}</span>
                  ) : (
                    <span className="muted">۰</span>
                  )}
                </td>
                <td>{toman(u.totalSpent)}</td>
                <td>{faDate(u.lastPurchaseAt)}</td>
                <td>{u.courses.length ? u.courses.join('، ') : <span className="muted">—</span>}</td>
                <td><QuestionnaireCell value={u.questionnaire} /></td>
                <td>
                  {u.ssoId ? (
                    <span className="badge" title={u.ssoId} style={{ whiteSpace: 'nowrap' }}>
                      <FiCheckCircle style={{ verticalAlign: -2 }} /> متصل
                    </span>
                  ) : (
                    <button type="button" className="btn btn-outline btn-sm" style={{ whiteSpace: 'nowrap' }} onClick={() => setSsoUser(u)}>
                      <FiLink /> افزودن به SSO
                    </button>
                  )}
                </td>
                <td>
                  <button
                    type="button"
                    className="btn-icon"
                    style={{ width: 30, height: 30, fontSize: 14, borderRadius: 8 }}
                    title="جزئیات هویتی"
                    aria-label="جزئیات هویتی"
                    onClick={() => setDetail(u)}
                  >
                    <FiInfo />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <Pager table={table} />
      </div>
      {data && rows.length === 0 && <div className="empty">کاربری با این مشخصات یافت نشد</div>}

      {/* Paid orders whose phone matches no account at all — these buyers never
          registered, so they are invisible in the table above. */}
      {data?.guestBuyers?.length > 0 && (
        <>
          <h3 style={{ fontSize: 18, fontWeight: 900, marginBlock: '28px 6px' }}>
            خریداران بدون حساب کاربری
          </h3>
          <p className="muted" style={{ fontSize: 13, marginBottom: 12 }}>
            این خریدها بدون ورود به حساب ثبت شده‌اند و شماره‌شان با هیچ حسابی مطابقت ندارد.
          </p>
          <TableSearch table={guestTable} placeholder="جستجو در نام یا موبایل" style={{ marginBottom: 12 }} />
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>نام</th>
                  <th>موبایل</th>
                  <th>خرید موفق</th>
                  <th>مجموع پرداختی (تومان)</th>
                  <th>آخرین سفارش</th>
                </tr>
              </thead>
              <tbody>
                {guestTable.rows.map((g) => (
                  <tr key={g.phone || g.name}>
                    <td><strong>{g.name}</strong></td>
                    <td dir="ltr" style={{ textAlign: 'start' }}>{g.phone}</td>
                    <td><span className="badge">{g.paidOrders}</span></td>
                    <td>{toman(g.totalSpent)}</td>
                    <td>{faDate(g.lastOrderAt)}</td>
                  </tr>
                ))}
                {guestTable.filtered.length === 0 && (
                  <tr><td colSpan={5} style={{ textAlign: 'center', color: 'var(--muted)', padding: 30 }}>خریداری با این جستجو نیست.</td></tr>
                )}
              </tbody>
            </table>
            <Pager table={guestTable} />
          </div>
        </>
      )}

      {ssoUser && (
        <SsoLinkModal
          user={ssoUser}
          onClose={() => setSsoUser(null)}
          onLinked={(ssoId) => {
            markLinked(ssoUser.id, ssoId)
            setSsoUser(null)
          }}
        />
      )}

      {/* Identity fields collected at checkout — kept off the table so the
          columns stay readable but nothing is lost. */}
      {detail && (
        <div className="liquid-modal-overlay">
          <div onClick={() => setDetail(null)} className="liquid-modal-backdrop" />
          <div className="liquid-glass-card" style={{ direction: 'rtl', textAlign: 'start' }}>
            <div className="liquid-orb liquid-orb-gold" />
            <div className="liquid-orb liquid-orb-cyan" />

            <div className="row-between mb-2" style={{ position: 'relative', zIndex: 3 }}>
              <strong style={{ fontSize: 16 }}>جزئیات هویتی — {detail.name}</strong>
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

            <div style={{ position: 'relative', zIndex: 3, fontSize: 13.5, display: 'grid', gap: 10 }}>
              <DetailRow label="موبایل" value={detail.phone} ltr />
              <DetailRow label="ایمیل" value={detail.email} ltr />
              <DetailRow label="تاریخ ثبت‌نام" value={faDate(detail.createdAt)} />

              <div style={{ borderTop: '1px dashed var(--border)', paddingTop: 10, marginTop: 2 }} />

              <DetailRow label="نام پدر" value={detail.fatherName} />
              <DetailRow label="کد ملی" value={detail.nationalCode} ltr />
              <DetailRow label="تاریخ تولد" value={detail.birthDate} ltr />
              <DetailRow label="استان" value={detail.province} />
              <DetailRow label="شهر" value={detail.city} />
              <DetailRow label="آدرس" value={detail.address} />

              {!detail.nationalCode && !detail.fatherName && !detail.birthDate && (
                <p className="muted" style={{ fontSize: 12, lineHeight: 1.9, marginTop: 4 }}>
                  این کاربر هنوز اطلاعات هویتی خود را در فرم ثبت‌نام تکمیل نکرده است.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
