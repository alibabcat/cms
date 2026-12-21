'use client'

import { Fragment, useEffect, useState } from 'react'
import { api } from '@/lib/api.js'
import { Pager, TableSearch, useTable } from './TableControls.jsx'
import { FiPlus, FiEdit2, FiTrash2, FiCheck, FiX, FiVideo, FiChevronDown, FiChevronUp, FiDownload, FiAlertTriangle } from 'react-icons/fi'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import MediaField from '@/admin/MediaField.jsx'
import VideoSourcesField from '@/admin/VideoSourcesField.jsx'
import { usePanelRole } from '@/admin/PanelRole.jsx'

// Students whose experience is published as a testimonial, and their videos. A video
// appears on the site only when it AND its student are «منتشر شده»; on an instructor's
// profile only when it is attributed to that instructor. The consent note stays here.
// An editor saves drafts; approving and publishing is an admin's. A video that states a
// financial result is published only with its evidence and a risk note (SV-13).

const STATUS = { DRAFT: 'پیش‌نویس', APPROVED: 'تأیید شده', PUBLISHED: 'منتشر شده' }
const statusBadge = (s) => <span className={`badge${s === 'PUBLISHED' ? '' : ' badge-gold'}`}>{STATUS[s] || s}</span>

const emptyStudent = { name: '', photoUrl: '', showName: false, courseLabel: '', attendedAt: '', consentNote: '', status: 'DRAFT', sortOrder: 0 }
const emptyVideo = { title: '', description: '', videoUrl: '', sources: [], coverUrl: '', durationSec: '', teacherId: '', featured: false, sortOrder: 0, status: 'DRAFT', financialClaim: false, claimEvidence: '', riskNote: '' }

/** An editor sees the status but cannot pick past draft; the server refuses it too. */
function StatusSelect({ value, onChange, canPublish }) {
  if (!canPublish) {
    return (
      <div>
        {statusBadge(value)}
        <small className="muted" style={{ fontSize: 12, display: 'block', marginTop: 4 }}>تأیید و انتشار با مدیر است؛ ویرایش، مورد تأییدشده را به پیش‌نویس برمی‌گرداند.</small>
      </div>
    )
  }
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className="btn btn-outline btn-sm" style={{ width: '100%' }}>
      {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
    </select>
  )
}

export default function AdminStudents() {
  const { canPublish } = usePanelRole()
  const [students, setStudents] = useState(null)
  const [instructors, setInstructors] = useState([])
  const [editing, setEditing] = useState(null)
  const [video, setVideo] = useState(null) // { studentId, ...fields }
  const [open, setOpen] = useState(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const table = useTable(students, { text: (s) => [s.name, s.courseLabel, s.attendedAt, STATUS[s.status], ...s.videos.map((v) => v.title), ...s.videos.map((v) => v.instructor?.name)] })

  async function load() {
    setStudents(await api.get('/students/admin/all'))
  }
  useEffect(() => {
    load().catch((e) => setError(e.message))
    api.get('/instructors/admin/all').then(setInstructors).catch(() => {})
  }, [])

  async function run(fn) {
    setSaving(true)
    setError('')
    try {
      await fn()
      await load()
      return true
    } catch (err) {
      setError(err.message)
      return false
    } finally {
      setSaving(false)
    }
  }

  async function saveStudent(e) {
    e.preventDefault()
    const { id, videos, createdAt, updatedAt, status, ...rest } = editing
    const body = canPublish ? { ...rest, status } : rest
    if (await run(() => (id ? api.put(`/students/${id}`, body) : api.post('/students', body)))) setEditing(null)
  }

  async function saveVideo(e) {
    e.preventDefault()
    const { id, studentId, student, instructor, instructorId: _legacy, createdAt, updatedAt, status, ...rest } = video
    const body = canPublish ? { ...rest, status } : rest
    const ok = await run(() => (id ? api.put(`/students/videos/${id}`, body) : api.post(`/students/${studentId}/videos`, body)))
    if (ok) {
      setOpen(studentId)
      setVideo(null)
    }
  }

  const removeStudent = (s) =>
    confirm(`«${s.name}» و همه ویدئوهایش حذف شوند؟`) && run(() => api.del(`/students/${s.id}`))
  const removeVideo = (v) => confirm('این ویدئو حذف شود؟') && run(() => api.del(`/students/videos/${v.id}`))

  const setS = (k) => (e) => setEditing({ ...editing, [k]: e.target.value })
  const setV = (k) => (e) => setVideo({ ...video, [k]: e.target.value })

  return (
    <>
      <div className="row-between mb-2">
        <h2 style={{ fontSize: 24, fontWeight: 900 }}>دانشجویان و ویدئوهای تجربه</h2>
        <div className="row" style={{ gap: 8 }}>
          {canPublish && (
            <a className="btn btn-outline btn-sm" href="/api/students/admin/export" download>
              <FiDownload /> خروجی اکسل
            </a>
          )}
          <button className="btn btn-gold btn-sm" onClick={() => { setVideo(null); setEditing({ ...emptyStudent }) }}>
            <FiPlus /> دانشجوی جدید
          </button>
        </div>
      </div>
      {error && <div className="alert alert-error">{error}</div>}

      {editing && (
        <form onSubmit={saveStudent} className="card mb-2" style={{ textAlign: 'right' }}>
          <h3 style={{ marginBottom: 18, fontSize: 18 }}>{editing.id ? `ویرایش ${editing.name}` : 'افزودن دانشجو'}</h3>
          <div className="field-row">
            <div className="field">
              <label>نام *</label>
              <Input value={editing.name} onChange={setS('name')} required />
            </div>
            <div className="field">
              <label>وضعیت</label>
              <StatusSelect value={editing.status} canPublish={canPublish} onChange={(v) => setEditing({ ...editing, status: v })} />
            </div>
          </div>
          <div className="field-row">
            <div className="field">
              <label>دوره</label>
              <Input value={editing.courseLabel} onChange={setS('courseLabel')} placeholder="مثلاً: پاندولیسم فراوانی" />
            </div>
            <div className="field">
              <label>زمان شرکت</label>
              <Input value={editing.attendedAt} onChange={setS('attendedAt')} placeholder="مثلاً: پاییز ۱۴۰۴" />
            </div>
          </div>
          <MediaField label="عکس دانشجو" value={editing.photoUrl} onChange={(v) => setEditing({ ...editing, photoUrl: v })} />
          <Label htmlFor="student-show-name" className="row" style={{ gap: 8, fontSize: 14, marginBottom: 14, cursor: 'pointer' }}>
            <Checkbox id="student-show-name" checked={editing.showName} onCheckedChange={(v) => setEditing({ ...editing, showName: v === true })} />
            دانشجو با انتشار نام و عکس خود موافقت کرده است
          </Label>
          <div className="field">
            <label>ثبت رضایت‌نامه (فقط برای مدیر؛ در سایت نمایش داده نمی‌شود)</label>
            <Textarea style={{ minHeight: 60 }} value={editing.consentNote} onChange={setS('consentNote')} placeholder="مثلاً: رضایت‌نامه کتبی، پرونده شماره ...، تاریخ ..." />
          </div>
          <div className="row">
            <button className="btn btn-gold" disabled={saving}><FiCheck /> {saving ? 'در حال ذخیره...' : 'ذخیره'}</button>
            <button type="button" className="btn btn-outline" onClick={() => setEditing(null)}><FiX /> انصراف</button>
          </div>
        </form>
      )}

      {video && (
        <form onSubmit={saveVideo} className="card mb-2" style={{ textAlign: 'right' }}>
          <h3 style={{ marginBottom: 18, fontSize: 18 }}>
            {video.id ? 'ویرایش ویدئو' : 'افزودن ویدئو'} — {students?.find((s) => s.id === video.studentId)?.name}
          </h3>
          <MediaField label="ویدئو *" kind="video" value={video.videoUrl} onChange={(v) => setVideo({ ...video, videoUrl: v })} hint="mp4 یا webm، حداکثر ۱۵۰ مگابایت؛ یا آدرس فایل میزبانی‌شده." />
          <VideoSourcesField value={video.sources} onChange={(sources) => setVideo({ ...video, sources })} />
          <div className="field-row">
            <MediaField label="کاور" value={video.coverUrl} onChange={(v) => setVideo({ ...video, coverUrl: v })} />
            <div className="field">
              <label>مدت (ثانیه)</label>
              <Input type="number" min="0" value={video.durationSec ?? ''} onChange={setV('durationSec')} dir="ltr" />
            </div>
          </div>
          <div className="field-row">
            <div className="field">
              <label>عنوان</label>
              <Input value={video.title} onChange={setV('title')} />
            </div>
            <div className="field">
              <label>مدرس</label>
              <select value={video.teacherId ?? ''} onChange={setV('teacherId')} className="btn btn-outline btn-sm" style={{ width: '100%' }}>
                <option value="">— بدون مدرس —</option>
                {instructors.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
              </select>
              <small className="muted" style={{ fontSize: 12 }}>ویدئو فقط در صفحه همین مدرس نمایش داده می‌شود.</small>
            </div>
          </div>
          <div className="field">
            <label>توضیح</label>
            <Textarea style={{ minHeight: 60 }} value={video.description} onChange={setV('description')} />
          </div>
          <div className="field-row">
            <div className="field">
              <label>وضعیت</label>
              <StatusSelect value={video.status} canPublish={canPublish} onChange={(v) => setVideo({ ...video, status: v })} />
            </div>
            <div className="field">
              <label>ترتیب</label>
              <Input type="number" value={video.sortOrder} onChange={setV('sortOrder')} dir="ltr" />
            </div>
          </div>
          <Label htmlFor="video-featured" className="row" style={{ gap: 8, fontSize: 14, marginBottom: 14, cursor: 'pointer' }}>
            <Checkbox id="video-featured" checked={video.featured} onCheckedChange={(v) => setVideo({ ...video, featured: v === true })} />
            ویدئوی شاخص (اول نمایش داده شود)
          </Label>
          <div className="card" style={{ padding: 12, marginBottom: 14, background: 'var(--bg-2)' }}>
            <Label htmlFor="video-claim" className="row" style={{ gap: 8, fontSize: 14, cursor: 'pointer' }}>
              <Checkbox id="video-claim" checked={video.financialClaim} onCheckedChange={(v) => setVideo({ ...video, financialClaim: v === true })} />
              <span><FiAlertTriangle style={{ verticalAlign: -2, color: 'var(--gold)' }} /> در این ویدئو به نتیجه مالی (سود، درآمد، بازده) اشاره می‌شود</span>
            </Label>
            {video.financialClaim && (
              <>
                <div className="field" style={{ marginTop: 12 }}>
                  <label>مستندات ادعا * (فقط برای مدیر؛ در سایت نمایش داده نمی‌شود)</label>
                  <Textarea style={{ minHeight: 60 }} value={video.claimEvidence} onChange={setV('claimEvidence')} placeholder="مثلاً: صورتحساب کارگزاری، پرونده شماره ...، بررسی‌شده توسط ..." />
                </div>
                <div className="field">
                  <label>توضیح ریسک * (زیر ویدئو در سایت نمایش داده می‌شود)</label>
                  <Textarea style={{ minHeight: 60 }} value={video.riskNote} onChange={setV('riskNote')} placeholder="نتایج این دانشجو به شرایط خود او بستگی دارد؛ معامله در بازار مالی همراه با ریسک است و سودی تضمین نمی‌شود." />
                </div>
              </>
            )}
            <p className="muted" style={{ fontSize: 12.5, marginTop: 8 }}>
              ویدئوی دارای ادعای مالی بدون مستندات و توضیح ریسک منتشر نمی‌شود؛ عنوان و توضیح هیچ ویدئویی نباید سود را تضمین کند.
            </p>
          </div>
          <div className="row">
            <button className="btn btn-gold" disabled={saving}><FiCheck /> {saving ? 'در حال ذخیره...' : 'ذخیره ویدئو'}</button>
            <button type="button" className="btn btn-outline" onClick={() => setVideo(null)}><FiX /> انصراف</button>
          </div>
        </form>
      )}

      <TableSearch table={table} placeholder="جستجو در نام، دوره، ویدئو یا مدرس" style={{ marginBottom: 12 }} />

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>دانشجو</th>
              <th>دوره</th>
              <th>نمایش نام</th>
              <th>ویدئوها</th>
              <th>وضعیت</th>
              <th>عملیات</th>
            </tr>
          </thead>
          <tbody>
            {students && table.filtered.length === 0 && (
              <tr><td colSpan={6} className="muted" style={{ textAlign: 'center' }}>{table.q ? 'دانشجویی با این جستجو نیست.' : 'هنوز دانشجویی ثبت نشده است.'}</td></tr>
            )}
            {table.rows.map((s) => (
              <Fragment key={s.id}>
                <tr>
                  <td><strong>{s.name}</strong></td>
                  <td style={{ fontSize: 12.5 }}>{[s.courseLabel, s.attendedAt].filter(Boolean).join(' — ') || '—'}</td>
                  <td>{s.showName ? 'بله' : 'خیر'}</td>
                  <td>
                    <button className="btn btn-outline btn-sm" onClick={() => setOpen(open === s.id ? null : s.id)}>
                      <FiVideo /> {s.videos.length.toLocaleString('fa-IR')} {open === s.id ? <FiChevronUp /> : <FiChevronDown />}
                    </button>
                  </td>
                  <td>{statusBadge(s.status)}</td>
                  <td>
                    <div className="row">
                      <button className="btn btn-outline btn-sm" onClick={() => { setVideo({ ...emptyVideo, studentId: s.id }); setEditing(null) }}>
                        <FiPlus /> ویدئو
                      </button>
                      <button className="btn btn-outline btn-sm" onClick={() => { setVideo(null); setEditing({ ...emptyStudent, ...s }) }}>
                        <FiEdit2 /> ویرایش
                      </button>
                      {(canPublish || s.status === 'DRAFT') && (
                        <button className="btn btn-danger btn-sm" onClick={() => removeStudent(s)}><FiTrash2 /> حذف</button>
                      )}
                    </div>
                  </td>
                </tr>
                {open === s.id && s.videos.map((v) => (
                  <tr key={`v${v.id}`} style={{ background: 'var(--bg-2)' }}>
                    <td colSpan={2} style={{ paddingInlineStart: 28 }}>
                      <FiVideo /> {v.title || 'بدون عنوان'} {v.featured && <span className="badge badge-gold">شاخص</span>}
                      {v.financialClaim && <span className="badge badge-gold" title="ادعای مالی">ادعای مالی</span>}
                    </td>
                    <td style={{ fontSize: 12.5 }}>{v.instructor?.name || 'بدون مدرس'}</td>
                    <td style={{ fontSize: 12.5 }}>ترتیب {v.sortOrder}</td>
                    <td>{statusBadge(v.status)}</td>
                    <td>
                      <div className="row">
                        <button className="btn btn-outline btn-sm" onClick={() => { setEditing(null); setVideo({ ...emptyVideo, ...v, teacherId: v.teacherId ?? '', durationSec: v.durationSec ?? '' }) }}>
                          <FiEdit2 /> ویرایش
                        </button>
                        {(canPublish || v.status === 'DRAFT') && (
                          <button className="btn btn-danger btn-sm" onClick={() => removeVideo(v)} aria-label="حذف ویدئو"><FiTrash2 /></button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </Fragment>
            ))}
          </tbody>
        </table>
        <Pager table={table} />
      </div>
    </>
  )
}
