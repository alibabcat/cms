'use client'

import { useEffect, useState } from 'react'
import { FiPlus, FiTrash2, FiEdit2, FiCheck, FiX, FiExternalLink } from 'react-icons/fi'
import { DateObject } from 'react-multi-date-picker'
import persian from 'react-date-object/calendars/persian'
import persian_fa from 'react-date-object/locales/persian_fa'
import { api } from '@/lib/api.js'
import { tehranToIso, isoToTehran, formatFa } from '@/lib/schedule.js'
import { Pager, TableSearch, useTable } from './TableControls.jsx'
import MediaField from './MediaField.jsx'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { JalaliDateInput } from '@/components/ui/jalali-date-input'

const empty = {
  title: '',
  description: '',
  startDate: '',
  startTime: '20:00',
  endDate: '',
  endTime: '',
  linkUrl: '',
  linkLabel: '',
  imageUrl: '',
  published: true,
}

// The calendar may pick any day up to five years ahead (its default stops at today).
const maxDate = new DateObject({ calendar: persian, locale: persian_fa }).add(5, 'years')
const thisYear = new DateObject({ calendar: persian, locale: persian_fa }).year

function toForm(e) {
  const start = isoToTehran(e.startsAt)
  const end = isoToTehran(e.endsAt)
  return {
    id: e.id,
    title: e.title,
    description: e.description || '',
    startDate: start.date,
    startTime: start.time,
    endDate: end.date,
    endTime: end.time,
    linkUrl: e.linkUrl || '',
    linkLabel: e.linkLabel || '',
    imageUrl: e.imageUrl || '',
    published: e.published,
  }
}

// `liveUntil` comes from the server (its default length when no end is set).
function statusOf(e, now = Date.now()) {
  const start = Date.parse(e.startsAt)
  const end = Date.parse(e.liveUntil || e.endsAt || e.startsAt)
  if (!e.published) return <span className="badge badge-fail">پیش‌نویس</span>
  if (now < start) return <span className="badge">پیش‌رو</span>
  if (now < end) return <span className="badge badge-gold">در حال برگزاری</span>
  return <span className="badge" style={{ opacity: 0.6 }}>برگزار شده</span>
}

export default function AdminSchedule() {
  const [events, setEvents] = useState([])
  const [editing, setEditing] = useState(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  // Moves the status badges on as events start and end while the page is open.
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(id)
  }, [])
  const table = useTable(events, { text: (e) => [e.title, e.description, e.linkUrl] })

  function load() {
    api.get('/schedule/admin/all').then(setEvents).catch((e) => setError(e.message))
  }

  useEffect(() => {
    load()
  }, [])

  const set = (patch) => setEditing((f) => ({ ...f, ...patch }))

  async function save(e) {
    e.preventDefault()
    setError('')
    const startsAt = tehranToIso(editing.startDate, editing.startTime)
    if (!startsAt) return setError('تاریخ و ساعت شروع را کامل وارد کنید')
    const hasEnd = editing.endDate || editing.endTime
    const endsAt = hasEnd ? tehranToIso(editing.endDate || editing.startDate, editing.endTime) : null
    if (hasEnd && !endsAt) return setError('ساعت پایان را کامل وارد کنید')

    const body = {
      title: editing.title,
      description: editing.description,
      startsAt,
      endsAt,
      linkUrl: editing.linkUrl,
      linkLabel: editing.linkLabel,
      imageUrl: editing.imageUrl,
      published: editing.published,
    }
    setSaving(true)
    try {
      if (editing.id) await api.put(`/schedule/${editing.id}`, body)
      else await api.post('/schedule', body)
      setEditing(null)
      load()
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  async function remove(id) {
    if (!confirm('آیا از حذف این رویداد اطمینان دارید؟')) return
    try {
      await api.del(`/schedule/${id}`)
      load()
    } catch (err) {
      setError(err.message)
    }
  }

  return (
    <>
      <div className="row-between mb-2">
        <div>
          <h2 style={{ fontSize: 24, fontWeight: 900 }}>رویدادهای پیش‌رو</h2>
          <p className="muted" style={{ fontSize: 13, marginTop: 4 }}>
            در صفحهٔ <a href="/events" target="_blank" rel="noreferrer">/events</a> و نوار صفحهٔ اصلی با شمارش معکوس نمایش داده می‌شوند.
          </p>
        </div>
        <button className="btn btn-gold btn-sm" onClick={() => setEditing({ ...empty })}>
          <FiPlus /> رویداد جدید
        </button>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {editing && (
        <form onSubmit={save} className="card mb-2" style={{ textAlign: 'right' }}>
          <h3 style={{ marginBottom: 18, fontSize: 17, color: 'var(--gold)' }}>
            {editing.id ? 'ویرایش رویداد' : 'رویداد جدید'}
          </h3>

          <div className="field">
            <label>عنوان *</label>
            <Input value={editing.title} onChange={(e) => set({ title: e.target.value })} placeholder="مثلا: لایو تحلیل هفتگی بازار" required />
          </div>

          <div className="field-row">
            <div className="field">
              <label>تاریخ شروع *</label>
              <JalaliDateInput value={editing.startDate} onChange={(v) => set({ startDate: v })} maxDate={maxDate} startYear={thisYear} placeholder="۱۴۰۵/۱۰/۰۵" required />
            </div>
            <div className="field">
              <label>ساعت شروع (به وقت تهران) *</label>
              <Input type="time" dir="ltr" value={editing.startTime} onChange={(e) => set({ startTime: e.target.value })} required />
            </div>
          </div>

          <div className="field-row">
            <div className="field">
              <label>تاریخ پایان (اختیاری، پیش‌فرض همان روز)</label>
              <JalaliDateInput value={editing.endDate} onChange={(v) => set({ endDate: v })} maxDate={maxDate} startYear={thisYear} placeholder="همان روز" />
            </div>
            <div className="field">
              <label>ساعت پایان (اختیاری، پیش‌فرض ۳ ساعت بعد از شروع)</label>
              <Input type="time" dir="ltr" value={editing.endTime} onChange={(e) => set({ endTime: e.target.value })} />
            </div>
          </div>

          <div className="field-row">
            <div className="field">
              <label>لینک رویداد</label>
              <Input dir="ltr" value={editing.linkUrl} onChange={(e) => set({ linkUrl: e.target.value })} placeholder="https://instagram.com/... یا /courses" />
            </div>
            <div className="field">
              <label>متن دکمه</label>
              <Input value={editing.linkLabel} onChange={(e) => set({ linkLabel: e.target.value })} placeholder="ورود به رویداد" />
            </div>
          </div>

          <div className="field">
            <label>توضیحات</label>
            <Textarea rows={4} value={editing.description} onChange={(e) => set({ description: e.target.value })} placeholder="دربارهٔ رویداد، موضوع، مهمان و..." />
          </div>

          <MediaField label="تصویر (اختیاری)" value={editing.imageUrl} onChange={(v) => set({ imageUrl: v })} />

          <div className="row" style={{ gap: 20, margin: '16px 0 20px' }}>
            <Label htmlFor="schedule-published" className="row" style={{ gap: 8, fontSize: 14, cursor: 'pointer' }}>
              <Checkbox id="schedule-published" checked={editing.published} onCheckedChange={(v) => set({ published: v === true })} />
              در سایت نمایش داده شود
            </Label>
          </div>

          <div className="row">
            <button className="btn btn-gold" disabled={saving}>
              <FiCheck /> {saving ? 'در حال ذخیره...' : 'ذخیره رویداد'}
            </button>
            <button type="button" className="btn btn-outline" onClick={() => setEditing(null)}>
              <FiX /> انصراف
            </button>
          </div>
        </form>
      )}

      <TableSearch table={table} placeholder="جستجوی رویداد" style={{ marginBottom: 12 }} />

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>عنوان</th>
              <th>زمان شروع</th>
              <th>لینک</th>
              <th>وضعیت</th>
              <th>عملیات</th>
            </tr>
          </thead>
          <tbody>
            {table.rows.map((e) => (
              <tr key={e.id}>
                <td><strong>{e.title}</strong></td>
                <td>{formatFa(e.startsAt)}</td>
                <td>
                  {e.linkUrl ? (
                    <a href={e.linkUrl} target="_blank" rel="noreferrer" dir="ltr" className="row" style={{ gap: 4 }}>
                      <FiExternalLink /> {e.linkUrl.replace(/^https?:\/\//, '').slice(0, 32)}
                    </a>
                  ) : (
                    <span className="muted">—</span>
                  )}
                </td>
                <td>{statusOf(e, now)}</td>
                <td>
                  <div className="row" style={{ gap: 6 }}>
                    <button onClick={() => setEditing(toForm(e))} className="btn btn-outline btn-sm">
                      <FiEdit2 /> ویرایش
                    </button>
                    <button onClick={() => remove(e.id)} className="btn btn-danger btn-sm">
                      <FiTrash2 /> حذف
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {table.filtered.length === 0 && (
              <tr>
                <td colSpan={5} style={{ textAlign: 'center', color: 'var(--muted)', padding: 30 }}>
                  {table.q ? 'رویدادی با این جستجو نیست.' : 'هنوز رویدادی ثبت نشده است.'}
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
