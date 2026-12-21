'use client'

import { useEffect, useState } from 'react'
import { api } from '@/lib/api.js'
import { Pager, TableSearch, useTable } from './TableControls.jsx'
import { FiExternalLink, FiMessageSquare, FiX } from 'react-icons/fi'
import InstructorReviews from '@/admin/InstructorReviews.jsx'

// «الان وقتشه»: teachers and the mentor now live in the ERP (کاتالوگ › مدیریت مدرسین):
// profile, pictures, which courses they teach, each course's class and capacity. This
// screen shows them as the site sees them, with each course's seats, and keeps what is
// still this site's own: the written reviews (student videos are under «دانشجویان»).

const TYPES = { TEACHER: 'مدرس', MENTOR: 'منتور' }
const fa = (n) => Number(n || 0).toLocaleString('fa-IR')

function Seats({ seats }) {
  if (!seats) return null
  if (seats.full) return <span className="badge" style={{ background: 'var(--danger, #e5484d)', color: '#fff' }}>تکمیل ({fa(seats.capacity)})</span>
  if (seats.closed) return <span className="badge">ثبت‌نام بسته ({fa(seats.taken)} ثبت)</span>
  return <span className="badge badge-gold">{fa(seats.remaining)} از {fa(seats.capacity)} خالی</span>
}

export default function AdminInstructors() {
  const [rows, setRows] = useState(null)
  const [filter, setFilter] = useState('all')
  const [error, setError] = useState('')
  const [reviewing, setReviewing] = useState(null)

  useEffect(() => {
    api.get('/instructors/admin/all').then(setRows).catch((e) => setError(e.message))
  }, [])

  const byType = (rows || []).filter((r) => filter === 'all' || r.type === filter)
  const table = useTable(byType, { resetKey: filter, text: (r) => [r.name, r.title, r.slug, TYPES[r.type], ...(r.courses || []).map((c) => c.name)] })

  return (
    <>
      <div className="row-between mb-2" style={{ flexWrap: 'wrap', gap: 10 }}>
        <h2 style={{ fontSize: 24, fontWeight: 900 }}>مدرسین و منتورها</h2>
        <select value={filter} onChange={(e) => setFilter(e.target.value)} className="btn btn-outline btn-sm" aria-label="فیلتر نوع">
          <option value="all">همه</option>
          <option value="TEACHER">مدرسین</option>
          <option value="MENTOR">منتورها</option>
        </select>
      </div>

      <div className="alert mb-2" style={{ textAlign: 'right' }}>
        اطلاعات مدرسین، دوره‌هایی که تدریس می‌کنند و ظرفیت هر کلاس در ERP (کاتالوگ › مدیریت مدرسین، و دکمه «مدرسین» هر محصول آموزشی) ویرایش می‌شود.
        تغییرات حداکثر یک دقیقه بعد در سایت دیده می‌شوند. نظرات متنی همین‌جا و ویدئوهای دانشجویان در بخش «دانشجویان» مدیریت می‌شوند.
      </div>
      {error && <div className="alert alert-error">{error}</div>}

      {reviewing && (
        <div className="card mb-2" style={{ textAlign: 'right' }}>
          <div className="row-between" style={{ marginBottom: 12 }}>
            <h3 style={{ fontSize: 18 }}>نظرات «{reviewing.name}»</h3>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setReviewing(null)}><FiX /> بستن</button>
          </div>
          <InstructorReviews instructorId={reviewing.id} />
        </div>
      )}

      <TableSearch table={table} placeholder="جستجو در نام، عنوان یا دوره" style={{ marginBottom: 12 }} />

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>تصویر</th>
              <th>نام</th>
              <th>نوع</th>
              <th>دوره‌ها و ظرفیت</th>
              <th>ویدئوی دانشجو</th>
              <th>نظرات</th>
              <th>عملیات</th>
            </tr>
          </thead>
          <tbody>
            {rows && table.filtered.length === 0 && (
              <tr><td colSpan={7} className="muted" style={{ textAlign: 'center' }}>{table.q ? 'مدرسی با این جستجو نیست.' : 'هنوز مدرس فعالی در ERP ثبت نشده است.'}</td></tr>
            )}
            {table.rows.map((r) => (
              <tr key={r.id}>
                <td style={{ width: 56 }}>
                  {r.portraitUrl ? (
                    <img src={r.portraitUrl} alt="" style={{ width: 40, height: 52, borderRadius: 6, objectFit: 'cover' }} />
                  ) : (
                    <div style={{ width: 40, height: 52, borderRadius: 6, background: 'var(--bg-2)' }} />
                  )}
                </td>
                <td>
                  <strong>{r.name}</strong>
                  <div className="muted" style={{ fontSize: 12 }}>{r.title}</div>
                </td>
                <td>{r.type === 'MENTOR' ? <span className="badge badge-gold">{TYPES.MENTOR}</span> : <span className="badge">{TYPES.TEACHER}</span>}</td>
                <td style={{ fontSize: 12.5 }}>
                  {(r.courses || []).length === 0 ? '—' : (
                    <div style={{ display: 'grid', gap: 4 }}>
                      {r.courses.map((c) => (
                        <div key={c.productId} className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                          <span>{c.name}</span>
                          <Seats seats={c.seats} />
                        </div>
                      ))}
                    </div>
                  )}
                </td>
                <td>{fa(r._count?.videos)}</td>
                <td>{fa(r._count?.reviews)}</td>
                <td>
                  <div className="row">
                    <button className="btn btn-outline btn-sm" onClick={() => setReviewing(r)}>
                      <FiMessageSquare /> نظرات
                    </button>
                    <a className="btn btn-outline btn-sm" href={`/instructors/${r.slug}`} target="_blank" rel="noreferrer">
                      <FiExternalLink /> صفحه
                    </a>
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
