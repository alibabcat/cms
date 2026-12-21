'use client'

import { useEffect, useState } from 'react'
import { api, toman } from '@/lib/api.js'
import { Pager, TableSearch, useTable } from './TableControls.jsx'
import { FiPlus, FiTrash2, FiTag, FiCheck, FiX } from 'react-icons/fi'
import { Input } from '@/components/ui/input'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'

const empty = {
  code: '',
  percent: '',
  amount: '',
  maxUses: '',
  expiresAt: '',
  active: true,
}

export default function AdminCoupons() {
  const [coupons, setCoupons] = useState([])
  const [editing, setEditing] = useState(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const table = useTable(coupons, { text: (c) => [c.code, c.percent ? `${c.percent}` : c.amount, c.active ? 'فعال' : 'غیرفعال'] })

  async function load() {
    api.get('/coupons/admin/all').then(setCoupons).catch((e) => setError(e.message))
  }

  useEffect(() => {
    load()
  }, [])

  async function save(e) {
    e.preventDefault()
    setSaving(true)
    setError('')
    try {
      if (editing.id) await api.put(`/coupons/${editing.id}`, editing)
      else await api.post('/coupons', editing)
      setEditing(null)
      load()
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  async function remove(id) {
    if (!confirm('آیا از حذف این کد تخفیف اطمینان دارید؟')) return
    await api.del(`/coupons/${id}`)
    load()
  }

  return (
    <>
      <div className="row-between mb-2">
        <h2 style={{ fontSize: 24, fontWeight: 900 }}>مدیریت کدهای تخفیف</h2>
        <button className="btn btn-gold btn-sm" onClick={() => setEditing({ ...empty })}>
          <FiPlus /> کد تخفیف جدید
        </button>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {editing && (
        <form onSubmit={save} className="card mb-2" style={{ textAlign: 'right' }}>
          <h3 style={{ marginBottom: 18, fontSize: 17, color: 'var(--gold)' }}>
            {editing.id ? 'ویرایش کد تخفیف' : 'ایجاد کد تخفیف جدید'}
          </h3>

          <div className="field-row">
            <div className="field">
              <label>کد تخفیف (لاتین) *</label>
              <Input
                value={editing.code}
                onChange={(e) => setEditing({ ...editing, code: e.target.value.toUpperCase() })}
                placeholder="مثلا: KIAVOSH20"
                required
                style={{ textTransform: 'uppercase', fontFamily: 'monospace' }}
              />
            </div>
            <div className="field">
              <label>حداکثر دفعات استفاده (اختیاری)</label>
              <Input
                type="number"
                value={editing.maxUses || ''}
                onChange={(e) => setEditing({ ...editing, maxUses: e.target.value })}
                placeholder="مثلا: 100"
                min="1"
              />
            </div>
          </div>

          <div className="field-row">
            <div className="field">
              <label>درصد تخفیف (مثلا: 20 برای ۲۰٪)</label>
              <Input
                type="number"
                value={editing.percent || ''}
                onChange={(e) => setEditing({ ...editing, percent: e.target.value, amount: '' })}
                placeholder="20"
                min="1"
                max="100"
              />
            </div>
            <div className="field">
              <label>یا مبلغ ثابت تخفیف به تومان</label>
              <Input
                type="number"
                value={editing.amount || ''}
                onChange={(e) => setEditing({ ...editing, amount: e.target.value, percent: '' })}
                placeholder="500000"
                min="1000"
              />
            </div>
          </div>

          <div className="row" style={{ gap: 20, marginBottom: 20 }}>
            <Label htmlFor="coupon-active" className="row" style={{ gap: 8, fontSize: 14, cursor: 'pointer' }}>
              <Checkbox
                id="coupon-active"
                checked={editing.active}
                onCheckedChange={(v) => setEditing({ ...editing, active: v === true })}
              />
              کد تخفیف فعال است
            </Label>
          </div>

          <div className="row">
            <button className="btn btn-gold" disabled={saving}>
              <FiCheck /> {saving ? 'در حال ذخیره...' : 'ذخیره کد تخفیف'}
            </button>
            <button type="button" className="btn btn-outline" onClick={() => setEditing(null)}>
              <FiX /> انصراف
            </button>
          </div>
        </form>
      )}

      <TableSearch table={table} placeholder="جستجوی کد تخفیف" style={{ marginBottom: 12 }} />

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>کد تخفیف</th>
              <th>میزان تخفیف</th>
              <th>تعداد استفاده</th>
              <th>سقف استفاده</th>
              <th>وضعیت</th>
              <th>عملیات</th>
            </tr>
          </thead>
          <tbody>
            {table.rows.map((c) => (
              <tr key={c.id}>
                <td>
                  <strong dir="ltr" style={{ fontFamily: 'monospace', color: 'var(--gold)' }}>
                    {c.code}
                  </strong>
                </td>
                <td>
                  {c.percent ? `${c.percent}٪ درصد` : `${toman(c.amount)} تومان`}
                </td>
                <td>{c.usedCount} بار</td>
                <td>{c.maxUses ? `${c.maxUses} بار` : 'نامحدود'}</td>
                <td>
                  {c.active ? (
                    <span className="badge">فعال</span>
                  ) : (
                    <span className="badge badge-fail">غیرفعال</span>
                  )}
                </td>
                <td>
                  <button onClick={() => remove(c.id)} className="btn btn-danger btn-sm">
                    <FiTrash2 /> حذف
                  </button>
                </td>
              </tr>
            ))}
            {table.filtered.length === 0 && (
              <tr>
                <td colSpan={6} style={{ textAlign: 'center', color: 'var(--muted)', padding: 30 }}>
                  {table.q ? 'کدی با این جستجو نیست.' : 'هنوز کد تخفیفی ایجاد نشده است.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
        <Pager table={table} />
      </div>
    </>
  )
}
