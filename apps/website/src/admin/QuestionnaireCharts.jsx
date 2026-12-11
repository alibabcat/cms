'use client'

import { useEffect, useMemo, useState } from 'react'
import { api } from '@/lib/api.js'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

// The charts above the questionnaire table. Colours are roles from `.qviz` in
// globals.css; every value a hover shows is also printed or in the table.

const fa = (n) => (n === null || n === undefined ? '—' : Number(n).toLocaleString('fa-IR'))
const pct = (part, whole) => (whole > 0 ? Math.round((part / whole) * 100) : 0)
const shortDay = (day) => new Date(`${day}T12:00:00Z`).toLocaleDateString('fa-IR', { month: 'short', day: 'numeric', timeZone: 'Asia/Tehran' })
const longDay = (day) => new Date(`${day}T12:00:00Z`).toLocaleDateString('fa-IR', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'Asia/Tehran' })

const RANGES = [
  { days: 30, label: '۳۰ روز' },
  { days: 90, label: '۹۰ روز' },
  { days: 365, label: 'یک سال' },
]

const TEMPERATURES = [
  { key: 'HOT', label: 'داغ', color: 'var(--viz-hot)' },
  { key: 'WARM', label: 'گرم', color: 'var(--viz-warm)' },
  { key: 'LUKEWARM', label: 'نیمه‌گرم', color: 'var(--viz-lukewarm)' },
  { key: 'COLD', label: 'سرد', color: 'var(--viz-cold)' },
]

const STATUS_ROWS = [
  { key: 'COMPLETED', label: 'تکمیل‌شده' },
  { key: 'IN_PROGRESS', label: 'در حال پاسخ' },
  { key: 'ABANDONED', label: 'رهاشده' },
]

const CRM_ROWS = [
  { key: 'SYNCED', label: 'ارسال شد' },
  { key: 'PENDING', label: 'در انتظار' },
  { key: 'SKIPPED', label: 'تنظیم نشده / بدون تماس' },
  { key: 'FAILED', label: 'ناموفق' },
  { key: 'INVALID', label: 'رد شده' },
]

const SECTION = { profile: 'پروفایل', education: 'آزمون', sales: 'آمادگی خرید' }

export function Panel({ title, sub, action, children, style }) {
  return (
    <section className="qviz-panel" style={style}>
      <div className="row-between" style={{ gap: 10, alignItems: 'flex-start', marginBottom: 14, flexWrap: 'wrap' }}>
        <div>
          <h3>{title}</h3>
          {sub && <div className="qviz-sub">{sub}</div>}
        </div>
        {action}
      </div>
      {children}
    </section>
  )
}

/**
 * Vertical columns, one per bucket; each bucket may hold more than one series
 * side by side. Hover or focus a column to read its values below the chart.
 */
export function Columns({ buckets, series, axisLabel, readout, height = 170, axisEvery = 1 }) {
  const [hover, setHover] = useState(null)
  const max = Math.max(1, ...buckets.flatMap((b) => series.map((s) => b[s.key] || 0)))
  const shown = hover !== null ? buckets[hover] : null
  return (
    <div>
      <div className="qviz-cols" style={{ height }} onMouseLeave={() => setHover(null)}>
        {buckets.map((b, i) => (
          <div
            key={i}
            className="qviz-col"
            tabIndex={0}
            aria-label={readout(b)}
            onMouseEnter={() => setHover(i)}
            onFocus={() => setHover(i)}
            onBlur={() => setHover(null)}
          >
            {series.map((s) => (
              <span key={s.key} style={{ height: `${((b[s.key] || 0) / max) * 100}%`, background: s.color }} />
            ))}
          </div>
        ))}
      </div>
      <div className="qviz-axis" aria-hidden="true">
        {buckets.map((b, i) => (
          <span key={i}>{i % axisEvery === 0 ? axisLabel(b) : ''}</span>
        ))}
      </div>
      <div className="qviz-readout" aria-live="polite">
        {shown ? readout(shown, true) : 'برای دیدن عددها روی یک ستون بروید.'}
      </div>
    </div>
  )
}

export function HBars({ rows, total }) {
  const max = Math.max(1, ...rows.map((r) => r.count))
  return (
    <div style={{ display: 'grid', gap: 9 }}>
      {rows.map((r) => (
        <div key={r.key} className="qviz-hbar" title={`${r.label}: ${fa(r.count)}`}>
          <span style={{ fontWeight: r.strong ? 800 : undefined, color: r.strong ? 'var(--green)' : undefined }}>{r.label}</span>
          <div className="qviz-track" aria-hidden="true">
            <span style={{ width: `${(r.count / max) * 100}%`, background: r.color }} />
          </div>
          <span className="qviz-val">
            <strong>{fa(r.count)}</strong>
            {total ? <span className="muted"> · {fa(pct(r.count, total))}٪</span> : null}
          </span>
        </div>
      ))}
    </div>
  )
}

function TemperatureSplit({ counts }) {
  const total = TEMPERATURES.reduce((sum, t) => sum + (counts[t.key] || 0), 0)
  if (!total) return <p className="muted" style={{ fontSize: 13 }}>هنوز پرسشنامهٔ تکمیل‌شده‌ای نیست.</p>
  return (
    <>
      <div className="qviz-stack" role="img" aria-label={TEMPERATURES.map((t) => `${t.label} ${fa(counts[t.key])}`).join('، ')}>
        {TEMPERATURES.filter((t) => counts[t.key]).map((t) => (
          <span key={t.key} style={{ width: `${(counts[t.key] / total) * 100}%`, background: t.color }} title={`${t.label}: ${fa(counts[t.key])} (${fa(pct(counts[t.key], total))}٪)`} />
        ))}
      </div>
      <div className="qviz-legend" style={{ marginTop: 12 }}>
        {TEMPERATURES.map((t) => (
          <span key={t.key}>
            <i style={{ background: t.color }} />
            {t.label} <strong style={{ color: 'var(--text)' }}>{fa(counts[t.key])}</strong> ({fa(pct(counts[t.key], total))}٪)
          </span>
        ))}
      </div>
    </>
  )
}

export default function QuestionnaireCharts({ refreshKey }) {
  const [days, setDays] = useState(30)
  const [stats, setStats] = useState(null)
  const [error, setError] = useState('')
  const [questionId, setQuestionId] = useState(null)

  useEffect(() => {
    let live = true
    setError('')
    api.get(`/questionnaire/admin/stats?days=${days}`)
      .then((data) => live && setStats(data))
      .catch((e) => live && setError(e.message))
    return () => { live = false }
  }, [days, refreshKey])

  // A year of days is too many columns: fold the trend into weeks past 90 days.
  const trend = useMemo(() => {
    if (!stats) return []
    if (stats.daily.length <= 90) return stats.daily.map((d) => ({ ...d, label: shortDay(d.day), title: longDay(d.day) }))
    const weeks = []
    for (let i = 0; i < stats.daily.length; i += 7) {
      const slice = stats.daily.slice(i, i + 7)
      weeks.push({
        started: slice.reduce((s, d) => s + d.started, 0),
        completed: slice.reduce((s, d) => s + d.completed, 0),
        label: shortDay(slice[0].day),
        title: `هفتهٔ ${shortDay(slice[0].day)} تا ${shortDay(slice.at(-1).day)}`,
      })
    }
    return weeks
  }, [stats])

  if (error) return <div className="alert alert-error">{error}</div>
  if (!stats) return <div className="qviz-panel muted mb-2" style={{ fontSize: 13 }}>در حال بارگذاری نمودارها...</div>

  const question = stats.questions.find((q) => q.id === questionId) || stats.questions[0]
  const periodStarted = trend.reduce((s, b) => s + b.started, 0)
  const periodCompleted = trend.reduce((s, b) => s + b.completed, 0)
  const unfinished = (stats.status.IN_PROGRESS || 0) + (stats.status.ABANDONED || 0)
  const worstStop = stats.dropoff.reduce((top, d) => (d.count > (top?.count || 0) ? d : top), null)

  return (
    <div className="qviz mb-2" style={{ display: 'grid', gap: 16 }}>
      <Panel
        title="روند شروع و تکمیل پرسشنامه"
        sub={`در این بازه: ${fa(periodStarted)} شروع، ${fa(periodCompleted)} تکمیل (${fa(pct(periodCompleted, periodStarted))}٪)`}
        action={
          <div className="row" style={{ gap: 6 }}>
            {RANGES.map((r) => (
              <button key={r.days} type="button" onClick={() => setDays(r.days)} className={`btn btn-sm ${days === r.days ? 'btn-gold' : 'btn-outline'}`}>
                {r.label}
              </button>
            ))}
          </div>
        }
      >
        <div className="qviz-legend" style={{ marginBottom: 10 }}>
          <span><i style={{ background: 'var(--viz-started)' }} />شروع‌شده</span>
          <span><i style={{ background: 'var(--viz-completed)' }} />تکمیل‌شده</span>
        </div>
        <Columns
          buckets={trend}
          series={[
            { key: 'started', color: 'var(--viz-started)' },
            { key: 'completed', color: 'var(--viz-completed)' },
          ]}
          axisEvery={Math.ceil(trend.length / 8)}
          axisLabel={(b) => b.label}
          readout={(b, rich) => rich
            ? <><strong>{b.title}</strong> — شروع: <strong>{fa(b.started)}</strong> · تکمیل: <strong>{fa(b.completed)}</strong></>
            : `${b.title}: ${fa(b.started)} شروع، ${fa(b.completed)} تکمیل`}
        />
      </Panel>

      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 16 }}>
        <Panel
          title="دمای سرنخ‌ها"
          sub={`از ${fa(stats.status.COMPLETED)} پرسشنامهٔ تکمیل‌شده · میانگین امتیاز کل ${fa(stats.averages.combined)}، آموزشی ${fa(stats.averages.education)}، فروش ${fa(stats.averages.sales)}`}
        >
          <TemperatureSplit counts={stats.temperature} />
        </Panel>

        <Panel title="وضعیت پرسشنامه‌ها" sub={`از ${fa(stats.total)} پرسشنامه`}>
          <HBars total={stats.total} rows={STATUS_ROWS.map((s) => ({ ...s, count: stats.status[s.key] || 0 }))} />
        </Panel>

        <Panel title="ارسال به CRM" sub="نتیجهٔ آخرین ارسال هر پرسشنامه">
          <HBars total={stats.total} rows={CRM_ROWS.map((s) => ({ ...s, count: stats.crm[s.key] || 0 }))} />
        </Panel>

        {stats.sources && (
          <Panel title="منبع ورود (UTM)" sub="پرسشنامه‌های شروع‌شده به تفکیک utm_source، و تعداد تکمیل‌شدهٔ هر منبع">
            <HBars
              total={stats.total}
              rows={stats.sources.map((r) => ({
                key: r.source || '-',
                label: `${r.source === '' ? 'بدون UTM' : r.source === '(other)' ? 'سایر منابع' : r.source} · ${fa(r.completed)} تکمیل`,
                count: r.started,
              }))}
            />
          </Panel>
        )}
      </div>

      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 16 }}>
        <Panel title="توزیع امتیاز کل" sub="پرسشنامه‌های تکمیل‌شده، در بازه‌های ۱۰ امتیازی">
          <Columns
            height={150}
            buckets={stats.scoreBins}
            series={[{ key: 'count', color: 'var(--viz-bar)' }]}
            axisLabel={(b) => fa(b.from)}
            readout={(b, rich) => rich
              ? <>امتیاز <strong>{fa(b.from)} تا {fa(b.to)}</strong>: <strong>{fa(b.count)}</strong> نفر</>
              : `امتیاز ${fa(b.from)} تا ${fa(b.to)}: ${fa(b.count)} نفر`}
          />
        </Panel>

        <Panel
          title="محل رهاکردن پرسشنامه"
          sub={unfinished
            ? `${fa(unfinished)} پرسشنامهٔ ناتمام${worstStop?.count ? ` · بیشترین توقف روی سؤال ${fa(worstStop.question)}` : ''}`
            : 'پرسشنامهٔ ناتمامی نیست'}
        >
          <Columns
            height={150}
            buckets={stats.dropoff}
            series={[{ key: 'count', color: 'var(--viz-bar)' }]}
            axisEvery={2}
            axisLabel={(b) => fa(b.question)}
            readout={(b, rich) => rich
              ? <>توقف روی سؤال <strong>{fa(b.question)}</strong>: <strong>{fa(b.count)}</strong> نفر</>
              : `توقف روی سؤال ${fa(b.question)}: ${fa(b.count)} نفر`}
          />
        </Panel>
      </div>

      <Panel
        title="پاسخ‌ها به هر سؤال"
        sub={`${fa(question.answered)} نفر به این سؤال پاسخ داده‌اند${question.type === 'multi' ? ' · چندگزینه‌ای: درصدها از تعداد پاسخ‌دهندگان است' : ''}`}
        action={
          <Select value={String(question.id)} onValueChange={(v) => setQuestionId(Number(v))}>
            <SelectTrigger style={{ width: 360, maxWidth: '100%' }} aria-label="انتخاب سؤال">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {stats.questions.map((q) => (
                <SelectItem key={q.id} value={String(q.id)}>
                  {fa(q.id)}. [{SECTION[q.section] || q.section}] {q.question}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        }
      >
        <p style={{ fontSize: 13.5, marginTop: 0, marginBottom: 12 }}>{question.question}</p>
        <HBars
          total={question.answered}
          rows={question.options.map((o, i) => ({
            key: i,
            label: question.correctIndex === i ? `✓ ${o.label}` : o.label,
            count: o.count,
            strong: question.correctIndex === i,
          }))}
        />
        {question.correctIndex !== null && (
          <div className="muted" style={{ fontSize: 12, marginTop: 10 }}>
            گزینهٔ علامت‌خورده پاسخ صحیح است · {fa(pct(question.options[question.correctIndex]?.count || 0, question.answered))}٪ درست پاسخ داده‌اند
          </div>
        )}
      </Panel>
    </div>
  )
}
