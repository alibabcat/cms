'use client'

import { useEffect, useState } from 'react'
import { FiPlus, FiEdit2, FiTrash2, FiCheck, FiX } from 'react-icons/fi'
import { api } from '@/lib/api.js'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { usePanelRole } from '@/admin/PanelRole.jsx'

// A teacher's written reviews (MP-10): entered from real students' feedback, public
// only once an admin publishes them, the name only with the student's consent.

const STATUS = { DRAFT: 'پیش‌نویس', APPROVED: 'تأیید شده', PUBLISHED: 'منتشر شده' }
const empty = { authorName: '', showName: false, courseLabel: '', text: '', status: 'DRAFT', sortOrder: 0 }

export default function InstructorReviews({ instructorId }) {
  const { canPublish } = usePanelRole()
  const [rows, setRows] = useState(null)
  const [editing, setEditing] = useState(null)
  const [error, setError] = useState('')

  const load = () => api.get(`/instructors/${instructorId}/reviews`).then(setRows).catch((e) => setError(e.message))
  useEffect(() => {
    load()
  }, [instructorId]) // eslint-disable-line react-hooks/exhaustive-deps

  async function run(fn) {
    setError('')
    try {
      await fn()
      await load()
      return true
    } catch (e) {
      setError(e.message)
      return false
    }
  }

  async function save() {
    // The status moves only with the publish buttons; an editor's save leaves it to the server.
    const { id, instructorId: _i, teacherId: _t, createdAt, updatedAt, status, ...body } = editing
    if (await run(() => (id ? api.put(`/instructors/reviews/${id}`, body) : api.post(`/instructors/${instructorId}/reviews`, body)))) setEditing(null)
  }

  return (
    <div className="field">
      <label>نظرات متنی دانشجویان</label>
      {error && <div className="alert alert-error">{error}</div>}
      {(rows || []).map((r) => (
        <div key={r.id} className="card row-between" style={{ padding: 10, marginBottom: 6, background: 'var(--bg-2)', gap: 10 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 13.5, lineHeight: 1.8 }}>{r.text}</div>
            <small className="muted">{r.authorName}{r.showName ? '' : ' (نام نمایش داده نمی‌شود)'} · {STATUS[r.status]}</small>
          </div>
          <div className="row" style={{ gap: 6, flexShrink: 0 }}>
            {canPublish && r.status !== 'PUBLISHED' && (
              <button type="button" className="btn btn-gold btn-sm" onClick={() => run(() => api.put(`/instructors/reviews/${r.id}`, { status: 'PUBLISHED' }))}>انتشار</button>
            )}
            {canPublish && r.status === 'PUBLISHED' && (
              <button type="button" className="btn btn-outline btn-sm" onClick={() => run(() => api.put(`/instructors/reviews/${r.id}`, { status: 'DRAFT' }))}>توقف انتشار</button>
            )}
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setEditing({ ...empty, ...r })} aria-label="ویرایش"><FiEdit2 /></button>
            {(canPublish || r.status === 'DRAFT') && (
              <button type="button" className="btn btn-danger btn-sm" aria-label="حذف" onClick={() => confirm('این نظر حذف شود؟') && run(() => api.del(`/instructors/reviews/${r.id}`))}><FiTrash2 /></button>
            )}
          </div>
        </div>
      ))}
      {editing ? (
        <div className="card" style={{ padding: 12, background: 'var(--bg-2)' }}>
          <div className="field-row">
            <div className="field">
              <label>نام دانشجو *</label>
              <Input value={editing.authorName} onChange={(e) => setEditing({ ...editing, authorName: e.target.value })} />
            </div>
            <div className="field">
              <label>دوره</label>
              <Input value={editing.courseLabel} onChange={(e) => setEditing({ ...editing, courseLabel: e.target.value })} />
            </div>
          </div>
          <div className="field">
            <label>متن نظر *</label>
            <Textarea style={{ minHeight: 80 }} value={editing.text} onChange={(e) => setEditing({ ...editing, text: e.target.value })} />
          </div>
          <Label className="row" style={{ gap: 8, fontSize: 13.5, marginBottom: 12, cursor: 'pointer' }}>
            <Checkbox checked={editing.showName} onCheckedChange={(v) => setEditing({ ...editing, showName: v === true })} />
            دانشجو با نمایش نامش موافقت کرده است
          </Label>
          <div className="row">
            <button type="button" className="btn btn-gold btn-sm" onClick={save}><FiCheck /> ذخیره نظر</button>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setEditing(null)}><FiX /> انصراف</button>
          </div>
          {!canPublish && <small className="muted" style={{ fontSize: 12 }}>نظر به‌صورت پیش‌نویس ذخیره می‌شود و پس از تأیید مدیر منتشر می‌شود.</small>}
        </div>
      ) : (
        <button type="button" className="btn btn-outline btn-sm" onClick={() => setEditing({ ...empty })}><FiPlus /> افزودن نظر</button>
      )}
    </div>
  )
}
