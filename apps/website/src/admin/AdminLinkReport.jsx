'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { FiSearch, FiInfo, FiX, FiExternalLink, FiChevronRight, FiChevronLeft } from 'react-icons/fi'
import { DateObject } from 'react-multi-date-picker'
import persian from 'react-date-object/calendars/persian'
import persian_fa from 'react-date-object/locales/persian_fa'
import gregorian from 'react-date-object/calendars/gregorian'
import gregorian_en from 'react-date-object/locales/gregorian_en'
import { api } from '@/lib/api.js'
import { Label } from '@/components/ui/label'
import { JalaliDateInput } from '@/components/ui/jalali-date-input'
import { Columns, Panel } from './QuestionnaireCharts.jsx'

// Short links per title («عنوان») and per link (server routes/links.js GET /admin/report):
// clicks, then what the visitors who came through them did on the site: pages, forms and
// paid orders. Only a link to a page of this site can be followed past the click.

const fa = (n) => (n == null ? '—' : Number(n).toLocaleString('fa-IR'))
const pct = (a, b) => (b > 0 ? `${Math.round((a / b) * 100).toLocaleString('fa-IR')}٪` : '—')
const money = (n) => (n ? `${Number(n).toLocaleString('fa-IR')} ت` : '—')
const isoDay = (d) => d.toISOString().slice(0, 10)
const dayLabel = (day, opts = { month: 'short', day: 'numeric' }) => new Date(`${day}T12:00:00Z`).toLocaleDateString('fa-IR', { ...opts, timeZone: 'UTC' })
const toJalali = (iso) => (iso ? new DateObject({ date: new Date(`${iso}T12:00:00Z`), calendar: persian, locale: persian_fa }).format('YYYY/MM/DD') : '')
function toIso(jalali) {
  if (!jalali) return ''
  const d = new DateObject({ date: jalali, format: 'YYYY/MM/DD', calendar: persian, locale: persian_fa })
  return d.isValid ? d.convert(gregorian, gregorian_en).format('YYYY-MM-DD') : ''
}

const noTitle = <span className="muted">بدون عنوان</span>
const rowButton = { cursor: 'pointer' }

const PAGE_SIZES = [10, 25, 50]

// A table of `rows`, `size` to a page, each drawn by `row`. The page goes back to the
// first when the rows change (a new range or pick).
function Table({ head, rows, row }) {
  const [page, setPage] = useState(0)
  const [size, setSize] = useState(PAGE_SIZES[0])
  useEffect(() => setPage(0), [rows])
  const pages = Math.max(1, Math.ceil(rows.length / size))
  const at = Math.min(page, pages - 1)
  const shown = rows.slice(at * size, at * size + size)
  return (
    <div className="table-wrap">
      <table>
        <thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{shown.map(row)}</tbody>
      </table>
      {!rows.length && <div className="empty">در این بازه داده‌ای نیست</div>}
      {rows.length > PAGE_SIZES[0] && (
        <div className="row-between" style={{ flexWrap: 'wrap', gap: 8, padding: '10px 4px 0', fontSize: 12.5 }}>
          <span className="muted">
            {fa(at * size + 1)}–{fa(at * size + shown.length)} از {fa(rows.length)}
          </span>
          <div className="row" style={{ gap: 6, alignItems: 'center' }}>
            <select value={size} onChange={(e) => { setSize(Number(e.target.value)); setPage(0) }} aria-label="تعداد ردیف در هر صفحه" style={{ fontSize: 12.5, padding: '2px 6px' }}>
              {PAGE_SIZES.map((n) => <option key={n} value={n}>{fa(n)} ردیف</option>)}
            </select>
            <button type="button" className="btn btn-outline btn-sm" disabled={at === 0} onClick={() => setPage(at - 1)} aria-label="صفحه قبل"><FiChevronRight /></button>
            <span>صفحه {fa(at + 1)} از {fa(pages)}</span>
            <button type="button" className="btn btn-outline btn-sm" disabled={at >= pages - 1} onClick={() => setPage(at + 1)} aria-label="صفحه بعد"><FiChevronLeft /></button>
          </div>
        </div>
      )}
    </div>
  )
}

export default function AdminLinkReport() {
  const today = new Date()
  const [range, setRange] = useState({ from: isoDay(new Date(today.getTime() - 29 * 86400000)), to: isoDay(today) })
  // One title or one link narrows the trend and the pages; null is every short link.
  const [pick, setPick] = useState(null)
  const [report, setReport] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function load(nextRange = range, nextPick = pick) {
    setLoading(true)
    setError('')
    try {
      const q = new URLSearchParams({ from: nextRange.from, to: nextRange.to })
      if (nextPick?.link) q.set('link', nextPick.link)
      else if (nextPick && 'title' in nextPick) q.set('title', nextPick.title)
      setReport(await api.get(`/links/admin/report?${q}`))
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  function choose(next) {
    setPick(next)
    load(range, next)
  }

  useEffect(() => {
    load()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const totals = report?.totals || { links: 0, clicks: 0, paid: 0, revenue: 0, qStarted: 0, qCompleted: 0 }
  const byTitle = report?.byTitle || []
  const byLink = report?.byLink || []
  const visitors = byTitle.reduce((n, t) => n + t.visitors, 0)
  const pickLabel = pick?.link ? `لینک: /l/${pick.link}` : pick ? `عنوان: ${pick.title || 'بدون عنوان'}` : ''
  const shownLinks = pick && !pick.link ? byLink.filter((l) => l.title === pick.title) : pick?.link ? byLink.filter((l) => l.slug === pick.link) : byLink
  // The questionnaire table: links to this site, the ones that brought a questionnaire first.
  const questionnaireLinks = shownLinks
    .filter((l) => !l.external)
    .sort((a, b) => b.qCompleted - a.qCompleted || b.qStarted - a.qStarted || b.clicks - a.clicks)

  return (
    <>
      <div className="row-between mb-2" style={{ flexWrap: 'wrap', gap: 10 }}>
        <h2 style={{ fontSize: 24, fontWeight: 900 }}>گزارش لینک‌های کوتاه</h2>
        <Link className="btn btn-outline btn-sm" href="/admin/links">مدیریت لینک‌ها</Link>
      </div>

      <form className="card mb-2 row" style={{ flexWrap: 'wrap', gap: 8, alignItems: 'flex-end', textAlign: 'start' }} onSubmit={(e) => { e.preventDefault(); load() }}>
        <div style={{ display: 'grid', gap: 4 }}>
          <Label style={{ fontSize: 12 }}>از تاریخ</Label>
          <JalaliDateInput value={toJalali(range.from)} onChange={(v) => setRange({ ...range, from: toIso(v) })} style={{ width: 140 }} />
        </div>
        <div style={{ display: 'grid', gap: 4 }}>
          <Label style={{ fontSize: 12 }}>تا تاریخ</Label>
          <JalaliDateInput value={toJalali(range.to)} onChange={(v) => setRange({ ...range, to: toIso(v) })} style={{ width: 140 }} />
        </div>
        <button className="btn btn-gold btn-sm" disabled={loading}><FiSearch /> {loading ? 'در حال بارگذاری…' : 'نمایش'}</button>
      </form>

      {pick && (
        <div className="row mb-2" style={{ gap: 6, flexWrap: 'wrap' }}>
          <button type="button" className="badge badge-gold" style={{ cursor: 'pointer' }} onClick={() => choose(null)} title="نمایش همه لینک‌ها">
            {pickLabel} <FiX style={{ verticalAlign: -2 }} />
          </button>
        </div>
      )}

      {error && <div className="alert alert-error">{error}</div>}

      {report && (
        <div className="qviz" style={{ display: 'grid', gap: 16 }}>
          <div className="card" style={{ fontSize: 12.5, lineHeight: 1.9, background: 'var(--bg-2)', textAlign: 'start', padding: 14 }}>
            <FiInfo style={{ verticalAlign: -2, color: 'var(--gold)' }} /> «کلیک» هر باز شدن لینک کوتاه است (ربات‌های پیش‌نمایش شمرده نمی‌شوند).
            «بازدیدکننده» مرورگری است که با این لینک وارد سایت شده و در این بازه صفحه‌ای دیده است؛ لینک تا ۳۰ روز روی بازدیدهای بعدی او می‌ماند، مگر با لینک دیگری برگردد.
            «فرم» یعنی بازدیدکنندگانی که فرمی فرستاده‌اند، «پرسشنامه» یعنی پرسشنامه‌ای که مرورگرش هنوز این لینک را داشته، و «پرداخت» سفارش‌های موفقی است که آخرین لینک خریدار همین لینک بوده.
            لینک به سایت دیگر فقط کلیک دارد. لینک‌هایی که «عنوان» یکسان دارند با هم جمع می‌شوند؛ روی هر ردیف بزنید تا روند و صفحه‌ها به آن محدود شود.
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12 }}>
            {[
              ['کلیک', fa(totals.clicks)],
              ['بازدیدکننده از لینک‌ها', fa(visitors)],
              ['عنوان‌ها', fa(byTitle.length)],
              ['لینک‌ها', fa(totals.links)],
              ['پرسشنامه شروع‌شده', fa(totals.qStarted)],
              ['پرسشنامه تکمیل‌شده', fa(totals.qCompleted)],
              ['نرخ تکمیل از کلیک', pct(totals.qCompleted, totals.clicks)],
              ['سفارش پرداخت‌شده', fa(totals.paid)],
              ['مبلغ پرداخت‌شده', money(totals.revenue)],
            ].map(([label, value]) => (
              <div key={label} className="card" style={{ padding: 14, textAlign: 'start' }}>
                <div className="muted" style={{ fontSize: 12 }}>{label}</div>
                <div style={{ fontSize: 22, fontWeight: 900 }}>{value}</div>
              </div>
            ))}
          </div>

          <Panel title={pick ? `روند روزانه — ${pickLabel}` : 'روند روزانه'} sub="کلیک‌ها و بازدیدکنندگانی که از لینک آمده‌اند، هر روز (تقویم تهران)">
            <div className="qviz-legend" style={{ marginBottom: 10 }}>
              <span><i style={{ background: 'var(--viz-started)' }} />کلیک</span>
              <span><i style={{ background: 'var(--viz-completed)' }} />بازدیدکننده</span>
            </div>
            <Columns
              buckets={report.daily}
              series={[{ key: 'clicks', color: 'var(--viz-started)' }, { key: 'visitors', color: 'var(--viz-completed)' }]}
              axisEvery={Math.ceil(report.daily.length / 8)}
              axisLabel={(b) => dayLabel(b.day)}
              readout={(b, rich) => rich
                ? <><strong>{dayLabel(b.day, { weekday: 'long', month: 'long', day: 'numeric' })}</strong> — کلیک: <strong>{fa(b.clicks)}</strong> · بازدیدکننده: <strong>{fa(b.visitors)}</strong></>
                : `${dayLabel(b.day)}: ${fa(b.clicks)} کلیک، ${fa(b.visitors)} بازدیدکننده`}
            />
          </Panel>

          <Panel title="به تفکیک عنوان" sub="لینک‌هایی که عنوان یکسان دارند با هم؛ هر بازدیدکننده در هر عنوان یک بار شمرده می‌شود">
            <Table head={['عنوان', 'لینک‌ها', 'کلیک', 'بازدیدکننده', 'بازدید صفحه', 'فرم', 'نرخ فرم', 'پرسشنامه تکمیل‌شده', 'پرداخت', 'مبلغ']} rows={byTitle} row={(t) => (
                <tr key={t.title || '-'} style={rowButton} onClick={() => choose({ title: t.title })}>
                  <td style={{ textAlign: 'start' }}>{t.title ? <strong>{t.title}</strong> : noTitle}</td>
                  <td>{fa(t.links)}</td>
                  <td><strong>{fa(t.clicks)}</strong></td>
                  <td>{fa(t.visitors)}</td>
                  <td>{fa(t.views)}</td>
                  <td>{fa(t.submitters)}</td>
                  <td>{pct(t.submitters, t.visitors)}</td>
                  <td>{fa(t.qCompleted)}</td>
                  <td>{fa(t.paid)}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>{money(t.revenue)}</td>
                </tr>
              )} />
          </Panel>

          <Panel title={pick && !pick.link ? `لینک‌های «${pick.title || 'بدون عنوان'}»` : 'به تفکیک لینک'} sub="هر لینک کوتاه جداگانه">
            <Table head={['لینک', 'عنوان', 'مقصد', 'کمپین', 'کلیک', 'بازدیدکننده', 'بازدید صفحه', 'فرم', 'پرداخت', 'مبلغ']} rows={shownLinks} row={(l) => (
                <tr key={l.id} style={{ ...rowButton, ...(l.active ? {} : { opacity: 0.6 }) }} onClick={() => choose({ link: l.slug })}>
                  <td style={{ textAlign: 'start' }}><strong dir="ltr" style={{ fontFamily: 'monospace', color: 'var(--gold)' }}>/l/{l.slug}</strong></td>
                  <td style={{ textAlign: 'start' }}>{l.title || noTitle}</td>
                  <td dir="ltr" style={{ textAlign: 'start', maxWidth: 220, wordBreak: 'break-all', fontSize: 12 }}>
                    {l.targetUrl}
                    {l.external && <span className="badge" dir="rtl" style={{ fontSize: 10.5, marginInlineStart: 4 }} title="سایت دیگر: فقط کلیک شمرده می‌شود"><FiExternalLink style={{ verticalAlign: -2 }} /> سایت دیگر</span>}
                  </td>
                  <td dir="ltr" style={{ textAlign: 'start', fontSize: 12 }}>{[l.source, l.campaign].filter(Boolean).join(' / ') || '—'}</td>
                  <td><strong>{fa(l.clicks)}</strong></td>
                  <td>{l.external ? '—' : fa(l.visitors)}</td>
                  <td>{l.external ? '—' : fa(l.views)}</td>
                  <td>{l.external ? '—' : fa(l.submitters)}</td>
                  <td>{l.external ? '—' : fa(l.paid)}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>{l.external ? '—' : money(l.revenue)}</td>
                </tr>
              )} />
          </Panel>

          <Panel title={pick ? `پرسشنامه — ${pickLabel}` : 'پرسشنامه به تفکیک لینک'} sub="از کسانی که روی لینک زدند، چند نفر پرسشنامه را شروع و تکمیل کردند (پرسشنامه‌هایی که در این بازه شروع شده‌اند)">
            <Table head={['لینک', 'عنوان', 'کمپین', 'کلیک', 'بازدیدکننده', 'شروع پرسشنامه', 'تکمیل پرسشنامه', 'نفر (شماره یکتا)', 'نرخ تکمیل از کلیک', 'نرخ تکمیل از بازدیدکننده', 'نرخ تکمیل از شروع']} rows={questionnaireLinks} row={(l) => (
                <tr key={l.id} style={{ ...rowButton, ...(l.active ? {} : { opacity: 0.6 }) }} onClick={() => choose({ link: l.slug })}>
                  <td style={{ textAlign: 'start' }}><strong dir="ltr" style={{ fontFamily: 'monospace', color: 'var(--gold)' }}>/l/{l.slug}</strong></td>
                  <td style={{ textAlign: 'start' }}>{l.title || noTitle}</td>
                  <td dir="ltr" style={{ textAlign: 'start', fontSize: 12 }}>{[l.source, l.campaign].filter(Boolean).join(' / ') || '—'}</td>
                  <td>{fa(l.clicks)}</td>
                  <td>{fa(l.visitors)}</td>
                  <td>{fa(l.qStarted)}</td>
                  <td><strong>{fa(l.qCompleted)}</strong></td>
                  <td>{fa(l.qPeople)}</td>
                  <td>{pct(l.qCompleted, l.clicks)}</td>
                  <td>{pct(l.qCompleted, l.visitors)}</td>
                  <td>{pct(l.qCompleted, l.qStarted)}</td>
                </tr>
              )} />
          </Panel>

          <Panel title={pick ? `صفحه‌های بازدیدشده — ${pickLabel}` : 'صفحه‌های بازدیدشده'} sub="صفحه‌هایی که بازدیدکنندگانِ آمده از لینک‌ها دیدند، و فرم‌هایی که آنجا فرستادند">
            <Table head={['صفحه', 'بازدیدکننده', 'بازدید', 'فرم ارسال‌شده']} rows={report.pages} row={(p) => (
                <tr key={p.path}>
                  <td dir="ltr" style={{ textAlign: 'start', wordBreak: 'break-all' }}>
                    {p.path} <a href={p.path} target="_blank" rel="noreferrer" className="muted" style={{ fontSize: 11 }}>↗</a>
                  </td>
                  <td><strong>{fa(p.visitors)}</strong></td>
                  <td>{fa(p.views)}</td>
                  <td>{fa(p.submitters)}</td>
                </tr>
              )} />
          </Panel>
        </div>
      )}
    </>
  )
}
