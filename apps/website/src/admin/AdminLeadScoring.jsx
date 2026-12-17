'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { api } from '@/lib/api.js'
import { Input } from '@/components/ui/input'
import { FiSave, FiRotateCcw, FiRefreshCw, FiEye, FiThermometer } from 'react-icons/fi'

// How leads are scored (server lib/lead-settings.js): the questionnaire's weighting and
// temperature thresholds, and the points each thing a person does on the site is worth.
// «محاسبهٔ دوباره» scores every stored questionnaire again with the saved settings and
// sends each changed one to the CRM (server services/lead-recompute.js).

const TEMP_LABEL = { HOT: 'داغ', WARM: 'گرم', LUKEWARM: 'نیمه‌گرم', COLD: 'سرد', '—': 'بدون دما' }
const fa = (n) => (n === null || n === undefined ? '—' : Number(n).toLocaleString('fa-IR'))

function NumberField({ label, value, onChange, min = 0, max = 100, hint, suffix }) {
  return (
    <div className="field">
      <label>{label}</label>
      <div className="row" style={{ gap: 8, alignItems: 'center' }}>
        <Input type="number" min={min} max={max} value={value} onChange={(e) => onChange(e.target.value === '' ? '' : Number(e.target.value))} style={{ maxWidth: 120 }} dir="ltr" />
        {suffix && <span className="muted">{suffix}</span>}
      </div>
      {hint && <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>{hint}</div>}
    </div>
  )
}

export default function AdminLeadScoring() {
  const [meta, setMeta] = useState(null) // { defaults, signals }
  const [saved, setSaved] = useState(null)
  const [form, setForm] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState('')
  const [preview, setPreview] = useState(null)
  const [status, setStatus] = useState(null)

  useEffect(() => {
    api
      .get('/leads/admin/settings')
      .then((r) => {
        setMeta({ defaults: r.defaults, signals: r.signals })
        setSaved(r.settings)
        setForm(r.settings)
      })
      .catch((e) => setError(e.message))
    refreshStatus()
  }, [])

  // While leads wait to go to the CRM, show how many are left.
  // While a CRM correction or push runs, follow its progress.
  useEffect(() => {
    if (!status?.questionnaires?.running && !status?.leadScores?.running) return
    const t = setTimeout(refreshStatus, 3000)
    return () => clearTimeout(t)
  }, [status])

  function refreshStatus() {
    api.get('/leads/admin/crm-status').then(setStatus).catch(() => {})
  }

  if (!form || !meta) return error ? <div className="alert alert-error">{error}</div> : null

  const dirty = JSON.stringify(form) !== JSON.stringify(saved)
  const q = form.questionnaire
  const l = form.lead
  const setQ = (k, v) => setForm({ ...form, questionnaire: { ...q, [k]: v } })
  const setL = (k, v) => setForm({ ...form, lead: { ...l, [k]: v } })
  const setSignal = (key, k, v) => setForm({ ...form, lead: { ...l, signals: { ...l.signals, [key]: { ...l.signals[key], [k]: v } } } })

  async function save() {
    setBusy('save')
    setError('')
    setNotice('')
    try {
      const r = await api.put('/leads/admin/settings', form)
      setSaved(r.settings)
      setForm(r.settings)
      setPreview(null)
      setNotice(
        r.settings.questionnaire.educationWeight !== saved.questionnaire.educationWeight ||
          ['hot', 'warm', 'lukewarm'].some((k) => r.settings.questionnaire[k] !== saved.questionnaire[k])
          ? 'ذخیره شد. تنظیمات پرسشنامه فقط روی پرسشنامه‌های جدید اثر دارد؛ برای قبلی‌ها «محاسبهٔ دوباره» را بزنید.'
          : 'ذخیره شد. امتیاز لیدها از همین حالا با تنظیمات تازه حساب می‌شود.',
      )
    } catch (e) {
      setError(e.message)
    }
    setBusy('')
  }

  async function recompute(dryRun) {
    if (!dryRun && !window.confirm(`امتیاز همهٔ پرسشنامه‌ها دوباره حساب شود و ${fa(preview?.crmUpdates)} لید در CRM به‌روز شود؟`)) return
    setBusy(dryRun ? 'preview' : 'run')
    setError('')
    setNotice('')
    try {
      const r = await api.post('/leads/admin/recompute', { dryRun })
      if (dryRun) setPreview(r)
      else {
        setPreview(null)
        setNotice(`${fa(r.changed)} پرسشنامه دوباره امتیاز گرفت؛ ${fa(r.crmUpdates)} لید در CRM در حال به‌روزرسانی است.`)
        refreshStatus()
      }
    } catch (e) {
      setError(e.message)
    }
    setBusy('')
  }

  async function crmAction(path, confirmText, done) {
    if (confirmText && !window.confirm(confirmText)) return
    setBusy(path)
    setError('')
    setNotice('')
    try {
      const r = await api.post(`/leads/admin/${path}`, {})
      setNotice(done(r))
      setTimeout(refreshStatus, 500)
    } catch (e) {
      setError(e.message)
    }
    setBusy('')
  }

  const qs = status?.questionnaires
  const ls = status?.leadScores
  const moves = preview ? Object.entries(preview.temperatureMoves).sort((a, b) => b[1] - a[1]) : []

  return (
    <>
      <div className="row-between" style={{ marginBottom: 20, flexWrap: 'wrap', gap: 12 }}>
        <h2 style={{ fontSize: 24, fontWeight: 900 }}>تنظیمات امتیاز لید</h2>
        <Link href="/admin/leads" className="btn btn-outline btn-sm"><FiThermometer /> لیدهای داغ</Link>
      </div>
      {error && <div className="alert alert-error">{error}</div>}
      {notice && <div className="alert alert-ok">{notice}</div>}

      <div className="card mb-2" style={{ maxWidth: 760, textAlign: 'right' }}>
        <h3 style={{ marginBottom: 8, fontSize: 17, color: 'var(--gold)' }}>دمای پرسشنامه</h3>
        <p className="muted" style={{ fontSize: 13, marginBottom: 16, lineHeight: 1.9 }}>
          امتیاز کل پرسشنامه از امتیاز آزمون دانش و امتیاز آمادگی خرید ساخته می‌شود. سهم هر کدام را اینجا تعیین کنید.
        </p>
        <div className="field">
          <label>سهم امتیاز دانش در امتیاز کل</label>
          <input type="range" min={0} max={100} step={5} value={q.educationWeight || 0} onChange={(e) => setQ('educationWeight', Number(e.target.value))} style={{ width: '100%' }} />
          <div className="row-between" style={{ fontSize: 13.5 }}>
            <span>دانش: <strong>{fa(q.educationWeight)}٪</strong></span>
            <span>آمادگی خرید: <strong>{fa(100 - (Number(q.educationWeight) || 0))}٪</strong></span>
          </div>
        </div>
        <div className="field-row">
          <NumberField label="داغ از امتیاز" value={q.hot} onChange={(v) => setQ('hot', v)} min={1} />
          <NumberField label="گرم از امتیاز" value={q.warm} onChange={(v) => setQ('warm', v)} min={1} />
          <NumberField label="نیمه‌گرم از امتیاز" value={q.lukewarm} onChange={(v) => setQ('lukewarm', v)} hint="کمتر از این: سرد" />
        </div>
      </div>

      <div className="card mb-2" style={{ maxWidth: 760, textAlign: 'right' }}>
        <h3 style={{ marginBottom: 8, fontSize: 17, color: 'var(--gold)' }}>امتیاز لید از رفتار</h3>
        <p className="muted" style={{ fontSize: 13, marginBottom: 16, lineHeight: 1.9 }}>
          هر کار، در روزی که انجام شده، این مقدار امتیاز دارد و با گذشت زمان کم می‌شود. «حداکثر دفعات» یعنی چند بار از آن کار حساب شود. جمع امتیازها حداکثر ۱۰۰ است.
        </p>
        <div className="table-wrap mb-2">
          <table>
            <thead>
              <tr>
                <th>کار</th>
                <th>امتیاز هر بار</th>
                <th>حداکثر دفعات</th>
              </tr>
            </thead>
            <tbody>
              {meta.signals.map((s) => (
                <tr key={s.key}>
                  <td>
                    {s.label}
                    {s.scaled && <div className="muted" style={{ fontSize: 11.5 }}>این عدد در امتیاز کل پرسشنامه ضرب می‌شود؛ پرسشنامهٔ ۵۰ امتیازی نصف آن را می‌گیرد</div>}
                  </td>
                  <td><Input type="number" min={0} max={100} dir="ltr" style={{ maxWidth: 90 }} value={l.signals[s.key].points} onChange={(e) => setSignal(s.key, 'points', e.target.value === '' ? '' : Number(e.target.value))} /></td>
                  <td><Input type="number" min={0} max={50} dir="ltr" style={{ maxWidth: 90 }} value={l.signals[s.key].max} onChange={(e) => setSignal(s.key, 'max', e.target.value === '' ? '' : Number(e.target.value))} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="field-row">
          <NumberField label="نیمه‌عمر امتیاز" suffix="روز" value={l.halfLifeDays} onChange={(v) => setL('halfLifeDays', v)} max={365} hint="بعد از این مدت، امتیاز هر کار نصف می‌شود (۰: کم نمی‌شود)" />
          <NumberField label="بازهٔ بررسی" suffix="روز" value={l.windowDays} onChange={(v) => setL('windowDays', v)} min={1} max={365} hint="کارهای قدیمی‌تر حساب نمی‌شوند" />
        </div>
        <div className="field-row">
          <NumberField label="داغ از امتیاز" value={l.hot} onChange={(v) => setL('hot', v)} min={1} />
          <NumberField label="گرم از امتیاز" value={l.warm} onChange={(v) => setL('warm', v)} hint="کمتر از این: سرد" />
          <NumberField label="حذف خریداران تا" suffix="روز" value={l.excludeBuyersDays} onChange={(v) => setL('excludeBuyersDays', v)} max={3650} hint="کسی که در این مدت پرداخت کرده در فهرست نیست (۰: همه)" />
        </div>
      </div>

      <div className="row mb-2" style={{ gap: 8, flexWrap: 'wrap' }}>
        <button type="button" className="btn btn-gold" disabled={!dirty || busy} onClick={save}>
          <FiSave /> {busy === 'save' ? 'در حال ذخیره...' : 'ذخیرهٔ تنظیمات'}
        </button>
        <button type="button" className="btn btn-outline" disabled={!dirty || busy} onClick={() => setForm(saved)}>بازگرداندن تغییرات</button>
        <button type="button" className="btn btn-outline" disabled={busy} onClick={() => setForm(JSON.parse(JSON.stringify(meta.defaults)))}>
          <FiRotateCcw /> مقادیر پیش‌فرض
        </button>
      </div>

      <div className="card" style={{ maxWidth: 760, textAlign: 'right' }}>
        <h3 style={{ marginBottom: 8, fontSize: 17, color: 'var(--gold)' }}>محاسبهٔ دوبارهٔ پرسشنامه‌های قبلی</h3>
        <p className="muted" style={{ fontSize: 13, marginBottom: 16, lineHeight: 1.9 }}>
          امتیاز و دمای همهٔ پرسشنامه‌ها با تنظیمات ذخیره‌شده دوباره حساب می‌شود و لید هر کسی که امتیازش عوض شده در CRM هم اصلاح می‌شود. فقط امتیازها عوض می‌شوند: لید به صف پیگیری برنمی‌گردد، کارشناسش تغییر نمی‌کند و فرم تازه‌ای روی آن ثبت نمی‌شود.
        </p>
        {dirty && <div className="alert alert-error">اول تنظیمات را ذخیره کنید؛ محاسبه با تنظیمات ذخیره‌شده انجام می‌شود.</div>}
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-outline" disabled={dirty || busy} onClick={() => recompute(true)}>
            <FiEye /> {busy === 'preview' ? 'در حال بررسی...' : 'پیش‌نمایش تغییرات'}
          </button>
          <button type="button" className="btn btn-gold" disabled={dirty || busy || !preview || !preview.changed} onClick={() => recompute(false)}>
            <FiRefreshCw /> {busy === 'run' ? 'در حال محاسبه...' : 'محاسبه و به‌روزرسانی CRM'}
          </button>
        </div>

        {preview && (
          <div style={{ marginTop: 16, fontSize: 13.5, lineHeight: 2 }}>
            <div>{fa(preview.checked)} پرسشنامه بررسی شد؛ <strong>{fa(preview.changed)}</strong> تغییر می‌کند و <strong>{fa(preview.crmUpdates)}</strong> لید در CRM به‌روز می‌شود.</div>
            {moves.length > 0 && (
              <div className="muted">
                تغییر دما: {moves.map(([k, n]) => {
                  const [from, to] = k.split('→')
                  return `${TEMP_LABEL[from] || from} ← ${TEMP_LABEL[to] || to}: ${fa(n)}`
                }).join(' · ')}
              </div>
            )}
          </div>
        )}

        {qs && (
          <div className={qs.error ? 'alert alert-error' : 'alert alert-ok'} style={{ marginTop: 16 }}>
            {qs.running ? 'در حال به‌روزرسانی CRM: ' : 'آخرین به‌روزرسانی CRM: '}
            {fa(qs.done)} از {fa(qs.total)} · {fa(qs.updated)} به‌روز شد
            {qs.notFound ? ` · ${fa(qs.notFound)} در CRM پیدا نشد` : ''}
            {qs.failed ? ` · ${fa(qs.failed)} ناموفق` : ''}
            {qs.error ? <div>{qs.error}</div> : null}
          </div>
        )}
        <div style={{ marginTop: 12 }}>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            disabled={!!busy || qs?.running}
            onClick={() => crmAction('crm-resend-scores', 'امتیاز فعلی همهٔ پرسشنامه‌هایی که در CRM هستند دوباره در CRM نوشته شود؟', (r) => `${fa(r.crmUpdates)} لید در CRM در حال به‌روزرسانی است.`)}
          >
            <FiRefreshCw /> ارسال دوبارهٔ امتیاز پرسشنامه‌ها به CRM
          </button>
          <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>اگر به‌روزرسانی CRM نیمه‌کاره ماند (CRM در دسترس نبود یا به‌روز نشده بود)، این دکمه امتیازهای فعلی را دوباره می‌فرستد.</div>
        </div>
      </div>

      <div className="card" style={{ maxWidth: 760, textAlign: 'right', marginTop: 16 }}>
        <h3 style={{ marginBottom: 8, fontSize: 17, color: 'var(--gold)' }}>امتیاز لید در CRM</h3>
        <p className="muted" style={{ fontSize: 13, marginBottom: 16, lineHeight: 1.9 }}>
          امتیاز لید سایت هر نیم ساعت روی لید همان شخص در CRM نوشته می‌شود (فیلدهای <span dir="ltr">site_lead_score</span>، <span dir="ltr">site_lead_temperature</span> و <span dir="ltr">site_lead_reasons</span>). فقط لیدهایی که دمایشان عوض شده یا امتیازشان دست‌کم ۵ واحد تغییر کرده دوباره نوشته می‌شوند. این کار لید را به صف پیگیری برنمی‌گرداند.
        </p>
        <label className="row" style={{ gap: 8, alignItems: 'center', cursor: 'pointer', marginBottom: 12 }}>
          <input type="checkbox" checked={!!l.pushToCrm} onChange={(e) => setL('pushToCrm', e.target.checked)} />
          <span>ارسال خودکار امتیاز لید به CRM (بعد از تغییر، «ذخیرهٔ تنظیمات» را بزنید)</span>
        </label>
        <button type="button" className="btn btn-outline btn-sm" disabled={!!busy || ls?.running} onClick={() => crmAction('push-lead-scores', '', () => 'ارسال امتیاز لیدها به CRM شروع شد.')}>
          <FiRefreshCw /> {ls?.running ? 'در حال ارسال...' : 'ارسال همین حالا'}
        </button>
        {ls?.at && (
          <div className={ls.error ? 'alert alert-error' : 'muted'} style={{ marginTop: 12, fontSize: 13 }}>
            آخرین ارسال: {new Date(ls.at).toLocaleString('fa-IR', { dateStyle: 'short', timeStyle: 'short' })}
            {ls.planned !== undefined ? ` · ${fa(ls.updated)} از ${fa(ls.planned)} به‌روز شد` : ''}
            {ls.notFound ? ` · ${fa(ls.notFound)} در CRM نبود` : ''}
            {ls.failed ? ` · ${fa(ls.failed)} ناموفق` : ''}
            {ls.error ? <div>{ls.error}</div> : null}
          </div>
        )}
      </div>
    </>
  )
}
