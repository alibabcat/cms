'use client'

import { useEffect, useMemo, useState } from 'react'
import { api, toman } from '@/lib/api.js'
import { Pager, TableSearch, useTable } from './TableControls.jsx'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Input } from '@/components/ui/input'
import { FiSearch, FiCopy, FiCheck, FiX, FiInfo, FiChevronUp, FiChevronDown, FiCalendar, FiDownload } from 'react-icons/fi'

const statusMap = {
  PENDING: ['در انتظار پرداخت', 'badge-gold'],
  PAID: ['پرداخت شده', 'badge'],
  FAILED: ['ناموفق', 'badge-fail'],
  CANCELED: ['لغو شده', 'badge-fail'],
}

/**
 * Zibal's own result codes, so support reads a reason instead of a number.
 * Anything not listed falls back to the gateway's own message.
 */
const gatewayResultMap = {
  100: 'پرداخت موفق و تاییدشده',
  102: 'merchant یافت نشد',
  103: 'merchant غیرفعال',
  104: 'merchant نامعتبر',
  201: 'قبلاً تایید شده',
  202: 'سفارش پرداخت نشده یا ناموفق بوده',
  203: 'trackId نامعتبر',
}

// Zibal `status` on a verify response: the fate of the payment itself.
const gatewayStatusMap = {
  '-1': 'در انتظار پرداخت',
  '-2': 'خطای داخلی',
  1: 'پرداخت شده و تاییدشده',
  2: 'پرداخت شده، تاییدنشده',
  3: 'لغو توسط کاربر',
  4: 'شماره کارت نامعتبر',
  5: 'موجودی کافی نیست',
  6: 'رمز نادرست',
  7: 'تعداد درخواست بیش از حد',
  8: 'تعداد پرداخت اینترنتی بیش از حد',
  9: 'مبلغ پرداخت بیش از حد',
  10: 'صادرکننده کارت نامعتبر',
  11: 'سوییچ خطا',
  12: 'کارت قابل دسترسی نیست',
}

// One key per product: a course row has `courseId` (old) or `erpProductId` (a
// بیعانه), a gathering seat `eventId` (events.json) or `erpEventId` (the ERP).
function productKey(item) {
  if (item.courseId != null) return `course:${item.courseId}`
  if (item.erpProductId != null) return `erp:${item.erpProductId}`
  if (item.eventId != null) return `event:${item.eventId}`
  if (item.erpEventId != null) return `event:${item.erpEventId}`
  return `title:${item.title}`
}

function CopyButton({ value }) {
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!copied) return
    const t = setTimeout(() => setCopied(false), 1500)
    return () => clearTimeout(t)
  }, [copied])

  if (!value) return null

  return (
    <button
      type="button"
      className="btn-icon"
      style={{ width: 26, height: 26, fontSize: 12, borderRadius: 6, flexShrink: 0 }}
      title="کپی"
      aria-label="کپی"
      onClick={async (e) => {
        e.stopPropagation()
        try {
          await navigator.clipboard.writeText(String(value))
          setCopied(true)
        } catch {
          // Clipboard refused (insecure origin). The value is on screen anyway.
        }
      }}
    >
      {copied ? <FiCheck style={{ color: 'var(--green)' }} /> : <FiCopy />}
    </button>
  )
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

export default function AdminOrders() {
  const [orders, setOrders] = useState(null)
  const [error, setError] = useState('')
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [productFilter, setProductFilter] = useState('ALL')
  const [query, setQuery] = useState('')
  const [detail, setDetail] = useState(null)
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [sortKey, setSortKey] = useState('createdAt')
  const [sortDir, setSortDir] = useState('desc')

  async function load() {
    setOrders(await api.get('/orders/admin/all'))
  }
  useEffect(() => {
    load().catch((e) => setError(e.message))
  }, [])

  async function setStatus(id, status) {
    await api.put(`/orders/${id}/status`, { status })
    load()
  }

  // A paid بیعانه the ERP has not recorded: send it again now instead of
  // waiting for the server's periodic retry.
  const [reporting, setReporting] = useState(false)
  async function reportToErp(id) {
    setReporting(true)
    try {
      const updated = await api.post(`/orders/${id}/report-erp`, {})
      // The answer is the bare order: keep the items already shown.
      setDetail((prev) => ({ ...prev, ...updated }))
      load()
    } catch (e) {
      setError(e.message)
    } finally {
      setReporting(false)
    }
  }

  // Search covers the fields support is actually given over the phone: the
  // caller's number, their name, the order id, and the transaction number from
  // their receipt or bank statement.
  const visible = useMemo(() => {
    if (!orders) return []
    const q = query.trim().toLowerCase()
    const fromTime = dateFrom ? new Date(dateFrom).getTime() : null
    const toTime = dateTo ? new Date(dateTo).getTime() + 86400000 : null // include the whole day

    const filtered = orders.filter((o) => {
      if (statusFilter !== 'ALL' && o.status !== statusFilter) return false
      if (productFilter !== 'ALL' && !o.items.some((i) => productKey(i) === productFilter)) return false
      const oTime = new Date(o.createdAt).getTime()
      if (fromTime && oTime < fromTime) return false
      if (toTime && oTime > toTime) return false
      if (!q) return true
      return [o.id, o.customerName, o.customerPhone, o.customerEmail, o.refNumber, o.trackId, o.cardNumber]
        .filter(Boolean)
        .some((field) => String(field).toLowerCase().includes(q))
    })

    // Sort
    const sorted = [...filtered].sort((a, b) => {
      let av, bv
      switch (sortKey) {
        case 'id': av = a.id; bv = b.id; break
        case 'customerName': av = a.customerName || ''; bv = b.customerName || ''; break
        case 'total': av = a.total; bv = b.total; break
        case 'status': av = a.status; bv = b.status; break
        case 'createdAt': av = new Date(a.createdAt).getTime(); bv = new Date(b.createdAt).getTime(); break
        default: av = a[sortKey]; bv = b[sortKey]
      }
      if (typeof av === 'string') {
        return sortDir === 'asc' ? av.localeCompare(bv) : bv.localeCompare(av)
      }
      return sortDir === 'asc' ? av - bv : bv - av
    })
    return sorted
  }, [orders, statusFilter, productFilter, query, dateFrom, dateTo, sortKey, sortDir])
  // The screen searches and filters on its own (and the export takes all of `visible`); this only pages it.
  const table = useTable(visible, { resetKey: [statusFilter, productFilter, query, dateFrom, dateTo, sortKey, sortDir].join('|') })

  function toggleSort(key) {
    if (sortKey === key) {
      setSortDir(sortDir === 'asc' ? 'desc' : 'asc')
    } else {
      setSortKey(key)
      setSortDir('desc')
    }
  }

  function SortHeader({ key, children }) {
    const active = sortKey === key
    return (
      <th
        style={{ cursor: 'pointer', userSelect: 'none', whiteSpace: 'nowrap' }}
        onClick={() => toggleSort(key)}
      >
        {children}
        {active && (sortDir === 'asc'
          ? <FiChevronUp style={{ verticalAlign: -2, marginInlineStart: 4, color: 'var(--gold)' }} />
          : <FiChevronDown style={{ verticalAlign: -2, marginInlineStart: 4, color: 'var(--gold)' }} />
        )}
      </th>
    )
  }

  const counts = useMemo(() => {
    const base = { ALL: orders?.length || 0, PENDING: 0, PAID: 0, FAILED: 0, CANCELED: 0 }
    for (const o of orders || []) if (base[o.status] !== undefined) base[o.status] += 1
    return base
  }, [orders])

  // Every product that appears in an order, newest first. Built from the order
  // rows rather than the catalogues, so a course or gathering since removed from
  // the JSON still has its orders findable. The label is the title on the most
  // recent order, the count is orders (any status) that contain it.
  const products = useMemo(() => {
    const byKey = new Map()
    for (const o of orders || []) {
      for (const key of new Set(o.items.map(productKey))) {
        const entry = byKey.get(key)
        if (entry) entry.count += 1
        else {
          const item = o.items.find((i) => productKey(i) === key)
          const kind = item.eventId != null || item.erpEventId != null ? 'دورهمی' : 'دوره'
          byKey.set(key, { key, label: `${item.title} (${kind})`, count: 1 })
        }
      }
    }
    return [...byKey.values()]
  }, [orders])

  // Exports exactly what is on screen — `visible` already carries every active
  // filter (status, product, search, date range) and the current sort, so any
  // combination of them is reflected in the file.
  function exportCsv() {
    const header = [
      'شماره سفارش', 'نام مشتری', 'موبایل', 'ایمیل', 'اقلام',
      'جمع اقلام (تومان)', 'تخفیف (تومان)', 'کد تخفیف', 'مبلغ نهایی (تومان)',
      'وضعیت', 'شماره تراکنش', 'شناسه پیگیری زیبال', 'کارت پرداخت',
      'پیام درگاه', 'زمان پرداخت', 'زمان ثبت',
    ]
    const rows = visible.map((o) => [
      o.id,
      o.customerName,
      o.customerPhone,
      o.customerEmail || '',
      o.items.map((i) => i.title).join('، '),
      o.subtotal,
      o.discount,
      o.couponCode || '',
      o.total,
      (statusMap[o.status] || [o.status])[0],
      o.refNumber || '',
      o.trackId || '',
      o.cardNumber || '',
      o.gatewayMessage || '',
      o.paidAt ? new Date(o.paidAt).toLocaleString('fa-IR') : '',
      new Date(o.createdAt).toLocaleString('fa-IR'),
    ])
    // A leading =, +, -, or @ is escaped with a `'` so Excel treats the
    // cell as text instead of a formula (CSV/formula injection).
    function csvCell(value) {
      const s = String(value ?? '')
      const safe = /^[=+\-@]/.test(s) ? `'${s}` : s
      return `"${safe.replace(/"/g, '""')}"`
    }
    const csv = [header, ...rows]
      .map((r) => r.map(csvCell).join(','))
      .join('\r\n')
    // The BOM is what makes Excel read the file as UTF-8 — without it the
    // Persian text comes out as mojibake.
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `orders-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <>
      <h2 style={{ fontSize: 24, fontWeight: 900, marginBottom: 20 }}>سفارش‌ها</h2>
      {error && <div className="alert alert-error">{error}</div>}

      {/* Filter + search */}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 16 }}>
        <div style={{ position: 'relative', flex: '1 1 260px', minWidth: 220 }}>
          <FiSearch
            style={{
              position: 'absolute',
              insetInlineStart: 12,
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--muted)',
              pointerEvents: 'none',
            }}
          />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="جستجو: نام، موبایل، شماره سفارش یا شماره تراکنش"
            className="ps-9"
          />
        </div>

        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger size="sm" className="w-[190px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">همه ({counts.ALL})</SelectItem>
            <SelectItem value="PAID">پرداخت شده ({counts.PAID})</SelectItem>
            <SelectItem value="FAILED">ناموفق ({counts.FAILED})</SelectItem>
            <SelectItem value="PENDING">در انتظار پرداخت ({counts.PENDING})</SelectItem>
            <SelectItem value="CANCELED">لغو شده ({counts.CANCELED})</SelectItem>
          </SelectContent>
        </Select>

        <Select value={productFilter} onValueChange={setProductFilter}>
          <SelectTrigger size="sm" className="w-[260px] max-w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">همه محصولات</SelectItem>
            {products.map((p) => (
              <SelectItem key={p.key} value={p.key}>{p.label} ({p.count})</SelectItem>
            ))}
          </SelectContent>
        </Select>

        {/* Date range filter */}
        <div className="row" style={{ gap: 6, alignItems: 'center', maxWidth: '100%' }}>
          <FiCalendar style={{ color: 'var(--muted)', flexShrink: 0 }} />
          <Input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            placeholder="از تاریخ"
            style={{ width: 150, fontSize: 13 }}
          />
          <span className="muted">—</span>
          <Input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            placeholder="تا تاریخ"
            style={{ width: 150, fontSize: 13 }}
          />
          {(dateFrom || dateTo) && (
            <button
              type="button"
              className="btn btn-outline btn-sm"
              style={{ fontSize: 12, padding: '6px 10px' }}
              onClick={() => { setDateFrom(''); setDateTo('') }}
            >
              پاک کردن
            </button>
          )}
        </div>

        {orders && (
          <span className="muted" style={{ fontSize: 13 }}>
            {visible.length} از {orders.length} سفارش
          </span>
        )}

        <button
          type="button"
          className="btn btn-outline btn-sm"
          disabled={!visible.length}
          title={visible.length ? `خروجی CSV از ${visible.length} سفارش فیلترشده` : 'سفارشی برای خروجی نیست'}
          onClick={exportCsv}
        >
          <FiDownload /> خروجی CSV
        </button>
      </div>

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <SortHeader key="id">#</SortHeader>
              <SortHeader key="customerName">مشتری</SortHeader>
              <th>موبایل</th>
              <th>اقلام</th>
              <SortHeader key="total">مبلغ (تومان)</SortHeader>
              <th>شماره تراکنش</th>
              <SortHeader key="status">وضعیت</SortHeader>
              <SortHeader key="createdAt">تاریخ</SortHeader>
              <th>تغییر وضعیت</th>
              <th>جزئیات</th>
            </tr>
          </thead>
          <tbody>
            {table.rows.map((o) => {
              const [label, cls] = statusMap[o.status] || [o.status, '']
              return (
                <tr key={o.id}>
                  <td>{o.id}</td>
                  <td><strong>{o.customerName}</strong></td>
                  <td dir="ltr" style={{ textAlign: 'end' }}>{o.customerPhone}</td>
                  <td>{o.items.map((i) => i.title).join('، ')}</td>
                  <td>{toman(o.total)}</td>
                  <td>
                    {o.refNumber ? (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <code dir="ltr" style={{ fontSize: 12.5 }}>{o.refNumber}</code>
                        <CopyButton value={o.refNumber} />
                      </span>
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                  <td><span className={`badge ${cls}`}>{label}</span></td>
                  <td>{new Date(o.createdAt).toLocaleDateString('fa-IR')}</td>
                  <td>
                    {/* Read-only: the status is the gateway's verdict, recorded
                        from the Zibal callback. Editing it by hand would let the
                        panel disagree with the payment record it is there to
                        report. Re-enable by dropping `disabled`. */}
                    <Select value={o.status} onValueChange={(v) => setStatus(o.id, v)} disabled>
                      <SelectTrigger size="sm" className="w-[160px]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="PENDING">در انتظار پرداخت</SelectItem>
                        <SelectItem value="PAID">پرداخت شده</SelectItem>
                        <SelectItem value="FAILED">ناموفق</SelectItem>
                        <SelectItem value="CANCELED">لغو شده</SelectItem>
                      </SelectContent>
                    </Select>
                  </td>
                  <td>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      style={{ padding: '6px 12px', fontSize: 12.5 }}
                      onClick={() => setDetail(o)}
                    >
                      <FiInfo /> جزئیات
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        <Pager table={table} />
      </div>

      {orders && orders.length === 0 && <div className="empty">هنوز سفارشی ثبت نشده است</div>}
      {orders && orders.length > 0 && visible.length === 0 && (
        <div className="empty">سفارشی با این فیلتر یافت نشد</div>
      )}

      {/* Gateway detail — everything Zibal reported, kept off the table so the
          columns stay readable but nothing is lost. */}
      {detail && (
        <div className="liquid-modal-overlay">
          <div onClick={() => setDetail(null)} className="liquid-modal-backdrop" />
          <div
            className="liquid-glass-card"
            style={{ direction: 'rtl', textAlign: 'start', maxHeight: 'calc(100dvh - 32px)', overflowY: 'auto' }}
          >
            <div className="liquid-orb liquid-orb-gold" />
            <div className="liquid-orb liquid-orb-cyan" />

            <div className="row-between mb-2" style={{ position: 'relative', zIndex: 3 }}>
              <strong style={{ fontSize: 16 }}>جزئیات سفارش #{detail.id}</strong>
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
              {detail.refNumber && (
                <div className="liquid-glass-pill" style={{ padding: 14, marginBottom: 4 }}>
                  <div className="muted" style={{ fontSize: 12.5, marginBottom: 6 }}>شماره تراکنش</div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <strong
                      dir="ltr"
                      style={{ flex: 1, fontSize: 18, fontWeight: 900, color: 'var(--gold)', wordBreak: 'break-all' }}
                    >
                      {detail.refNumber}
                    </strong>
                    <CopyButton value={detail.refNumber} />
                  </div>
                </div>
              )}

              {/* A course's بیعانه, or an ERP gathering paid in full: whether the ERP's
                  پرونده مالی has it. Paid but not recorded means the money is in this
                  site's Zibal account only. */}
              {(detail.proformaId || detail.consultationDay || (detail.total > 0 && detail.items?.some((i) => i.erpEventId))) && (
                <div className="liquid-glass-pill" style={{ padding: 14, marginBottom: 4 }}>
                  <div className="muted" style={{ fontSize: 12.5, marginBottom: 6 }}>ثبت در پرونده مالی ERP</div>
                  {detail.erpReportedAt ? (
                    <span className="badge">ثبت شد — {new Date(detail.erpReportedAt).toLocaleString('fa-IR')}</span>
                  ) : detail.status === 'PAID' ? (
                    <div style={{ display: 'grid', gap: 8 }}>
                      <span className="badge badge-fail">هنوز در ERP ثبت نشده</span>
                      {detail.erpError && <span className="muted" style={{ fontSize: 12.5 }}>{detail.erpError}</span>}
                      <button type="button" className="btn btn-outline btn-sm" disabled={reporting} onClick={() => reportToErp(detail.id)}>
                        {reporting ? 'در حال ارسال…' : 'ارسال دوباره به ERP'}
                      </button>
                    </div>
                  ) : (
                    <span className="muted" style={{ fontSize: 12.5 }}>پس از پرداخت ارسال می‌شود</span>
                  )}
                  {detail.proformaId && <DetailRow label="پیش‌فاکتور CRM" value={detail.proformaId} ltr />}
                  {/* A pre-registration also reports the day the buyer picked; its refusal
                      shows here even when the deposit itself was recorded. */}
                  {detail.consultationDay && (
                    <div style={{ display: 'grid', gap: 8, marginTop: 8 }}>
                      <DetailRow label="روز مشاوره" value={detail.consultationDay} ltr />
                      {detail.erpBookingAt ? (
                        <span className="badge">رزرو روز ثبت شد — {new Date(detail.erpBookingAt).toLocaleString('fa-IR')}</span>
                      ) : detail.status === 'PAID' ? (
                        <>
                          <span className="badge badge-fail">رزرو روز در ERP ثبت نشده</span>
                          {detail.erpError && <span className="muted" style={{ fontSize: 12.5 }}>{detail.erpError}</span>}
                          {detail.erpReportedAt && (
                            <button type="button" className="btn btn-outline btn-sm" disabled={reporting} onClick={() => reportToErp(detail.id)}>
                              {reporting ? 'در حال ارسال…' : 'ارسال دوباره روز به ERP'}
                            </button>
                          )}
                        </>
                      ) : null}
                    </div>
                  )}
                </div>
              )}

              {/* Buyer details as entered at checkout — the order keeps its own
                  copy, so this is what was submitted even if the profile changed. */}
              <div className="muted" style={{ fontSize: 12.5 }}>اطلاعات خریدار</div>
              <DetailRow label="شماره همراه" value={detail.customerPhone} ltr />
              <DetailRow label="نام و نام خانوادگی" value={detail.customerName} />
              <DetailRow label="ایمیل" value={detail.customerEmail} ltr />
              <DetailRow label="نام پدر" value={detail.fatherName} />
              <DetailRow label="کد ملی" value={detail.nationalCode} ltr />
              <DetailRow label="تاریخ تولد" value={detail.birthDate} ltr />
              <DetailRow label="استان" value={detail.province} />
              <DetailRow label="شهر" value={detail.city} />
              {detail.address && (
                <div>
                  <span className="muted">آدرس دقیق:</span>
                  <div style={{ fontWeight: 700, lineHeight: 1.9, marginTop: 4 }}>{detail.address}</div>
                </div>
              )}

              <div style={{ borderTop: '1px dashed var(--border)', paddingTop: 10, marginTop: 2 }} />

              <DetailRow label="وضعیت" value={(statusMap[detail.status] || [detail.status])[0]} />
              <DetailRow label="مبلغ" value={`${toman(detail.total)} تومان`} />

              <div style={{ borderTop: '1px dashed var(--border)', paddingTop: 10, marginTop: 2 }} />

              <DetailRow label="شناسه پیگیری زیبال" value={detail.trackId} ltr />
              <DetailRow label="کارت پرداخت" value={detail.cardNumber} ltr />
              <DetailRow
                label="کد نتیجه درگاه"
                value={
                  detail.gatewayResult != null
                    ? `${detail.gatewayResult}${gatewayResultMap[detail.gatewayResult] ? ` — ${gatewayResultMap[detail.gatewayResult]}` : ''}`
                    : null
                }
              />
              <DetailRow
                label="وضعیت پرداخت درگاه"
                value={
                  detail.gatewayStatus != null
                    ? `${detail.gatewayStatus}${gatewayStatusMap[detail.gatewayStatus] ? ` — ${gatewayStatusMap[detail.gatewayStatus]}` : ''}`
                    : null
                }
              />
              <DetailRow label="پیام درگاه" value={detail.gatewayMessage} />
              <DetailRow
                label="زمان پاسخ درگاه"
                value={detail.gatewayAt ? new Date(detail.gatewayAt).toLocaleString('fa-IR') : null}
              />
              <DetailRow
                label="زمان پرداخت"
                value={detail.paidAt ? new Date(detail.paidAt).toLocaleString('fa-IR') : null}
              />
              <DetailRow label="زمان ثبت" value={new Date(detail.createdAt).toLocaleString('fa-IR')} />

              {!detail.refNumber && !detail.trackId && (
                <p className="muted" style={{ fontSize: 12, lineHeight: 1.9, marginTop: 4 }}>
                  این سفارش پیش از رسیدن به درگاه ثبت شده یا مربوط به سفارش‌های پیش از افزودن ثبت اطلاعات تراکنش است.
                </p>
              )}

              {detail.items?.length > 0 && (
                <div style={{ borderTop: '1px dashed var(--border)', paddingTop: 10, marginTop: 2 }}>
                  <div className="muted" style={{ fontSize: 12.5, marginBottom: 6 }}>اقلام</div>
                  {detail.items.map((i) => (
                    <div key={i.id} className="row-between" style={{ marginTop: 4 }}>
                      <span>{i.title}</span>
                      <span className="muted">{toman(i.price)} تومان</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
