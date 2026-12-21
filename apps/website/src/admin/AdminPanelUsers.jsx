'use client'

import { useEffect, useState } from 'react'
import { FiPlus, FiTrash2, FiCheck, FiX, FiEdit2, FiSearch } from 'react-icons/fi'
import { api } from '@/lib/api.js'
import { Pager, TableSearch, useTable } from './TableControls.jsx'
import { Input } from '@/components/ui/input'

// «کاربران پنل»: people picked from the KiaWosch SSO and given chosen sections of this
// panel, one checkbox each. Server: routes/panel-users.js. They sign in with «ورود با
// حساب کیاوش» on /admin/login; a change here applies on their next request.

/** Debounced SSO search (server /users/admin/sso-search). */
function useSsoSearch(q) {
  const [accounts, setAccounts] = useState(null)
  const [searching, setSearching] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    const term = q.trim()
    setError('')
    if (term.length < 3) {
      setAccounts(null)
      return
    }
    let live = true
    setSearching(true)
    const t = setTimeout(() => {
      api
        .get(`/users/admin/sso-search?q=${encodeURIComponent(term)}`)
        .then((res) => live && setAccounts(res.accounts))
        .catch((e) => live && setError(e.message))
        .finally(() => live && setSearching(false))
    }, 350)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [q])
  return { accounts, searching, error }
}

function PermissionBoxes({ catalogue, value, onChange }) {
  const toggle = (key) => onChange(value.includes(key) ? value.filter((k) => k !== key) : [...value, key])
  return (
    <div>
      <div className="row-between" style={{ marginBottom: 8 }}>
        <label style={{ fontWeight: 700 }}>دسترسی‌ها</label>
        <div className="row" style={{ gap: 6 }}>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => onChange(catalogue.map((p) => p.key))}>همه</button>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => onChange([])}>هیچ‌کدام</button>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 8 }}>
        {catalogue.map((p) => (
          <label key={p.key} className="card" style={{ padding: '8px 12px', display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13.5 }}>
            <input type="checkbox" checked={value.includes(p.key)} onChange={() => toggle(p.key)} />
            {p.label}
          </label>
        ))}
      </div>
    </div>
  )
}

function SsoPicker({ picked, onPick, takenIds }) {
  const [q, setQ] = useState('')
  const { accounts, searching, error } = useSsoSearch(q)
  if (picked) {
    return (
      <div className="card" style={{ padding: '10px 12px', display: 'flex', alignItems: 'center', gap: 10 }}>
        <div style={{ flex: 1 }}>
          <strong>{picked.name || '—'}</strong>
          <div className="muted" style={{ fontSize: 12 }} dir="ltr">{[picked.phone, picked.nationalId, picked.email].filter(Boolean).join(' · ')}</div>
        </div>
        <button type="button" className="btn btn-outline btn-sm" onClick={() => onPick(null)}>تغییر</button>
      </div>
    )
  }
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <div className="row" style={{ gap: 6, alignItems: 'center' }}>
        <FiSearch className="muted" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="جستجو در SSO: نام، موبایل یا کد ملی" autoFocus />
      </div>
      {searching && <div className="muted" style={{ fontSize: 12.5 }}>در حال جستجو در SSO...</div>}
      {error && <div className="alert alert-error" style={{ margin: 0 }}>{error}</div>}
      {!searching && accounts && accounts.length === 0 && <div className="muted" style={{ fontSize: 12.5 }}>کسی با این مشخصات در SSO نیست.</div>}
      {!searching &&
        accounts?.map((a) => {
          const already = a.linkedTo && takenIds.has(a.linkedTo.id)
          return (
            <div key={a.sub} className="card" style={{ padding: '10px 12px', display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <strong>{a.name}</strong>
                <div className="muted" style={{ fontSize: 12 }} dir="ltr">{[a.phone, a.nationalId, a.email].filter(Boolean).join(' · ') || '—'}</div>
                {already && <div style={{ fontSize: 11.5, color: 'var(--gold)' }}>از قبل کاربر پنل است</div>}
              </div>
              <button type="button" className="btn btn-outline btn-sm" disabled={already} onClick={() => onPick(a)}>انتخاب</button>
            </div>
          )
        })}
    </div>
  )
}

export default function AdminPanelUsers() {
  const [data, setData] = useState(null)
  const [form, setForm] = useState(null) // { id?, person?, permissions }
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const load = () => api.get('/panel-users').then(setData).catch((e) => setError(e.message))
  useEffect(() => {
    load()
  }, [])

  const catalogue = data?.permissions || []
  const labelOf = (key) => catalogue.find((p) => p.key === key)?.label || key
  const table = useTable(data?.users, { text: (u) => [u.name, u.phone, ...u.permissions.map(labelOf)] })

  async function save(e) {
    e.preventDefault()
    setError('')
    if (!form.id && !form.person) return setError('شخص را از SSO انتخاب کنید')
    if (!form.permissions.length) return setError('دست‌کم یک دسترسی را انتخاب کنید')
    setSaving(true)
    try {
      if (form.id) await api.put(`/panel-users/${form.id}`, { permissions: form.permissions })
      else await api.post('/panel-users', { sub: form.person.sub, permissions: form.permissions })
      setForm(null)
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  async function remove(u) {
    if (!confirm(`دسترسی «${u.name || u.phone || `#${u.id}`}» به پنل برداشته شود؟`)) return
    setError('')
    try {
      await api.del(`/panel-users/${u.id}`)
      await load()
    } catch (err) {
      setError(err.message)
    }
  }

  return (
    <>
      <div className="row-between mb-2">
        <h2 style={{ fontSize: 24, fontWeight: 900 }}>کاربران پنل</h2>
        <button className="btn btn-gold btn-sm" onClick={() => setForm({ person: null, permissions: [] })}><FiPlus /> افزودن از SSO</button>
      </div>
      <p className="muted" style={{ fontSize: 13, marginBottom: 16, lineHeight: 1.9 }}>
        هر شخصی که در سامانه هویت کیاوش (SSO) حساب دارد را می‌توانید اضافه کنید و مشخص کنید به کدام بخش‌های پنل دسترسی داشته باشد.
        ورود این افراد از صفحه ورود مدیریت با «ورود با حساب کیاوش» است و محدودیت IP مجاز پنل برای آن‌ها هم اعمال می‌شود.
      </p>
      {error && <div className="alert alert-error">{error}</div>}

      {form && (
        <form onSubmit={save} className="card mb-2" style={{ textAlign: 'right', display: 'grid', gap: 16 }}>
          <h3 style={{ fontSize: 17 }}>{form.id ? `دسترسی‌های ${form.name || form.phone || `#${form.id}`}` : 'افزودن کاربر پنل'}</h3>
          {!form.id && (
            <SsoPicker
              picked={form.person}
              onPick={(person) => setForm({ ...form, person })}
              takenIds={new Set((data?.users || []).map((u) => u.id))}
            />
          )}
          <PermissionBoxes catalogue={catalogue} value={form.permissions} onChange={(permissions) => setForm({ ...form, permissions })} />
          <div className="row">
            <button className="btn btn-gold" disabled={saving}><FiCheck /> {saving ? 'در حال ذخیره...' : 'ذخیره'}</button>
            <button type="button" className="btn btn-outline" onClick={() => setForm(null)}><FiX /> انصراف</button>
          </div>
        </form>
      )}

      <TableSearch table={table} placeholder="جستجو در نام، موبایل یا دسترسی" style={{ marginBottom: 12 }} />

      <div className="table-wrap">
        <table>
          <thead>
            <tr><th>نام</th><th>موبایل</th><th>دسترسی‌ها</th><th>عضویت</th><th>عملیات</th></tr>
          </thead>
          <tbody>
            {!data && !error && <tr><td colSpan={5} className="muted" style={{ textAlign: 'center' }}>در حال بارگذاری...</td></tr>}
            {data && table.filtered.length === 0 && (
              <tr><td colSpan={5} className="muted" style={{ textAlign: 'center' }}>{table.q ? 'کاربری با این جستجو نیست.' : 'هنوز کاربر پنلی اضافه نشده است.'}</td></tr>
            )}
            {table.rows.map((u) => (
              <tr key={u.id}>
                <td><strong>{u.name || '—'}</strong></td>
                <td dir="ltr" style={{ textAlign: 'right' }}>{u.phone || '—'}</td>
                <td>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                    {u.permissions.map((k) => (
                      <span key={k} className="badge" style={{ fontSize: 11.5 }}>{labelOf(k)}</span>
                    ))}
                  </div>
                </td>
                <td>{new Date(u.createdAt).toLocaleDateString('fa-IR')}</td>
                <td>
                  <div className="row">
                    <button className="btn btn-outline btn-sm" onClick={() => setForm({ id: u.id, name: u.name, phone: u.phone, permissions: u.permissions })}><FiEdit2 /> دسترسی‌ها</button>
                    <button className="btn btn-danger btn-sm" onClick={() => remove(u)}><FiTrash2 /> حذف دسترسی</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <Pager table={table} />
      </div>
    </>
  )
}
