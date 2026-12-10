'use client'

import { useEffect, useState } from 'react'
import { FiDownload, FiSearch, FiInfo } from 'react-icons/fi'
import { api, toman } from '@/lib/api.js'
import { Input } from '@/components/ui/input'

// The «الان وقتشه» report (BI-01..15), from routes/analytics.js. Visitors are counted
// once per browser in the chosen range; «انتخاب» is the button before registration, not
// a registration. Payments are this site's verified orders on courses that have
// teachers; a final registration is recorded in the ERP.

const fa = (n) => (n == null ? '—' : Number(n).toLocaleString('fa-IR'))
const pct = (n) => (n == null ? '—' : `${Number(n).toLocaleString('fa-IR')}٪`)
const DEVICE = { mobile: 'موبایل', tablet: 'تبلت', desktop: 'دسکتاپ', unknown: 'نامشخص' }
const isoDay = (d) => d.toISOString().slice(0, 10)

function videoLabel(id, names) {
  const [kind, a, b] = String(id).split(':')
  if (kind === 'intro') return `معرفی ${names[a] || a}`
  if (kind === 'sample') return `نمونه تدریس ${names[a] || a} (${fa(Number(b) + 1)})`
  if (kind === 'student') return `ویدئوی دانشجو #${a}`
  return id
}

function Bar({ value, max }) {
  const w = max > 0 ? Math.max(2, Math.round((value / max) * 100)) : 0
  return (
    <div style={{ height: 8, borderRadius: 4, background: 'var(--bg-2)', minWidth: 80 }} aria-hidden="true">
      <div style={{ width: `${w}%`, height: '100%', borderRadius: 4, background: 'var(--gold)' }} />
    </div>
  )
}

export default function AdminInstructorReport({ courses = [] }) {
  const today = new Date()
  const [filter, setFilter] = useState({
    from: isoDay(new Date(today.getTime() - 29 * 86400000)),
    to: isoDay(today),
    device: '',
    instructor: '',
    course: '',
  })
  const [report, setReport] = useState(null)
  const [teachers, setTeachers] = useState([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const query = () => new URLSearchParams(Object.entries(filter).filter(([, v]) => v)).toString()

  async function load() {
    setLoading(true)
    setError('')
    try {
      setReport(await api.get(`/analytics/report?${query()}`))
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
    // The public list: an analyst cannot read the panel's instructor list.
    api.get('/instructors').then((list) => setTeachers(list.filter((i) => i.type === 'TEACHER'))).catch(() => {})
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const names = Object.fromEntries(teachers.map((t) => [t.slug, t.name]))
  const funnelMax = Math.max(0, ...(report?.funnel || []).map((f) => f.visitors))

  return (
    <>
      <div className="row-between mb-2" style={{ flexWrap: 'wrap', gap: 10 }}>
        <h2 style={{ fontSize: 24, fontWeight: 900 }}>گزارش «الان وقتشه»</h2>
        <a className="btn btn-outline btn-sm" href={`/api/analytics/report/export?${query()}`} download>
          <FiDownload /> خروجی اکسل
        </a>
      </div>

      <form className="card mb-2 row" style={{ flexWrap: 'wrap', gap: 8, alignItems: 'flex-end' }} onSubmit={(e) => { e.preventDefault(); load() }}>
        <label style={{ fontSize: 12.5 }}>از
          <Input type="date" value={filter.from} onChange={(e) => setFilter({ ...filter, from: e.target.value })} style={{ width: 150 }} />
        </label>
        <label style={{ fontSize: 12.5 }}>تا
          <Input type="date" value={filter.to} onChange={(e) => setFilter({ ...filter, to: e.target.value })} style={{ width: 150 }} />
        </label>
        <select value={filter.device} onChange={(e) => setFilter({ ...filter, device: e.target.value })} className="btn btn-outline btn-sm" aria-label="دستگاه">
          <option value="">همه دستگاه‌ها</option>
          <option value="mobile">موبایل</option>
          <option value="tablet">تبلت</option>
          <option value="desktop">دسکتاپ</option>
        </select>
        <select value={filter.instructor} onChange={(e) => setFilter({ ...filter, instructor: e.target.value })} className="btn btn-outline btn-sm" aria-label="مدرس">
          <option value="">همه مدرسین</option>
          {teachers.map((t) => <option key={t.slug} value={t.slug}>{t.name}</option>)}
        </select>
        {courses.length > 0 && (
          <select value={filter.course} onChange={(e) => setFilter({ ...filter, course: e.target.value })} className="btn btn-outline btn-sm" aria-label="دوره">
            <option value="">همه دوره‌ها</option>
            {courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
          </select>
        )}
        <button className="btn btn-gold btn-sm" disabled={loading}><FiSearch /> {loading ? 'در حال بارگذاری…' : 'نمایش'}</button>
      </form>

      {error && <div className="alert alert-error">{error}</div>}

      {report && (
        <>
          <div className="card mb-2" style={{ fontSize: 13, lineHeight: 1.9, background: 'var(--bg-2)' }}>
            <p style={{ color: 'var(--gold)', fontWeight: 700 }}><FiInfo style={{ verticalAlign: -2 }} /> تعریف شاخص‌ها</p>
            {Object.values(report.definitions).map((d) => <p key={d} className="muted">• {d}</p>)}
          </div>

          <div className="stats-grid mb-2" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12 }}>
            {[
              ['بازدیدکننده صفحه دوره', fa(report.funnel[0]?.visitors)],
              ['انتخاب مدرس (یکتا)', fa(report.funnel.find((f) => f.name === 'instructor_choose')?.visitors)],
              ['ورود به فرم ثبت‌نام', fa(report.funnel.find((f) => f.name === 'checkout_view')?.visitors)],
              ['پرداخت موفق', fa(report.orders.paid)],
              ['مبلغ پرداخت‌شده', toman(report.orders.paidAmount)],
              ['نرخ انتخاب → پرداخت', pct(report.orders.choiceToPaid)],
            ].map(([label, value]) => (
              <div key={label} className="card" style={{ padding: 14 }}>
                <div className="muted" style={{ fontSize: 12 }}>{label}</div>
                <div style={{ fontSize: 22, fontWeight: 900 }}>{value}</div>
              </div>
            ))}
          </div>

          <h3 style={{ fontSize: 17, fontWeight: 900, margin: '20px 0 10px' }}>قیف</h3>
          <div className="table-wrap mb-2">
            <table>
              <thead><tr><th>مرحله</th><th>بازدیدکننده یکتا</th><th></th><th>از مرحله قبل</th><th>رویداد</th></tr></thead>
              <tbody>
                {report.funnel.map((f) => (
                  <tr key={f.name}>
                    <td>{f.label}</td>
                    <td><strong>{fa(f.visitors)}</strong></td>
                    <td style={{ width: '30%' }}><Bar value={f.visitors} max={funnelMax} /></td>
                    <td>{pct(f.fromPrevious)}</td>
                    <td className="muted">{fa(f.events)}</td>
                  </tr>
                ))}
                {report.other.map((f) => (
                  <tr key={f.name} style={{ background: 'var(--bg-2)' }}>
                    <td>{f.label}</td>
                    <td>{fa(f.visitors)}</td>
                    <td></td>
                    <td>—</td>
                    <td className="muted">{fa(f.events)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h3 style={{ fontSize: 17, fontWeight: 900, margin: '20px 0 10px' }}>به تفکیک مدرس</h3>
          <div className="table-wrap mb-2">
            <table>
              <thead>
                <tr>
                  <th>مدرس</th><th>انتخاب کارت</th><th>بازدید پروفایل</th><th>شروع ویدئو</th><th>پایان ویدئو</th>
                  <th>مقایسه</th><th>علاقه‌مندی</th><th>انتخاب</th><th>پروفایل → انتخاب</th><th>ورود به ثبت‌نام</th><th>مشاوره</th>
                </tr>
              </thead>
              <tbody>
                {report.instructors.length === 0 && <tr><td colSpan={11} className="muted" style={{ textAlign: 'center' }}>داده‌ای در این بازه نیست.</td></tr>}
                {report.instructors.map((i) => (
                  <tr key={i.slug}>
                    <td><strong>{i.name}</strong></td>
                    <td>{fa(i.cardSelects)}</td>
                    <td>{fa(i.profileViews)}</td>
                    <td>{fa(i.videoPlays)}</td>
                    <td>{fa(i.videoCompletes)}</td>
                    <td>{fa(i.compareAdds)}</td>
                    <td>{fa(i.favoriteAdds)}</td>
                    <td><strong>{fa(i.chosen)}</strong></td>
                    <td>{pct(i.profileToChoice)}</td>
                    <td>{fa(i.checkout)}</td>
                    <td>{fa(i.consults)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted mb-2" style={{ fontSize: 12.5 }}>
            پرداخت‌ها هنوز به تفکیک مدرس نیستند: سفارش فعلاً مدرس منتخب را ذخیره نمی‌کند. ستون «ورود به ثبت‌نام» نزدیک‌ترین شاخص به ثبت‌نام هر مدرس است.
          </p>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 16 }}>
            <div>
              <h3 style={{ fontSize: 17, fontWeight: 900, margin: '10px 0' }}>ویدئوها</h3>
              <div className="table-wrap">
                <table>
                  <thead><tr><th>ویدئو</th><th>شروع</th><th>بیننده یکتا</th><th>پایان</th><th>نرخ تکمیل</th></tr></thead>
                  <tbody>
                    {report.videos.length === 0 && <tr><td colSpan={5} className="muted" style={{ textAlign: 'center' }}>—</td></tr>}
                    {report.videos.map((v) => (
                      <tr key={`${v.videoId}|${v.instructor}`}>
                        <td style={{ fontSize: 12.5 }}>{videoLabel(v.videoId, names)}{v.instructor && !v.videoId.includes(v.instructor) ? ` — ${names[v.instructor] || v.instructor}` : ''}</td>
                        <td>{fa(v.plays)}</td>
                        <td>{fa(v.viewers)}</td>
                        <td>{fa(v.completes)}</td>
                        <td>{pct(v.plays ? Math.round((v.completes / v.plays) * 1000) / 10 : null)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div>
              <h3 style={{ fontSize: 17, fontWeight: 900, margin: '10px 0' }}>منبع جذب</h3>
              <div className="table-wrap">
                <table>
                  <thead><tr><th>منبع / رسانه / کمپین</th><th>بازدیدکننده</th><th>انتخاب</th><th>ثبت‌نام</th></tr></thead>
                  <tbody>
                    {report.sources.length === 0 && <tr><td colSpan={4} className="muted" style={{ textAlign: 'center' }}>—</td></tr>}
                    {report.sources.map((s, i) => (
                      <tr key={i}>
                        <td style={{ fontSize: 12.5 }}>{[s.source, s.medium, s.campaign].filter(Boolean).join(' / ')}</td>
                        <td>{fa(s.visitors)}</td>
                        <td>{fa(s.chose)}</td>
                        <td>{fa(s.checkout)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <h3 style={{ fontSize: 17, fontWeight: 900, margin: '20px 0 10px' }}>دستگاه</h3>
              <div className="table-wrap">
                <table>
                  <thead><tr><th>دستگاه</th><th>بازدیدکننده</th><th>انتخاب</th><th>ثبت‌نام</th></tr></thead>
                  <tbody>
                    {report.devices.map((d) => (
                      <tr key={d.device}>
                        <td>{DEVICE[d.device] || d.device}</td>
                        <td>{fa(d.courseViews)}</td>
                        <td>{fa(d.chosen)}</td>
                        <td>{fa(d.checkout)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div className="card mt-2" style={{ fontSize: 13.5 }}>
            <strong>سفارش‌های دوره‌های دارای مدرس در این بازه:</strong>{' '}
            {fa(report.orders.started)} سفارش، {fa(report.orders.paid)} پرداخت موفق، {fa(report.orders.failed)} ناموفق یا لغوشده؛ مبلغ تأییدشده {toman(report.orders.paidAmount)}.
          </div>
        </>
      )}
    </>
  )
}
