'use client'

import { FiPlus, FiTrash2, FiArrowUp } from 'react-icons/fi'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

/** A list of questions and answers ([{ q, a }]), edited in place. Rows missing either are dropped on save. */
export default function FaqField({ label = 'پرسش‌های متداول', value, onChange, hint }) {
  const rows = Array.isArray(value) ? value : []
  const update = (i, patch) => onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  const remove = (i) => onChange(rows.filter((_, j) => j !== i))
  const up = (i) => {
    if (i === 0) return
    const next = [...rows]
    ;[next[i - 1], next[i]] = [next[i], next[i - 1]]
    onChange(next)
  }
  return (
    <div className="field">
      <label>{label}</label>
      {hint && <small className="muted" style={{ fontSize: 12, display: 'block', marginBottom: 8 }}>{hint}</small>}
      {rows.map((r, i) => (
        <div key={i} className="card" style={{ padding: 12, marginBottom: 8, background: 'var(--bg-2)' }}>
          <div className="row" style={{ gap: 8, marginBottom: 8 }}>
            <Input value={r.q || ''} onChange={(e) => update(i, { q: e.target.value })} placeholder="پرسش" aria-label={`پرسش ${i + 1}`} />
            <button type="button" className="btn btn-outline btn-sm" onClick={() => up(i)} aria-label="بالاتر" disabled={i === 0}><FiArrowUp /></button>
            <button type="button" className="btn btn-danger btn-sm" onClick={() => remove(i)} aria-label="حذف"><FiTrash2 /></button>
          </div>
          <Textarea style={{ minHeight: 60 }} value={r.a || ''} onChange={(e) => update(i, { a: e.target.value })} placeholder="پاسخ تأییدشده" aria-label={`پاسخ ${i + 1}`} />
        </div>
      ))}
      <button type="button" className="btn btn-outline btn-sm" onClick={() => onChange([...rows, { q: '', a: '' }])}>
        <FiPlus /> افزودن پرسش
      </button>
    </div>
  )
}
