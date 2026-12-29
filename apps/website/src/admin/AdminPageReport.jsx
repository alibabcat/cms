'use client'

import { Children, isValidElement, useEffect, useState } from 'react'
import { FiDownload, FiSearch, FiInfo, FiX } from 'react-icons/fi'
import { api } from '@/lib/api.js'
import { Pager, TableSearch, useTable } from './TableControls.jsx'
import { DateObject } from 'react-multi-date-picker'
import persian from 'react-date-object/calendars/persian'
import persian_fa from 'react-date-object/locales/persian_fa'
import gregorian from 'react-date-object/calendars/gregorian'
import gregorian_en from 'react-date-object/locales/gregorian_en'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { JalaliDateInput } from '@/components/ui/jalali-date-input'
import { Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Columns, HBars, Panel } from './QuestionnaireCharts.jsx'

// The whole site's page views (routes/analytics.js /pages), per campaign and per date:
// which UTM links brought visitors, on which day, to which pages. A visitor is one
// browser, counted once in the chosen range. Every visitor is counted.

const fa = (n) => (n == null ? '—' : Number(n).toLocaleString('fa-IR'))
const pct = (a, b) => (b > 0 ? `${Math.round((a / b) * 100).toLocaleString('fa-IR')}٪` : '—')
const isoDay = (d) => d.toISOString().slice(0, 10)
const money = (n) => (n ? `${Number(n).toLocaleString('fa-IR')} ت` : '—')
const duration = (sec) => (sec == null ? '—' : sec < 60 ? `${fa(sec)} ث` : `${fa(Math.floor(sec / 60))}:${String(sec % 60).padStart(2, '0').replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d])}`)
const CLICK_KIND = { internal: 'لینک داخلی', outbound: 'لینک بیرونی', tel: 'تماس تلفنی', whatsapp: 'واتساپ', telegram: 'تلگرام', instagram: 'اینستاگرام', email: 'ایمیل', download: 'دانلود', button: 'دکمه' }
const JALALI_MONTHS = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند']

/** 1405_09_10 → «۱۰ آذر ۱۴۰۵»; any other text as it is; '' → a dash. */
function utmDateLabel(value) {
  if (!value) return '—'
  const m = /^(\d{4})_(\d{2})_(\d{2})$/.exec(value)
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) return value
  return `${fa(Number(m[3]))} ${JALALI_MONTHS[Number(m[2]) - 1]} ${fa(Number(m[1]))}`
}

// The filter keeps ISO days (what the API takes); the date field shows ۱۴۰۵/۰۹/۲۰.
const toJalali = (iso) => (iso ? new DateObject({ date: new Date(`${iso}T12:00:00Z`), calendar: persian, locale: persian_fa }).format('YYYY/MM/DD') : '')
function toIso(jalali) {
  if (!jalali) return ''
  const d = new DateObject({ date: jalali, format: 'YYYY/MM/DD', calendar: persian, locale: persian_fa })
  return d.isValid ? d.convert(gregorian, gregorian_en).format('YYYY-MM-DD') : ''
}

// Radix Select takes no empty value: «all» travels as ALL and is '' in the filter.
const ALL = '__all__'

/** A shadcn Select for one filter: «all», «none» (sent as '-') and the values in the range. */
function FilterSelect({ label, value, onChange, allLabel, noneLabel, options, render = (v) => v, width = 190 }) {
  return (
    <div style={{ display: 'grid', gap: 4 }}>
      <Label style={{ fontSize: 12 }}>{label}</Label>
      <Select value={value || ALL} onValueChange={(v) => onChange(v === ALL ? '' : v)}>
        <SelectTrigger style={{ width }} aria-label={label}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>{allLabel}</SelectItem>
          {noneLabel && <SelectItem value="-">{noneLabel}</SelectItem>}
          {options.length > 0 && noneLabel && <SelectSeparator />}
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label ?? render(o.value)}{o.visitors != null ? ` (${fa(o.visitors)})` : ''}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

/** A calendar day (YYYY-MM-DD, Tehran) in the Persian calendar. */
const dayLabel = (day, opts = { month: 'short', day: 'numeric' }) => !day ? '—' :
  day ? new Date(`${day}T12:00:00Z`).toLocaleDateString('fa-IR', { ...opts, timeZone: 'UTC' }) : '—'

const none = <span className="muted">بدون کمپین</span>

function List({ values, render = (v) => v }) {
  if (!values?.length) return <span className="muted">—</span>
  return (
    <span dir="ltr" style={{ fontSize: 12 }}>
      {values.slice(0, 4).map(render).join('، ')}
      {values.length > 4 ? ` +${values.length - 4}` : ''}
    </span>
  )
}

/** The words a row shows, read off its elements, so a report table can be searched without its data. */
function textOf(node) {
  if (node == null || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join(' ')
  if (isValidElement(node)) return [node.props.title, node.props.children].map(textOf).join(' ')
  return ''
}

// The rows come as children; past one page they get a search box and pages.
function Table({ head, children, empty }) {
  const rows = Children.toArray(children)
  const table = useTable(rows, { text: (row) => [textOf(row)] })
  return (
    <div className="table-wrap">
      {rows.length > 10 && <TableSearch table={table} placeholder="جستجو در این جدول" style={{ marginBottom: 10 }} />}
      <table>
        <thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{table.rows}</tbody>
      </table>
      {empty && <div className="empty">در این بازه داده‌ای نیست</div>}
      {!empty && rows.length > 0 && table.filtered.length === 0 && <div className="empty">ردیفی با این جستجو نیست</div>}
      {rows.length > 10 && <Pager table={table} />}
    </div>
  )
}

export default function AdminPageReport() {
  const today = new Date()
  const [filter, setFilter] = useState({
    from: isoDay(new Date(today.getTime() - 29 * 86400000)),
    to: isoDay(today),
    device: '',
    source: '',
    campaign: '',
    utmDate: '',
    path: '',
  })
  const [report, setReport] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const query = (f = filter) => new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString()

  async function load(next = filter) {
    setLoading(true)
    setError('')
    try {
      setReport(await api.get(`/analytics/pages?${query(next)}`))
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  // A click on a campaign, a date or a page narrows the whole report to it.
  function narrow(change) {
    const next = { ...filter, ...change }
    setFilter(next)
    load(next)
  }

  useEffect(() => {
    load()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const active = [
    filter.source && ['source', `منبع: ${filter.source === '-' ? 'بدون UTM' : filter.source}`],
    filter.campaign && ['campaign', `کمپین: ${filter.campaign === '-' ? 'بدون کمپین' : filter.campaign}`],
    filter.utmDate && ['utmDate', `تاریخ لینک: ${filter.utmDate === '-' ? 'بدون تاریخ' : utmDateLabel(filter.utmDate)}`],
    filter.path && ['path', `صفحه: ${filter.path}`],
  ].filter(Boolean)

  const totals = report?.totals || { views: 0, visitors: 0, utmVisitors: 0 }
  const orders = report?.orders || { paid: 0, revenue: 0, utmPaid: 0, utmRevenue: 0 }

  return (
    <>
      <div className="row-between mb-2" style={{ flexWrap: 'wrap', gap: 10 }}>
        <h2 style={{ fontSize: 24, fontWeight: 900 }}>بازدید صفحات و کمپین‌ها</h2>
        <a className="btn btn-outline btn-sm" href={`/api/analytics/pages/export?${query()}`} download>
          <FiDownload /> خروجی اکسل (صفحه × کمپین × تاریخ)
        </a>
      </div>

      <form className="card mb-2 row" style={{ flexWrap: 'wrap', gap: 8, alignItems: 'flex-end', textAlign: 'start' }} onSubmit={(e) => { e.preventDefault(); load() }}>
        <div style={{ display: 'grid', gap: 4 }}>
          <Label style={{ fontSize: 12 }}>از تاریخ</Label>
          <JalaliDateInput value={toJalali(filter.from)} onChange={(v) => setFilter({ ...filter, from: toIso(v) })} style={{ width: 140 }} />
        </div>
        <div style={{ display: 'grid', gap: 4 }}>
          <Label style={{ fontSize: 12 }}>تا تاریخ</Label>
          <JalaliDateInput value={toJalali(filter.to)} onChange={(v) => setFilter({ ...filter, to: toIso(v) })} style={{ width: 140 }} />
        </div>
        <FilterSelect
          label="دستگاه"
          value={filter.device}
          onChange={(device) => setFilter({ ...filter, device })}
          allLabel="همه دستگاه‌ها"
          width={140}
          options={[{ value: 'mobile', label: 'موبایل' }, { value: 'tablet', label: 'تبلت' }, { value: 'desktop', label: 'دسکتاپ' }]}
        />
        <FilterSelect
          label="کمپین"
          value={filter.campaign}
          onChange={(campaign) => setFilter({ ...filter, campaign })}
          allLabel="همه کمپین‌ها"
          noneLabel="بدون کمپین"
          options={report?.options.campaign || []}
        />
        <FilterSelect
          label="تاریخ لینک (utm_date)"
          value={filter.utmDate}
          onChange={(utmDate) => setFilter({ ...filter, utmDate })}
          allLabel="همه تاریخ‌های لینک"
          noneLabel="بدون utm_date"
          options={report?.options.utmDate || []}
          render={utmDateLabel}
        />
        <FilterSelect
          label="منبع"
          value={filter.source}
          onChange={(source) => setFilter({ ...filter, source })}
          allLabel="همه منابع"
          noneLabel="بدون UTM"
          options={report?.options.source || []}
        />
        <div style={{ display: 'grid', gap: 4 }}>
          <Label htmlFor="page-filter" style={{ fontSize: 12 }}>صفحه</Label>
          <Input id="page-filter" placeholder="/questionnaire" value={filter.path} onChange={(e) => setFilter({ ...filter, path: e.target.value })} style={{ width: 200 }} dir="ltr" />
        </div>
        <button className="btn btn-gold btn-sm" disabled={loading}><FiSearch /> {loading ? 'در حال بارگذاری…' : 'نمایش'}</button>
      </form>

      {active.length > 0 && (
        <div className="row mb-2" style={{ gap: 6, flexWrap: 'wrap' }}>
          {active.map(([key, label]) => (
            <button key={key} type="button" className="badge badge-gold" style={{ cursor: 'pointer' }} onClick={() => narrow({ [key]: '' })} title="حذف این فیلتر">
              {label} <FiX style={{ verticalAlign: -2 }} />
            </button>
          ))}
        </div>
      )}

      {error && <div className="alert alert-error">{error}</div>}

      {report && (
        <div className="qviz" style={{ display: 'grid', gap: 16 }}>
          <div className="card" style={{ fontSize: 12.5, lineHeight: 1.9, background: 'var(--bg-2)', textAlign: 'start', padding: 14 }}>
            <FiInfo style={{ verticalAlign: -2, color: 'var(--gold)' }} /> همه صفحات عمومی سایت شمرده می‌شوند. «بازدیدکننده» یک مرورگر است که در بازه انتخاب‌شده یک بار شمرده می‌شود.
            کمپین و تاریخ لینک از لینکی می‌آیند که بازدیدکننده با آن وارد شده (utm_campaign و utm_date، مثل <span dir="ltr">utm_date=1405_09_10</span>) و تا ۳۰ روز روی بازدیدهای بعدی او هم می‌مانند.
            روی هر کمپین، تاریخ یا صفحه بزنید تا کل گزارش به آن محدود شود.
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12 }}>
            {[
              ['بازدیدکننده یکتا', fa(totals.visitors)],
              ['بازدید صفحه', fa(totals.views)],
              ['بازدیدکننده با UTM', `${fa(totals.utmVisitors)} (${pct(totals.utmVisitors, totals.visitors)})`],
              ['کمپین‌ها', fa(report.byCampaign.filter((c) => c.campaign).length)],
              ['سفارش پرداخت‌شده', fa(orders.paid)],
              ['مبلغ پرداخت‌شده', money(orders.revenue)],
              ['پرداخت از لینک UTM', `${money(orders.utmRevenue)} (${pct(orders.utmRevenue, orders.revenue)})`],
            ].map(([label, value]) => (
              <div key={label} className="card" style={{ padding: 14, textAlign: 'start' }}>
                <div className="muted" style={{ fontSize: 12 }}>{label}</div>
                <div style={{ fontSize: 22, fontWeight: 900 }}>{value}</div>
              </div>
            ))}
          </div>

          <Panel title="روند روزانه" sub="بازدیدکنندگان هر روز (تقویم تهران)، و آن‌هایی که با لینک UTM آمده‌اند">
            <div className="qviz-legend" style={{ marginBottom: 10 }}>
              <span><i style={{ background: 'var(--viz-started)' }} />همه بازدیدکنندگان</span>
              <span><i style={{ background: 'var(--viz-completed)' }} />با UTM</span>
            </div>
            {report.daily.length ? (
              <Columns
                buckets={report.daily}
                series={[{ key: 'visitors', color: 'var(--viz-started)' }, { key: 'utmVisitors', color: 'var(--viz-completed)' }]}
                axisEvery={Math.ceil(report.daily.length / 8)}
                axisLabel={(b) => dayLabel(b.day)}
                readout={(b, rich) => rich
                  ? <><strong>{dayLabel(b.day, { weekday: 'long', month: 'long', day: 'numeric' })}</strong> — بازدیدکننده: <strong>{fa(b.visitors)}</strong> · با UTM: <strong>{fa(b.utmVisitors)}</strong> · بازدید: <strong>{fa(b.views)}</strong></>
                  : `${dayLabel(b.day)}: ${fa(b.visitors)} بازدیدکننده، ${fa(b.utmVisitors)} با UTM`}
              />
            ) : <div className="empty">در این بازه داده‌ای نیست</div>}
          </Panel>

          <Panel title="به تفکیک کمپین" sub="همه کمپین‌های سایت در این بازه (utm_campaign)">
            <Table head={['کمپین', 'منبع‌ها', 'تاریخ‌های لینک', 'بازدیدکننده', 'بازدید', 'صفحه‌ها', 'سفارش پرداخت‌شده', 'مبلغ', 'اولین / آخرین روز']} empty={!report.byCampaign.length}>
              {report.byCampaign.map((c) => (
                <tr key={c.campaign || '-'} style={{ cursor: 'pointer' }} onClick={() => narrow({ campaign: c.campaign || '-' })}>
                  <td dir="ltr" style={{ textAlign: 'start' }}>{c.campaign ? <strong>{c.campaign}</strong> : none}</td>
                  <td><List values={c.sources} /></td>
                  <td><List values={c.dates} render={utmDateLabel} /></td>
                  <td><strong>{fa(c.visitors)}</strong></td>
                  <td>{fa(c.views)}</td>
                  <td>{fa(c.pages)}</td>
                  <td>{fa(c.paidOrders)}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>{money(c.revenue)}</td>
                  <td style={{ whiteSpace: 'nowrap', fontSize: 12 }}>{dayLabel(c.firstDay)} — {dayLabel(c.lastDay)}</td>
                </tr>
              ))}
            </Table>
          </Panel>

          <Panel title="به تفکیک تاریخ لینک" sub="utm_date هر لینک، جدیدترین اول">
            <Table head={['تاریخ لینک', 'کمپین‌ها', 'بازدیدکننده', 'بازدید', 'صفحه‌ها', 'سفارش پرداخت‌شده', 'مبلغ']} empty={!report.byUtmDate.length}>
              {report.byUtmDate.map((d) => (
                <tr key={d.utmDate || '-'} style={{ cursor: 'pointer' }} onClick={() => narrow({ utmDate: d.utmDate || '-' })}>
                  <td>{d.utmDate ? <strong title={d.utmDate}>{utmDateLabel(d.utmDate)}</strong> : <span className="muted">بدون utm_date</span>}</td>
                  <td><List values={d.campaigns} /></td>
                  <td><strong>{fa(d.visitors)}</strong></td>
                  <td>{fa(d.views)}</td>
                  <td>{fa(d.pages)}</td>
                  <td>{fa(d.paidOrders)}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>{money(d.revenue)}</td>
                </tr>
              ))}
            </Table>
          </Panel>

          <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 380px), 1fr))', gap: 16 }}>
            <Panel title="کمپین × تاریخ لینک" sub="هر لینک منتشرشده: کمپین و utm_date آن">
              <Table head={['کمپین', 'تاریخ لینک', 'بازدیدکننده', 'بازدید', 'پرداخت', 'مبلغ']} empty={!report.campaignByDate.length}>
                {report.campaignByDate.map((r) => (
                  <tr key={`${r.campaign}|${r.utmDate}`} style={{ cursor: 'pointer' }} onClick={() => narrow({ campaign: r.campaign || '-', utmDate: r.utmDate || '-' })}>
                    <td dir="ltr" style={{ textAlign: 'start' }}>{r.campaign || none}</td>
                    <td>{utmDateLabel(r.utmDate)}</td>
                    <td><strong>{fa(r.visitors)}</strong></td>
                    <td>{fa(r.views)}</td>
                    <td>{fa(r.paidOrders)}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>{money(r.revenue)}</td>
                  </tr>
                ))}
              </Table>
            </Panel>

            <Panel title="کمپین × روز" sub="بازدیدکنندگان هر کمپین در هر روز تقویم">
              <Table head={['روز', 'کمپین', 'بازدیدکننده', 'بازدید']} empty={!report.campaignByDay.length}>
                {report.campaignByDay.map((r) => (
                  <tr key={`${r.day}|${r.campaign}`} style={{ cursor: 'pointer' }} onClick={() => narrow({ campaign: r.campaign, from: r.day, to: r.day })}>
                    <td style={{ whiteSpace: 'nowrap' }}>{dayLabel(r.day, { weekday: 'short', month: 'short', day: 'numeric' })}</td>
                    <td dir="ltr" style={{ textAlign: 'start' }}>{r.campaign}</td>
                    <td><strong>{fa(r.visitors)}</strong></td>
                    <td>{fa(r.views)}</td>
                  </tr>
                ))}
              </Table>
            </Panel>
          </div>

          <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 380px), 1fr))', gap: 16 }}>
            <Panel title="صفحات" sub="«ورود» یعنی بازدید آن بازدیدکننده از همین صفحه شروع شده است؛ «زمان» میانگین زمانی است که هر بازدیدکننده صفحه را باز و جلوی چشم داشته، و «اسکرول» میانگین بیشترین عمقی که پایین رفته">
              <Table head={['صفحه', 'بازدیدکننده', 'بازدید', 'ورود', 'زمان', 'اسکرول']} empty={!report.pages.length}>
                {report.pages.map((p) => (
                  <tr key={p.path}>
                    <td dir="ltr" style={{ textAlign: 'start', maxWidth: 320, wordBreak: 'break-all' }}>
                      <button type="button" className="btn-link" style={{ background: 'none', border: 0, color: 'inherit', cursor: 'pointer', padding: 0, textAlign: 'start' }} onClick={() => narrow({ path: p.path })} title="محدود کردن گزارش به این صفحه">
                        {p.path}
                      </button>{' '}
                      <a href={p.path} target="_blank" rel="noreferrer" className="muted" style={{ fontSize: 11 }}>↗</a>
                    </td>
                    <td><strong>{fa(p.visitors)}</strong></td>
                    <td>{fa(p.views)}</td>
                    <td>{fa(p.entries)}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>{duration(p.avgSec)}</td>
                    <td>{p.avgScroll == null ? '—' : `${fa(p.avgScroll)}٪`}</td>
                  </tr>
                ))}
              </Table>
            </Panel>

            <Panel title="منبع‌ها" sub="utm_source / utm_medium">
              <HBars
                total={totals.visitors}
                rows={report.bySource.map((s) => ({ key: `${s.source}|${s.medium}`, label: s.source ? `${s.source}${s.medium ? ` / ${s.medium}` : ''}` : 'بدون UTM', count: s.visitors }))}
              />
            </Panel>
          </div>

          <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 380px), 1fr))', gap: 16 }}>
            <Panel title="کلیک‌ها" sub="لینک‌ها و دکمه‌ها: تماس، واتساپ، تلگرام، اینستاگرام، لینک‌های بیرونی، دانلود و ناوبری داخل سایت">
              <Table head={['نوع', 'متن', 'مقصد', 'بازدیدکننده', 'کلیک']} empty={!report.clicks?.length}>
                {(report.clicks || []).map((c) => (
                  <tr key={`${c.kind}|${c.label}|${c.target}`}>
                    <td style={{ whiteSpace: 'nowrap' }}>{CLICK_KIND[c.kind] || c.kind}</td>
                    <td style={{ maxWidth: 220 }}>{c.label || '—'}</td>
                    <td dir="ltr" style={{ textAlign: 'start', maxWidth: 260, wordBreak: 'break-all', fontSize: 12 }}>{c.target || '—'}</td>
                    <td><strong>{fa(c.visitors)}</strong></td>
                    <td>{fa(c.clicks)}</td>
                  </tr>
                ))}
              </Table>
            </Panel>

            <Panel title="فرم‌ها" sub="بازدیدکنندگانی که فرم را شروع کردند، فرستادند، یا نیمه‌کاره رها کردند">
              <Table head={['فرم', 'صفحه', 'شروع', 'ارسال', 'رها شده', 'نرخ ارسال']} empty={!report.forms?.length}>
                {(report.forms || []).map((f) => (
                  <tr key={`${f.form}|${f.path}`}>
                    <td>{f.form || '—'}</td>
                    <td dir="ltr" style={{ textAlign: 'start', wordBreak: 'break-all' }}>{f.path}</td>
                    <td><strong>{fa(f.started)}</strong></td>
                    <td>{fa(f.submitted)}</td>
                    <td>{fa(f.abandoned)}</td>
                    <td>{pct(f.submitted, f.started)}</td>
                  </tr>
                ))}
              </Table>
            </Panel>
          </div>

          <Panel title="صفحه × کمپین × تاریخ لینک" sub="ریزترین سطح؛ خروجی اکسل همین جدول است (بدون محدودیت تعداد ردیف)">
            <Table head={['صفحه', 'منبع', 'کمپین', 'تاریخ لینک', 'محتوا', 'بازدیدکننده', 'بازدید']} empty={!report.matrix.length}>
              {report.matrix.map((r) => (
                <tr key={`${r.path}|${r.source}|${r.medium}|${r.campaign}|${r.utmDate}|${r.content}`}>
                  <td dir="ltr" style={{ textAlign: 'start', wordBreak: 'break-all' }}>{r.path}</td>
                  <td dir="ltr" style={{ textAlign: 'start' }}>{r.source || '—'}{r.medium ? ` / ${r.medium}` : ''}</td>
                  <td dir="ltr" style={{ textAlign: 'start' }}>{r.campaign || '—'}</td>
                  <td>{utmDateLabel(r.utmDate)}</td>
                  <td dir="ltr" style={{ textAlign: 'start' }}>{r.content || '—'}</td>
                  <td><strong>{fa(r.visitors)}</strong></td>
                  <td>{fa(r.views)}</td>
                </tr>
              ))}
            </Table>
          </Panel>
        </div>
      )}
    </>
  )
}
