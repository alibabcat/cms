'use client'

import { useEffect, useMemo, useState } from 'react'
import { FiChevronLeft, FiChevronRight, FiSearch, FiX } from 'react-icons/fi'
import { Input } from '@/components/ui/input'

// Search and pages for the admin's tables, all on the rows already loaded. A screen whose
// server pages for it (AdminLeads) keeps its own.

export const PAGE_SIZES = [10, 25, 50, 100]
const DEFAULT_SIZE = 25

const fa = (n) => Number(n).toLocaleString('fa-IR')

/**
 * Text as a search compares it: lower case, Persian and Arabic digits as Latin, Arabic
 * ي/ك as Persian ی/ک and no zero-width joiner, so «۰۹۱۲» finds 0912 and «علي» finds «علی».
 */
export function searchText(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/\u200c/g, ' ')
}

/**
 * `rows` searched by `text(row)` (the values worth matching; leave it out when the screen
 * searches on its own) and cut into pages. The page goes back to the first when the search
 * or `resetKey` (the screen's own filters) changes, and stays put when a row is edited.
 */
export function useTable(rows, { text, resetKey = '', pageSize = DEFAULT_SIZE } = {}) {
  const [q, setQ] = useState('')
  const [page, setPage] = useState(0)
  const [size, setSize] = useState(pageSize)
  useEffect(() => setPage(0), [q, resetKey])

  const list = rows || []
  const filtered = useMemo(() => {
    const words = searchText(q).trim().split(/\s+/).filter(Boolean)
    if (!text || !words.length) return list
    // Every word somewhere in the row: «علی ۰۹۱۲» finds Ali with that number.
    return list.filter((row) => {
      const hay = searchText(text(row).filter((v) => v != null && v !== '').join(' '))
      return words.every((w) => hay.includes(w))
    })
  }, [list, q, text])

  const pages = Math.max(1, Math.ceil(filtered.length / size))
  const at = Math.min(page, pages - 1)
  return {
    q,
    setQ,
    /** The rows of this page. */
    rows: filtered.slice(at * size, at * size + size),
    /** Every row the search left, across all pages. */
    filtered,
    total: list.length,
    page: at,
    pages,
    size,
    setPage,
    setSize: (n) => { setSize(n); setPage(0) },
  }
}

export function TableSearch({ table, value, onChange, placeholder = 'جستجو…', style }) {
  const current = table ? table.q : value
  const set = table ? table.setQ : onChange
  return (
    <div className="row" style={{ gap: 8, alignItems: 'center', flexWrap: 'nowrap', ...style }}>
      <FiSearch className="muted" style={{ flexShrink: 0 }} />
      <div style={{ position: 'relative', width: '100%', maxWidth: 340 }}>
        <Input className="h-9 text-base md:text-sm" value={current} onChange={(e) => set(e.target.value)} placeholder={placeholder} style={{ paddingInlineEnd: current ? 32 : undefined }} />
        {current && (
          <button type="button" onClick={() => set('')} aria-label="پاک کردن جستجو" className="muted" style={{ position: 'absolute', insetInlineEnd: 8, top: '50%', transform: 'translateY(-50%)', border: 0, background: 'none', cursor: 'pointer', display: 'inline-flex' }}>
            <FiX />
          </button>
        )}
      </div>
      {table && current && <span className="muted" style={{ fontSize: 12, whiteSpace: 'nowrap' }}>{fa(table.filtered.length)} از {fa(table.total)}</span>}
    </div>
  )
}

/**
 * Where this page sits, rows per page, and the way to the next. Shown whenever the table
 * has rows, so the page size can be changed even while everything fits on one page.
 */
export function Pager({ table }) {
  const { filtered, page, pages, size, rows } = table
  if (!filtered.length) return null
  return (
    <div className="row-between" style={{ flexWrap: 'wrap', gap: 8, padding: '10px 4px 0', fontSize: 12.5 }}>
      <span className="muted">
        {fa(page * size + 1)}–{fa(page * size + rows.length)} از {fa(filtered.length)}
      </span>
      <div className="row" style={{ gap: 6, alignItems: 'center' }}>
        <select value={size} onChange={(e) => table.setSize(Number(e.target.value))} aria-label="تعداد ردیف در هر صفحه" style={{ fontSize: 12.5, padding: '2px 6px' }}>
          {PAGE_SIZES.map((n) => <option key={n} value={n}>{fa(n)} ردیف</option>)}
        </select>
        <button type="button" className="btn btn-outline btn-sm" disabled={page === 0} onClick={() => table.setPage(0)} aria-label="صفحه اول">«</button>
        <button type="button" className="btn btn-outline btn-sm" disabled={page === 0} onClick={() => table.setPage(page - 1)} aria-label="صفحه قبل"><FiChevronRight /></button>
        <span>صفحه {fa(page + 1)} از {fa(pages)}</span>
        <button type="button" className="btn btn-outline btn-sm" disabled={page >= pages - 1} onClick={() => table.setPage(page + 1)} aria-label="صفحه بعد"><FiChevronLeft /></button>
        <button type="button" className="btn btn-outline btn-sm" disabled={page >= pages - 1} onClick={() => table.setPage(pages - 1)} aria-label="صفحه آخر">»</button>
      </div>
    </div>
  )
}
