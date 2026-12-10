'use client'

import { useEffect, useMemo, useState } from 'react'
import { api } from '@/lib/api.js'
import { FiPlus, FiEdit2, FiTrash2, FiCheck, FiX, FiExternalLink, FiEye, FiDownload, FiSend, FiCheckCircle, FiPause } from 'react-icons/fi'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import MediaField from '@/admin/MediaField.jsx'
import VideoSourcesField from '@/admin/VideoSourcesField.jsx'
import { TeachingSamplesField, GalleryField } from '@/admin/InstructorMediaLists.jsx'
import FaqField from '@/admin/FaqField.jsx'
import InstructorReviews from '@/admin/InstructorReviews.jsx'
import { usePanelRole } from '@/admin/PanelRole.jsx'

// «الان وقتشه»: teachers (the instructors a student picks between) and the mentor who
// supervises the course. Stored on the server (routes/instructors.js), shown on the
// course pages they are linked to and at /instructors/<slug>.
//
// Publishing has three steps (AD-13): an editor or admin saves a draft, an admin
// approves it, then publishes it. «پیش‌نمایش» opens the page as it will look, published
// or not (AD-12). Changing an approved draft sends it back for approval.

const STATUS = { DRAFT: 'پیش‌نویس', APPROVED: 'تأیید شده', PUBLISHED: 'منتشر شده' }

const TYPES = { TEACHER: 'مدرس', MENTOR: 'مدرس ناظر (منتور)' }
const MODES = { '': '—', in_person: 'حضوری', online: 'آنلاین', hybrid: 'حضوری و آنلاین' }
const SUMMARY_MAX_WORDS = 100

const empty = {
  type: 'TEACHER',
  slug: '',
  name: '',
  title: '',
  summary: '',
  bio: '',
  journey: '',
  teachingStyle: '',
  marketExperience: '',
  teachingExperience: '',
  styleTraits: '',
  education: '',
  achievements: '',
  portraitUrl: '',
  cutoutUrl: '',
  introVideoUrl: '',
  introVideoCover: '',
  introVideoCaptions: '',
  introVideoSources: [],
  teachingSamples: [],
  gallery: [],
  scheduleText: '',
  classMode: '',
  courseIds: [],
  metaTitle: '',
  metaDescription: '',
  ogImage: '',
  entryClipUrl: '',
  faqs: [],
  sortOrder: 0,
}

// The list fields are edited as one item per line.
const LIST_FIELDS = ['styleTraits', 'education', 'achievements']
const toForm = (row) => ({
  ...empty,
  ...row,
  ...Object.fromEntries(LIST_FIELDS.map((k) => [k, (Array.isArray(row[k]) ? row[k] : []).join('\n')])),
  courseIds: (Array.isArray(row.courseIds) ? row.courseIds : []).map(String),
  faqs: Array.isArray(row.faqs) ? row.faqs : [],
})

const words = (t) => String(t || '').trim().split(/\s+/).filter(Boolean).length

export default function AdminInstructors({ courses = [] }) {
  const { canPublish } = usePanelRole()
  const [rows, setRows] = useState(null)
  const [editing, setEditing] = useState(null)
  const [filter, setFilter] = useState('all')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function load() {
    setRows(await api.get('/instructors/admin/all'))
  }
  useEffect(() => {
    load().catch((e) => setError(e.message))
  }, [])

  const courseTitle = useMemo(() => Object.fromEntries(courses.map((c) => [String(c.id), c.title])), [courses])
  const shown = (rows || []).filter((r) => filter === 'all' || r.type === filter)

  const set = (key) => (e) => setEditing({ ...editing, [key]: e.target.value })
  const setValue = (key) => (value) => setEditing({ ...editing, [key]: value })

  function toggleCourse(id) {
    const ids = new Set(editing.courseIds)
    ids.has(id) ? ids.delete(id) : ids.add(id)
    setEditing({ ...editing, courseIds: [...ids] })
  }

  async function save(e) {
    e.preventDefault()
    setSaving(true)
    setError('')
    try {
      // Status fields move only through the workflow buttons.
      const { id, _count, createdAt, updatedAt, status, published, approvedAt, approvedBy, ...body } = editing
      if (id) await api.put(`/instructors/${id}`, body)
      else await api.post('/instructors', body)
      setEditing(null)
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  async function remove(row) {
    if (!confirm(`«${row.name}» حذف شود؟ ویدئوهای دانشجویان منتسب به او باقی می‌مانند ولی به مدرسی متصل نخواهند بود.`)) return
    try {
      await api.del(`/instructors/${row.id}`)
      await load()
    } catch (err) {
      setError(err.message)
    }
  }

  async function workflow(row, action) {
    try {
      setError('')
      await api.post(`/instructors/${row.id}/workflow`, { action })
      await load()
    } catch (err) {
      setError(err.message)
    }
  }

  async function quick(row, data) {
    try {
      await api.put(`/instructors/${row.id}`, data)
      await load()
    } catch (err) {
      setError(err.message)
    }
  }

  const isTeacher = editing?.type === 'TEACHER'
  const summaryWords = words(editing?.summary)

  return (
    <>
      <div className="row-between mb-2" style={{ flexWrap: 'wrap', gap: 10 }}>
        <h2 style={{ fontSize: 24, fontWeight: 900 }}>مدرسین و منتورها</h2>
        <div className="row" style={{ gap: 8 }}>
          <select value={filter} onChange={(e) => setFilter(e.target.value)} className="btn btn-outline btn-sm" aria-label="فیلتر نوع">
            <option value="all">همه</option>
            <option value="TEACHER">مدرسین</option>
            <option value="MENTOR">منتورها</option>
          </select>
          {canPublish && (
            <a className="btn btn-outline btn-sm" href="/api/instructors/admin/export" download>
              <FiDownload /> خروجی اکسل
            </a>
          )}
          <button className="btn btn-gold btn-sm" onClick={() => setEditing({ ...empty })}>
            <FiPlus /> مدرس جدید
          </button>
        </div>
      </div>
      {error && <div className="alert alert-error">{error}</div>}

      {editing && (
        <form onSubmit={save} className="card mb-2" style={{ textAlign: 'right' }}>
          <h3 style={{ marginBottom: 18, fontSize: 18 }}>{editing.id ? `ویرایش ${editing.name}` : 'افزودن مدرس'}</h3>

          <div className="field-row">
            <div className="field">
              <label>نوع *</label>
              <select value={editing.type} onChange={set('type')} className="btn btn-outline btn-sm" style={{ width: '100%' }}>
                {Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              <small className="muted" style={{ fontSize: 12 }}>
                {isTeacher ? 'در بخش انتخاب مدرس نمایش داده می‌شود و قابل انتخاب است.' : 'جدا از مدرسین و به عنوان ناظر دوره نمایش داده می‌شود؛ قابل انتخاب نیست.'}
              </small>
            </div>
            <div className="field">
              <label>ترتیب نمایش</label>
              <Input type="number" value={editing.sortOrder} onChange={set('sortOrder')} dir="ltr" />
            </div>
          </div>

          <div className="field-row">
            <div className="field">
              <label>نام *</label>
              <Input value={editing.name} onChange={set('name')} required />
            </div>
            <div className="field">
              <label>نامک (آدرس صفحه) *</label>
              <Input value={editing.slug} onChange={set('slug')} placeholder="ali-rezaei" dir="ltr" required />
              <small className="muted" style={{ fontSize: 12 }}>/instructors/{editing.slug || '…'}</small>
            </div>
          </div>

          <div className="field">
            <label>عنوان تخصصی</label>
            <Input value={editing.title} onChange={set('title')} placeholder="مثلاً: معامله‌گر و مدرس بازار طلا" />
          </div>

          <div className="field">
            <label>خلاصه رزومه (حداکثر {SUMMARY_MAX_WORDS} کلمه)</label>
            <Textarea style={{ minHeight: 80 }} value={editing.summary} onChange={set('summary')} />
            <small style={{ fontSize: 12, color: summaryWords > SUMMARY_MAX_WORDS ? 'var(--danger, #e5484d)' : 'var(--muted)' }}>
              {summaryWords.toLocaleString('fa-IR')} / {SUMMARY_MAX_WORDS.toLocaleString('fa-IR')} کلمه
            </small>
          </div>

          <div className="field">
            <label>بیوگرافی کامل</label>
            <Textarea style={{ minHeight: 120 }} value={editing.bio} onChange={set('bio')} />
          </div>

          <div className="field-row">
            <div className="field">
              <label>مسیر آشنایی با پاندولیسم</label>
              <Textarea style={{ minHeight: 80 }} value={editing.journey} onChange={set('journey')} />
            </div>
            <div className="field">
              <label>فلسفه و سبک تدریس</label>
              <Textarea style={{ minHeight: 80 }} value={editing.teachingStyle} onChange={set('teachingStyle')} />
            </div>
          </div>

          <div className="field-row">
            <div className="field">
              <label>سابقه فعالیت در بازار (فقط مستند)</label>
              <Input value={editing.marketExperience} onChange={set('marketExperience')} placeholder="مثلاً: ۸ سال" />
            </div>
            <div className="field">
              <label>سابقه تدریس</label>
              <Input value={editing.teachingExperience} onChange={set('teachingExperience')} placeholder="مثلاً: ۴ سال" />
            </div>
          </div>

          <div className="field-row">
            <div className="field">
              <label>ویژگی‌های سبک آموزشی (هر خط یک مورد)</label>
              <Textarea style={{ minHeight: 90 }} value={editing.styleTraits} onChange={set('styleTraits')} />
            </div>
            <div className="field">
              <label>تحصیلات و سوابق (هر خط یک مورد)</label>
              <Textarea style={{ minHeight: 90 }} value={editing.education} onChange={set('education')} />
            </div>
          </div>
          <div className="field">
            <label>مدارک و افتخارات تأییدشده (هر خط یک مورد)</label>
            <Textarea style={{ minHeight: 70 }} value={editing.achievements} onChange={set('achievements')} />
          </div>

          <div className="field-row">
            <MediaField label="پرتره رسمی (۳:۴)" value={editing.portraitUrl} onChange={setValue('portraitUrl')} />
            <MediaField label="تصویر بدون پس‌زمینه (برای بخش انتخاب)" value={editing.cutoutUrl} onChange={setValue('cutoutUrl')} hint="PNG یا WebP شفاف؛ اگر خالی باشد پرتره استفاده می‌شود." />
          </div>

          <MediaField label="ویدئوی معرفی" kind="video" value={editing.introVideoUrl} onChange={setValue('introVideoUrl')} hint="mp4 یا webm، حداکثر ۱۵۰ مگابایت؛ یا آدرس فایل میزبانی‌شده." />
          <div className="field-row">
            <MediaField label="کاور ویدئو (۱۶:۹)" value={editing.introVideoCover} onChange={setValue('introVideoCover')} />
            <MediaField label="زیرنویس (VTT)" kind="captions" value={editing.introVideoCaptions} onChange={setValue('introVideoCaptions')} />
          </div>
          <VideoSourcesField label="کیفیت‌های دیگر ویدئوی معرفی" value={editing.introVideoSources} onChange={setValue('introVideoSources')} />

          {isTeacher && (
            <MediaField
              label="کلیپ کوتاه ورود (۳ تا ۵ ثانیه، اختیاری)"
              kind="video"
              value={editing.entryClipUrl}
              onChange={setValue('entryClipUrl')}
              hint="بی‌صدا و یک بار پخش می‌شود، فقط وقتی این مدرس در بخش انتخاب فعال است؛ در حالت ساده پخش نمی‌شود."
            />
          )}

          <TeachingSamplesField value={editing.teachingSamples} onChange={setValue('teachingSamples')} />
          <GalleryField value={editing.gallery} onChange={setValue('gallery')} />

          {isTeacher && (
            <div className="field-row">
              <div className="field">
                <label>برنامه کلاس</label>
                <Input value={editing.scheduleText} onChange={set('scheduleText')} placeholder="مثلاً: شنبه و سه‌شنبه، ساعت ۱۸ تا ۲۰" />
              </div>
              <div className="field">
                <label>نوع برگزاری</label>
                <select value={editing.classMode} onChange={set('classMode')} className="btn btn-outline btn-sm" style={{ width: '100%' }}>
                  {Object.entries(MODES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>
            </div>
          )}

          <div className="field">
            <label>دوره‌هایی که در آن‌ها نمایش داده شود</label>
            {courses.length === 0 ? (
              <small className="muted">فهرست دوره‌ها از ERP دریافت نشد.</small>
            ) : (
              <div className="row" style={{ flexWrap: 'wrap', gap: 14 }}>
                {courses.map((c) => (
                  <Label key={c.id} className="row" style={{ gap: 6, fontSize: 13.5, cursor: 'pointer' }}>
                    <Checkbox checked={editing.courseIds.includes(String(c.id))} onCheckedChange={() => toggleCourse(String(c.id))} />
                    {c.title}
                  </Label>
                ))}
              </div>
            )}
          </div>

          <h4 style={{ fontSize: 15, fontWeight: 800, margin: '8px 0 12px' }}>سئو</h4>
          <div className="field-row">
            <div className="field">
              <label>عنوان صفحه</label>
              <Input value={editing.metaTitle} onChange={set('metaTitle')} placeholder={editing.name} />
            </div>
            <MediaField label="تصویر اشتراک‌گذاری" value={editing.ogImage} onChange={setValue('ogImage')} />
          </div>
          <div className="field">
            <label>توضیح متا</label>
            <Textarea style={{ minHeight: 60 }} value={editing.metaDescription} onChange={set('metaDescription')} />
          </div>

          <FaqField
            label="پرسش‌های متداول کلاس این مدرس"
            value={editing.faqs}
            onChange={setValue('faqs')}
            hint="در صفحه اختصاصی مدرس نمایش داده می‌شود. پرسش‌های عمومی انتخاب مدرس در تنظیمات › بخش انتخاب مدرس است."
          />

          {editing.id ? (
            <InstructorReviews instructorId={editing.id} />
          ) : (
            <p className="muted" style={{ fontSize: 12.5 }}>نظرات متنی پس از ذخیره مدرس قابل افزودن است.</p>
          )}

          <p className="muted" style={{ fontSize: 12.5, margin: '6px 0 16px' }}>
            {editing.id && editing.status === 'APPROVED'
              ? 'این مدرس تأیید شده است؛ ذخیره تغییرات محتوایی آن را به پیش‌نویس برمی‌گرداند و نیاز به تأیید دوباره دارد.'
              : editing.id && editing.status === 'PUBLISHED'
                ? 'این مدرس منتشر شده است؛ تغییرات پس از ذخیره بلافاصله در سایت دیده می‌شوند.'
                : 'پس از ذخیره، مدرس به‌صورت پیش‌نویس می‌ماند تا مدیر آن را تأیید و منتشر کند.'}
          </p>

          <div className="row">
            <button className="btn btn-gold" disabled={saving}>
              <FiCheck /> {saving ? 'در حال ذخیره...' : 'ذخیره'}
            </button>
            <button type="button" className="btn btn-outline" onClick={() => setEditing(null)}>
              <FiX /> انصراف
            </button>
          </div>
        </form>
      )}

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>تصویر</th>
              <th>نام</th>
              <th>نوع</th>
              <th>دوره‌ها</th>
              <th>ترتیب</th>
              <th>ویدئوی دانشجو</th>
              <th>وضعیت</th>
              <th>عملیات</th>
            </tr>
          </thead>
          <tbody>
            {rows && shown.length === 0 && (
              <tr><td colSpan={8} className="muted" style={{ textAlign: 'center' }}>هنوز مدرسی ثبت نشده است.</td></tr>
            )}
            {shown.map((r) => (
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
                <td>{r.type === 'MENTOR' ? <span className="badge badge-gold">منتور</span> : <span className="badge">مدرس</span>}</td>
                <td style={{ fontSize: 12.5 }}>
                  {(r.courseIds || []).map((id) => courseTitle[String(id)] || `#${id}`).join('، ') || '—'}
                </td>
                <td>
                  <div className="row" style={{ gap: 4 }}>
                    <button className="btn btn-outline btn-sm" aria-label="بالاتر" onClick={() => quick(r, { sortOrder: (r.sortOrder || 0) - 1 })}>▲</button>
                    <span style={{ minWidth: 20, textAlign: 'center' }}>{r.sortOrder}</span>
                    <button className="btn btn-outline btn-sm" aria-label="پایین‌تر" onClick={() => quick(r, { sortOrder: (r.sortOrder || 0) + 1 })}>▼</button>
                  </div>
                </td>
                <td>{(r._count?.videos || 0).toLocaleString('fa-IR')}</td>
                <td>
                  <span className={`badge${r.status === 'PUBLISHED' ? '' : ' badge-gold'}`}>{STATUS[r.status] || r.status}</span>
                  {r.approvedBy && r.status !== 'DRAFT' && <div className="muted" style={{ fontSize: 11.5, marginTop: 4 }}>تأیید: {r.approvedBy}</div>}
                  {canPublish && (
                    <div className="row" style={{ gap: 4, marginTop: 6 }}>
                      {r.status === 'DRAFT' && (
                        <button className="btn btn-outline btn-sm" onClick={() => workflow(r, 'approve')}><FiCheckCircle /> تأیید</button>
                      )}
                      {r.status === 'APPROVED' && (
                        <>
                          <button className="btn btn-gold btn-sm" onClick={() => workflow(r, 'publish')}><FiSend /> انتشار</button>
                          <button className="btn btn-outline btn-sm" onClick={() => workflow(r, 'draft')}>بازگشت به پیش‌نویس</button>
                        </>
                      )}
                      {r.status === 'PUBLISHED' && (
                        <button className="btn btn-outline btn-sm" onClick={() => confirm(`انتشار «${r.name}» متوقف شود؟ صفحه او از سایت برداشته می‌شود.`) && workflow(r, 'unpublish')}>
                          <FiPause /> توقف انتشار
                        </button>
                      )}
                    </div>
                  )}
                </td>
                <td>
                  <div className="row">
                    <button className="btn btn-outline btn-sm" onClick={() => setEditing(toForm(r))}>
                      <FiEdit2 /> ویرایش
                    </button>
                    <a className="btn btn-outline btn-sm" href={`/instructors/${r.slug}?preview=1`} target="_blank" rel="noreferrer">
                      <FiEye /> پیش‌نمایش
                    </a>
                    {r.published && (
                      <a className="btn btn-outline btn-sm" href={`/instructors/${r.slug}`} target="_blank" rel="noreferrer">
                        <FiExternalLink /> صفحه
                      </a>
                    )}
                    {canPublish && (
                      <button className="btn btn-danger btn-sm" onClick={() => remove(r)}>
                        <FiTrash2 /> حذف
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
