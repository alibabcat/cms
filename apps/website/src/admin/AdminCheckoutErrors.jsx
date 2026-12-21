'use client'

import { Fragment, useEffect, useState } from 'react'
import { api } from '@/lib/api.js'
import { Pager, TableSearch, useTable } from './TableControls.jsx'
import { FiAlertTriangle, FiRefreshCw } from 'react-icons/fi'

/** The last 300 checkout failures, server- and browser-side, newest first; a row opens its detail. */
export default function AdminCheckoutErrors() {
  const [rows, setRows] = useState(null)
  const [error, setError] = useState('')
  const [open, setOpen] = useState(null)
  const table = useTable(rows, { text: (r) => [r.message, r.stage, r.status, r.phone, r.userId && `#${r.userId}`, r.orderId, r.ip, r.path, r.source === 'client' ? 'مرورگر' : 'سرور'] })

  function load() {
    setError('')
    api.get('/orders/admin/errors').then(setRows).catch((e) => setError(e.message))
  }
  useEffect(load, [])

  return (
    <>
      <div className="row-between" style={{ marginBottom: 20 }}>
        <h2 style={{ fontSize: 24, fontWeight: 900 }}>
          <FiAlertTriangle style={{ verticalAlign: -2 }} /> خطاهای پرداخت
        </h2>
        <button className="btn btn-outline btn-sm" onClick={load}>
          <FiRefreshCw /> بروزرسانی
        </button>
      </div>
      {error && <div className="alert alert-error">{error}</div>}
      {!rows ? (
        !error && <div className="muted">در حال بارگذاری…</div>
      ) : rows.length === 0 ? (
        <div className="muted">خطایی ثبت نشده است.</div>
      ) : (
        <>
        <TableSearch table={table} placeholder="جستجو در پیام، مرحله، موبایل، شماره سفارش یا IP" style={{ marginBottom: 12 }} />
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>زمان</th>
                <th>منبع</th>
                <th>مرحله</th>
                <th>کد</th>
                <th>پیام</th>
                <th>کاربر</th>
                <th>سفارش</th>
                <th>IP</th>
              </tr>
            </thead>
            <tbody>
              {table.rows.map((r) => (
                <Fragment key={r.id}>
                  <tr onClick={() => setOpen(open === r.id ? null : r.id)} style={{ cursor: 'pointer' }}>
                    <td style={{ whiteSpace: 'nowrap' }}>{new Date(r.createdAt).toLocaleString('fa-IR')}</td>
                    <td>{r.source === 'client' ? 'مرورگر' : 'سرور'}</td>
                    <td dir="ltr">{r.stage}</td>
                    <td dir="ltr">{r.status ?? '—'}</td>
                    <td style={{ maxWidth: 360, overflowWrap: 'anywhere' }}>{r.message}</td>
                    <td dir="ltr">{r.phone || (r.userId ? `#${r.userId}` : '—')}</td>
                    <td>{r.orderId ?? '—'}</td>
                    <td dir="ltr">{r.ip}</td>
                  </tr>
                  {open === r.id && (
                    <tr>
                      <td colSpan={8}>
                        <div className="muted" dir="ltr" style={{ fontSize: 12, marginBottom: 6 }}>{r.path} — {r.userAgent}</div>
                        <pre dir="ltr" style={{ whiteSpace: 'pre-wrap', fontSize: 12, margin: 0, maxHeight: 400, overflow: 'auto' }}>
                          {pretty(r.detail)}
                        </pre>
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
              {table.filtered.length === 0 && (
                <tr><td colSpan={8} style={{ textAlign: 'center', color: 'var(--muted)', padding: 30 }}>خطایی با این جستجو نیست.</td></tr>
              )}
            </tbody>
          </table>
          <Pager table={table} />
        </div>
        </>
      )}
    </>
  )
}

function pretty(detail) {
  try {
    return JSON.stringify(JSON.parse(detail), null, 2)
  } catch {
    return detail
  }
}
