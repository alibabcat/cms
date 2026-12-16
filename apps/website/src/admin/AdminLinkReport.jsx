'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { FiSearch, FiInfo, FiX, FiExternalLink } from 'react-icons/fi'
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

function Table({ head, children, empty }) {
  return (
    <div className="table-wrap">
      <table>
        <thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{children}</tbody>
      </table>
      {empty && <div className="empty">در این بازه داده‌ای نیست</div>}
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

  const totals = report?.totals || { links: 0, clicks: 0, paid: 0, revenue: 0 }
  const byTitle = report?.byTitle || []
  const byLink = report?.byLink || []
  const visitors = byTitle.reduce((n, t) => n + t.visitors, 0)
  const pickLabel = pick?.link ? `لینک: /l/${pick.link}` : pick ? `عنوان: ${pick.title || 'بدون عنوان'}` : ''
  const shownLinks = pick && !pick.link ? byLink.filter((l) => l.title === pick.title) : byLink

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
            «فرم» یعنی بازدیدکنندگانی که فرمی فرستاده‌اند، و «پرداخت» سفارش‌های موفقی است که آخرین لینک خریدار همین لینک بوده.
            لینک به سایت دیگر فقط کلیک دارد. لینک‌هایی که «عنوان» یکسان دارند با هم جمع می‌شوند؛ روی هر ردیف بزنید تا روند و صفحه‌ها به آن محدود شود.
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12 }}>
            {[
              ['کلیک', fa(totals.clicks)],
              ['بازدیدکننده از لینک‌ها', fa(visitors)],
              ['عنوان‌ها', fa(byTitle.length)],
              ['لینک‌ها', fa(totals.links)],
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
            <Table head={['عنوان', 'لینک‌ها', 'کلیک', 'بازدیدکننده', 'بازدید صفحه', 'فرم', 'نرخ فرم', 'پرداخت', 'مبلغ']} empty={!byTitle.length}>
              {byTitle.map((t) => (
                <tr key={t.title || '-'} style={rowButton} onClick={() => choose({ title: t.title })}>
                  <td style={{ textAlign: 'start' }}>{t.title ? <strong>{t.title}</strong> : noTitle}</td>
                  <td>{fa(t.links)}</td>
                  <td><strong>{fa(t.clicks)}</strong></td>
                  <td>{fa(t.visitors)}</td>
                  <td>{fa(t.views)}</td>
                  <td>{fa(t.submitters)}</td>
                  <td>{pct(t.submitters, t.visitors)}</td>
                  <td>{fa(t.paid)}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>{money(t.revenue)}</td>
                </tr>
              ))}
            </Table>
          </Panel>

          <Panel title={pick && !pick.link ? `لینک‌های «${pick.title || 'بدون عنوان'}»` : 'به تفکیک لینک'} sub="هر لینک کوتاه جداگانه">
            <Table head={['لینک', 'عنوان', 'مقصد', 'کمپین', 'کلیک', 'بازدیدکننده', 'بازدید صفحه', 'فرم', 'پرداخت', 'مبلغ']} empty={!shownLinks.length}>
              {shownLinks.map((l) => (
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
              ))}
            </Table>
          </Panel>

          <Panel title={pick ? `صفحه‌های بازدیدشده — ${pickLabel}` : 'صفحه‌های بازدیدشده'} sub="صفحه‌هایی که بازدیدکنندگانِ آمده از لینک‌ها دیدند، و فرم‌هایی که آنجا فرستادند">
            <Table head={['صفحه', 'بازدیدکننده', 'بازدید', 'فرم ارسال‌شده']} empty={!report.pages.length}>
              {report.pages.map((p) => (
                <tr key={p.path}>
                  <td dir="ltr" style={{ textAlign: 'start', wordBreak: 'break-all' }}>
                    {p.path} <a href={p.path} target="_blank" rel="noreferrer" className="muted" style={{ fontSize: 11 }}>↗</a>
                  </td>
                  <td><strong>{fa(p.visitors)}</strong></td>
                  <td>{fa(p.views)}</td>
                  <td>{fa(p.submitters)}</td>
                </tr>
              ))}
            </Table>
          </Panel>
        </div>
      )}
    </>
  )
}
