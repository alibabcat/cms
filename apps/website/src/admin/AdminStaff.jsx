'use client'

import { useEffect, useState } from 'react'
import { FiPlus, FiTrash2, FiCheck, FiX, FiKey, FiDownload, FiSearch } from 'react-icons/fi'
import { api } from '@/lib/api.js'
import { Pager, TableSearch, useTable } from './TableControls.jsx'
import { Input } from '@/components/ui/input'

// Staff accounts for this panel (AD-15) and the log of who changed what (AD-16).
// Server: routes/staff.js. An editor works on instructors and students as drafts; an
// analyst reads the «الان وقتشه» report. Only the admin publishes and manages accounts.

const ROLES = {
  EDITOR: 'ویراستار محتوا — مدرسین، دانشجویان، ویدئوها و نظرات (پیش‌نویس)',
  ANALYST: 'تحلیلگر — فقط گزارش الان وقتشه و خروجی آن',
}
const ENTITY = { instructor: 'مدرس', student: 'دانشجو', video: 'ویدئو', review: 'نظر', settings: 'تنظیمات', staff: 'همکار', 'panel-user': 'کاربر پنل', analytics: 'گزارش', audit: 'تاریخچه' }
const empty = { username: '', name: '', role: 'EDITOR', password: '' }
const when = (d) => new Date(d).toLocaleString('fa-IR', { dateStyle: 'short', timeStyle: 'short' })

export default function AdminStaff() {
  const [staff, setStaff] = useState(null)
  const [form, setForm] = useState(null)
  const [error, setError] = useState('')
  const [log, setLog] = useState(null)
  const [filter, setFilter] = useState({ entity: '', actor: '', from: '', to: '' })
  const staffTable = useTable(staff, { text: (u) => [u.name, u.username, u.roleLabel] })
  // The server narrows the log by section, person and dates; this searches what it sent.
  const logTable = useTable(log, { text: (r) => [r.actorName, ENTITY[r.entity] || r.entity, r.entityId && `#${r.entityId}`, r.action, r.summary] })

  const loadStaff = () => api.get('/staff').then(setStaff).catch((e) => setError(e.message))
  const query = () => new URLSearchParams(Object.entries(filter).filter(([, v]) => v)).toString()
  const loadLog = () => api.get(`/staff/audit?${query()}`).then(setLog).catch((e) => setError(e.message))
  useEffect(() => {
    loadStaff()
    loadLog()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  async function run(fn) {
    setError('')
    try {
      await fn()
      await Promise.all([loadStaff(), loadLog()])
      return true
    } catch (e) {
      setError(e.message)
      return false
    }
  }

  async function save(e) {
    e.preventDefault()
    const { id, ...body } = form
    const ok = await run(() => (id ? api.put(`/staff/${id}`, { name: body.name, role: body.role, ...(body.password ? { password: body.password } : {}) }) : api.post('/staff', body)))
    if (ok) setForm(null)
  }

  return (
    <>
      <div className="row-between mb-2">
        <h2 style={{ fontSize: 24, fontWeight: 900 }}>همکاران پنل</h2>
        <button className="btn btn-gold btn-sm" onClick={() => setForm({ ...empty })}><FiPlus /> حساب جدید</button>
      </div>
      {error && <div className="alert alert-error">{error}</div>}

      {form && (
        <form onSubmit={save} className="card mb-2" style={{ textAlign: 'right', maxWidth: 640 }}>
          <h3 style={{ marginBottom: 16, fontSize: 17 }}>{form.id ? `ویرایش ${form.username}` : 'حساب جدید'}</h3>
          <div className="field-row">
            <div className="field">
              <label>نام کاربری *</label>
              <Input value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} dir="ltr" disabled={Boolean(form.id)} required placeholder="sara.ahmadi" />
            </div>
            <div className="field">
              <label>نام *</label>
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
            </div>
          </div>
          <div className="field">
            <label>نقش</label>
            <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} className="btn btn-outline btn-sm" style={{ width: '100%' }}>
              {Object.entries(ROLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
          <div className="field">
            <label>{form.id ? 'رمز عبور جدید (خالی = بدون تغییر)' : 'رمز عبور * (حداقل ۱۰ کاراکتر)'}</label>
            <Input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} dir="ltr" autoComplete="new-password" required={!form.id} minLength={10} />
          </div>
          <p className="muted" style={{ fontSize: 12.5, marginBottom: 14 }}>ورود از همان صفحه ورود مدیریت، با این نام کاربری و رمز عبور. محدودیت IP مجاز پنل برای این حساب‌ها هم اعمال می‌شود.</p>
          <div className="row">
            <button className="btn btn-gold"><FiCheck /> ذخیره</button>
            <button type="button" className="btn btn-outline" onClick={() => setForm(null)}><FiX /> انصراف</button>
          </div>
        </form>
      )}

      <TableSearch table={staffTable} placeholder="جستجو در نام، نام کاربری یا نقش" style={{ marginBottom: 12 }} />
      <div className="table-wrap mb-2">
        <table>
          <thead>
            <tr><th>نام</th><th>نام کاربری</th><th>نقش</th><th>ایجاد</th><th>عملیات</th></tr>
          </thead>
          <tbody>
            {staff && staffTable.filtered.length === 0 && (
              <tr><td colSpan={5} className="muted" style={{ textAlign: 'center' }}>{staffTable.q ? 'حسابی با این جستجو نیست.' : 'هنوز حسابی ساخته نشده است؛ ورود مدیر اصلی از فایل .env است.'}</td></tr>
            )}
            {staffTable.rows.map((u) => (
              <tr key={u.id}>
                <td><strong>{u.name}</strong></td>
                <td dir="ltr" style={{ textAlign: 'right' }}>{u.username}</td>
                <td>{u.roleLabel}</td>
                <td>{new Date(u.createdAt).toLocaleDateString('fa-IR')}</td>
                <td>
                  <div className="row">
                    <button className="btn btn-outline btn-sm" onClick={() => setForm({ id: u.id, username: u.username, name: u.name, role: u.role, password: '' })}><FiKey /> ویرایش</button>
                    <button className="btn btn-danger btn-sm" onClick={() => confirm(`دسترسی «${u.name}» به پنل برداشته شود؟`) && run(() => api.del(`/staff/${u.id}`))}><FiTrash2 /> حذف دسترسی</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <Pager table={staffTable} />
      </div>

      <div className="row-between mb-2" style={{ flexWrap: 'wrap', gap: 10, marginTop: 30 }}>
        <h2 style={{ fontSize: 20, fontWeight: 900 }}>تاریخچه فعالیت</h2>
        <a className="btn btn-outline btn-sm" href={`/api/staff/audit/export?${query()}`} download><FiDownload /> خروجی اکسل</a>
      </div>
      <form className="row mb-2" style={{ flexWrap: 'wrap', gap: 8 }} onSubmit={(e) => { e.preventDefault(); loadLog() }}>
        <select value={filter.entity} onChange={(e) => setFilter({ ...filter, entity: e.target.value })} className="btn btn-outline btn-sm" aria-label="بخش">
          <option value="">همه بخش‌ها</option>
          {Object.entries(ENTITY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <Input style={{ width: 160 }} value={filter.actor} onChange={(e) => setFilter({ ...filter, actor: e.target.value })} placeholder="نام کاربر" aria-label="نام کاربر" />
        <Input style={{ width: 150 }} type="date" value={filter.from} onChange={(e) => setFilter({ ...filter, from: e.target.value })} aria-label="از تاریخ" />
        <Input style={{ width: 150 }} type="date" value={filter.to} onChange={(e) => setFilter({ ...filter, to: e.target.value })} aria-label="تا تاریخ" />
        <button className="btn btn-gold btn-sm"><FiSearch /> نمایش</button>
      </form>
      <TableSearch table={logTable} placeholder="جستجو در کاربر، بخش، عملیات یا شرح" style={{ marginBottom: 12 }} />
      <div className="table-wrap">
        <table>
          <thead>
            <tr><th>زمان</th><th>کاربر</th><th>بخش</th><th>عملیات</th><th>شرح</th></tr>
          </thead>
          <tbody>
            {log && logTable.filtered.length === 0 && <tr><td colSpan={5} className="muted" style={{ textAlign: 'center' }}>{logTable.q ? 'موردی با این جستجو نیست.' : 'موردی ثبت نشده است.'}</td></tr>}
            {logTable.rows.map((r) => (
              <tr key={r.id}>
                <td style={{ whiteSpace: 'nowrap', fontSize: 12.5 }}>{when(r.createdAt)}</td>
                <td>{r.actorName}</td>
                <td>{ENTITY[r.entity] || r.entity}{r.entityId ? ` #${r.entityId}` : ''}</td>
                <td dir="ltr" style={{ textAlign: 'right', fontSize: 12.5 }}>{r.action}</td>
                <td style={{ fontSize: 12.5 }}>{r.summary}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <Pager table={logTable} />
      </div>
    </>
  )
}
