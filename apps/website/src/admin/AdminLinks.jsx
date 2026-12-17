'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { FiPlus, FiCopy, FiCheck, FiX, FiEdit2, FiBarChart2, FiLink, FiExternalLink, FiSearch } from 'react-icons/fi'
import { DateObject } from 'react-multi-date-picker'
import persian from 'react-date-object/calendars/persian'
import persian_fa from 'react-date-object/locales/persian_fa'
import { api } from '@/lib/api.js'
import { USER_PANEL_URL } from '@/lib/userPanel.js'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import { JalaliDateInput } from '@/components/ui/jalali-date-input'
import { Columns, HBars, Panel } from './QuestionnaireCharts.jsx'

const SHORT_LINK_ORIGIN = 'https://kiawosch.com'

// Short links (server routes/links.js): kiawosch.com/l/<code> → a page of the site or any
// address, with the UTM tags (utm_date too) added on the way. Every click is counted
// (link-preview bots are not), and the landing page records the campaign like any UTM
// link, so its visits show in /admin/reports. A link is switched off, never deleted.

const fa = (n) => (n == null ? '—' : Number(n).toLocaleString('fa-IR'))
const faDigits = (s) => String(s).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d])
const latinDigits = (s) => String(s).replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
const JALALI_MONTHS = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند']

// utm_date travels as 1405_09_10; the date field shows ۱۴۰۵/۰۹/۱۰.
const utmDateToField = (v) => (/^\d{4}_\d{2}_\d{2}$/.test(v || '') ? faDigits(v.replace(/_/g, '/')) : '')
const fieldToUtmDate = (v) => (v ? latinDigits(v).replace(/\//g, '_') : '')
function utmDateLabel(value) {
  const m = /^(\d{4})_(\d{2})_(\d{2})$/.exec(value || '')
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) return value || ''
  return `${fa(Number(m[3]))} ${JALALI_MONTHS[Number(m[2]) - 1]} ${fa(Number(m[1]))}`
}
const todayUtmDate = () => fieldToUtmDate(new DateObject({ calendar: persian, locale: persian_fa }).format('YYYY/MM/DD'))

const SOURCES = ['instagram', 'telegram', 'whatsapp', 'eitaa', 'bale', 'rubika', 'youtube', 'aparat', 'sms', 'email', 'google', 'print']
const MEDIUMS = ['story', 'post', 'reel', 'bio', 'direct', 'channel', 'group', 'ad', 'sms', 'banner', 'qr']
const TARGETS = [['/questionnaire', 'پرسشنامه'], ['/', 'صفحه اصلی'], ['/courses', 'دوره‌ها'], ['/events', 'رویدادها'], ['/contact', 'تماس']]
// Starting points for another website; the rest of the address is typed after them.
const OTHER_SITES = [['https://t.me/', 'تلگرام'], ['https://instagram.com/', 'اینستاگرام'], ['https://wa.me/98', 'واتساپ'], ['https://youtube.com/', 'یوتیوب'], ['https://aparat.com/', 'آپارات'], [`${USER_PANEL_URL}/`, 'پنل کاربری']]
const isExternal = (target) => Boolean(target) && !target.startsWith('/')
/** What the server will store for a typed address: t.me/x becomes https://t.me/x. */
const withScheme = (target) => (isExternal(target) && !/^[a-z][a-z0-9+.-]*:/i.test(target) && /^[^\s/]+\.[^\s/]+/.test(target) ? `https://${target}` : target)
function hostOf(target) {
  try {
    return new URL(withScheme(target)).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

const empty = { id: null, title: '', targetUrl: '/questionnaire', slug: '', utmSource: '', utmMedium: '', utmCampaign: '', utmContent: '', utmTerm: '', utmDate: '', addUtm: true, active: true, mode: 'site' }

/** The address a link will send to, as the server builds it (lib/short-links.js destination). */
function preview(form) {
  try {
    const local = !isExternal(form.targetUrl)
    const url = new URL(local ? form.targetUrl || '/' : withScheme(form.targetUrl), local ? window.location.origin : undefined)
    if (form.addUtm !== false) for (const [key, param] of [['utmSource', 'utm_source'], ['utmMedium', 'utm_medium'], ['utmCampaign', 'utm_campaign'], ['utmTerm', 'utm_term'], ['utmContent', 'utm_content'], ['utmDate', 'utm_date']]) {
      if (form[key]) url.searchParams.set(param, key === 'utmSource' || key === 'utmMedium' ? form[key].toLowerCase() : form[key])
    }
    return url.toString()
  } catch {
    return ''
  }
}

function CopyButton({ text, label = 'کپی' }) {
  const [done, setDone] = useState(false)
  return (
    <button
      type="button"
      className="btn btn-outline btn-sm"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text)
          setDone(true)
          setTimeout(() => setDone(false), 1500)
        } catch {}
      }}
      title={text}
    >
      {done ? <FiCheck /> : <FiCopy />} {done ? 'کپی شد' : label}
    </button>
  )
}

function Field({ label, children, hint }) {
  return (
    <div className="field" style={{ display: 'grid', gap: 4 }}>
      <Label style={{ fontSize: 13 }}>{label}</Label>
      {children}
      {hint && <span className="muted" style={{ fontSize: 11.5 }}>{hint}</span>}
    </div>
  )
}

function LinkForm({ form, setForm, onSave, onCancel, saving, origin }) {
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value })
  const external = form.mode === 'other'
  const finalUrl = preview(form)
  return (
    <form onSubmit={onSave} className="card mb-2" style={{ textAlign: 'start', display: 'grid', gap: 14 }}>
      <h3 style={{ fontSize: 17, fontWeight: 900 }}>{form.id ? `ویرایش /l/${form.slug}` : 'لینک کوتاه جدید'}</h3>

      <div className="field-row">
        <Field label="عنوان (برای خودتان)">
          <Input value={form.title} onChange={set('title')} placeholder="مثلاً: استوری یلدا — پرسشنامه" />
        </Field>
        <Field label="کد لینک" hint={form.id ? 'کد لینک ساخته‌شده عوض نمی‌شود.' : 'خالی بماند تا یک کد کوتاه تصادفی ساخته شود. فقط حروف کوچک انگلیسی، عدد و خط تیره.'}>
          <div className="row" style={{ gap: 6, alignItems: 'center' }} dir="ltr">
            <span className="muted" style={{ fontSize: 12.5, whiteSpace: 'nowrap' }}>{origin.replace(/^https?:\/\//, '')}/l/</span>
            <Input value={form.slug} onChange={set('slug')} disabled={Boolean(form.id)} placeholder="yalda" dir="ltr" />
          </div>
        </Field>
      </div>

      <Field
        label="مقصد"
        hint={external
          ? 'آدرس سایت دیگر؛ بدون https:// هم قبول است (مثل t.me/kiawosch). کلیک همین‌جا شمرده می‌شود، اما بازدید از آن سایت در گزارش صفحات این سایت نمی‌آید.'
          : 'آدرسی از همین سایت، با / شروع می‌شود (مثل /questionnaire).'}
      >
        <div className="row" style={{ gap: 6 }} role="tablist">
          <button type="button" role="tab" aria-selected={!external} className={`btn btn-sm ${!external ? 'btn-gold' : 'btn-outline'}`} onClick={() => external && setForm({ ...form, mode: 'site', targetUrl: '/questionnaire', addUtm: true })}>صفحه‌ای از سایت</button>
          <button type="button" role="tab" aria-selected={external} className={`btn btn-sm ${external ? 'btn-gold' : 'btn-outline'}`} onClick={() => !external && setForm({ ...form, mode: 'other', targetUrl: '' })}><FiExternalLink /> سایت دیگر</button>
        </div>
        <Input value={form.targetUrl} onChange={set('targetUrl')} dir="ltr" required placeholder={external ? 'https://t.me/kiawosch' : '/questionnaire'} />
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          {(external ? OTHER_SITES : TARGETS).map(([path, label]) => (
            <button key={path} type="button" className={`btn btn-sm ${form.targetUrl === path ? 'btn-gold' : 'btn-outline'}`} onClick={() => setForm({ ...form, targetUrl: path })}>{label}</button>
          ))}
        </div>
        {external && (
          <Label className="row" style={{ gap: 8, fontSize: 13, cursor: 'pointer', marginTop: 4 }}>
            <Checkbox checked={form.addUtm !== false} onCheckedChange={(v) => setForm({ ...form, addUtm: v === true })} />
            برچسب‌های UTM به آدرس مقصد هم اضافه شود
            <span className="muted" style={{ fontSize: 11.5 }}>(اگر آن سایت با پارامتر اضافه خطا می‌دهد، خاموشش کنید؛ UTM همچنان روی همین لینک ثبت می‌ماند)</span>
          </Label>
        )}
      </Field>

      <div className="field-row">
        <Field label="منبع (utm_source)">
          <Input value={form.utmSource} onChange={set('utmSource')} list="link-sources" dir="ltr" placeholder="instagram" />
        </Field>
        <Field label="رسانه (utm_medium)">
          <Input value={form.utmMedium} onChange={set('utmMedium')} list="link-mediums" dir="ltr" placeholder="story" />
        </Field>
        <Field label="کمپین (utm_campaign)">
          <Input value={form.utmCampaign} onChange={set('utmCampaign')} dir="ltr" placeholder="yalda" />
        </Field>
      </div>
      <div className="field-row">
        <Field label="تاریخ لینک (utm_date)" hint="روز انتشار پست یا استوری؛ مثل 1405_09_10 فرستاده می‌شود.">
          <div className="row" style={{ gap: 6, alignItems: 'center' }}>
            <JalaliDateInput
              value={utmDateToField(form.utmDate)}
              onChange={(v) => setForm({ ...form, utmDate: fieldToUtmDate(v) })}
              startYear={new DateObject({ calendar: persian }).year}
              maxDate={new DateObject({ calendar: persian, locale: persian_fa }).add(2, 'year')}
              placeholder="۱۴۰۵/۰۹/۱۰"
              style={{ width: 150 }}
            />
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setForm({ ...form, utmDate: todayUtmDate() })}>امروز</button>
            {form.utmDate && <button type="button" className="btn btn-outline btn-sm" onClick={() => setForm({ ...form, utmDate: '' })} aria-label="پاک کردن تاریخ"><FiX /></button>}
          </div>
        </Field>
        <Field label="محتوا (utm_content)">
          <Input value={form.utmContent} onChange={set('utmContent')} dir="ltr" placeholder="video-1" />
        </Field>
        <Field label="کلیدواژه (utm_term)">
          <Input value={form.utmTerm} onChange={set('utmTerm')} dir="ltr" />
        </Field>
      </div>
      <datalist id="link-sources">{SOURCES.map((s) => <option key={s} value={s} />)}</datalist>
      <datalist id="link-mediums">{MEDIUMS.map((m) => <option key={m} value={m} />)}</datalist>

      {finalUrl && (
        <div style={{ fontSize: 12.5, background: 'var(--bg-2)', borderRadius: 10, padding: '8px 12px' }}>
          <span className="muted">مقصد نهایی: </span>
          <span dir="ltr" style={{ wordBreak: 'break-all' }}>{finalUrl}</span>
        </div>
      )}

      {form.id && (
        <Label className="row" style={{ gap: 8, fontSize: 14, cursor: 'pointer' }}>
          <Checkbox checked={form.active} onCheckedChange={(v) => setForm({ ...form, active: v === true })} />
          لینک فعال است (لینک غیرفعال به صفحه اصلی می‌رود)
        </Label>
      )}

      <div className="row">
        <button className="btn btn-gold" disabled={saving}><FiCheck /> {saving ? 'در حال ذخیره...' : form.id ? 'ذخیره تغییرات' : 'ساخت لینک کوتاه'}</button>
        <button type="button" className="btn btn-outline" onClick={onCancel}><FiX /> انصراف</button>
      </div>
    </form>
  )
}

const DEVICE = { mobile: 'موبایل', tablet: 'تبلت', desktop: 'دسکتاپ' }
const dayLabel = (day, opts = { month: 'short', day: 'numeric' }) => new Date(`${day}T12:00:00Z`).toLocaleDateString('fa-IR', { ...opts, timeZone: 'UTC' })

function LinkStats({ link, onClose }) {
  const [days, setDays] = useState(30)
  const [stats, setStats] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let live = true
    api.get(`/links/admin/${link.id}/stats?days=${days}`).then((s) => live && setStats(s)).catch((e) => live && setError(e.message))
    return () => { live = false }
  }, [link.id, days])
  const total = stats ? stats.daily.reduce((sum, d) => sum + d.clicks, 0) : 0
  return (
    <Panel
      title={`کلیک‌های /l/${link.slug}`}
      sub={link.title || link.destination}
      action={
        <div className="row" style={{ gap: 6 }}>
          {[7, 30, 90].map((d) => (
            <button key={d} type="button" className={`btn btn-sm ${days === d ? 'btn-gold' : 'btn-outline'}`} onClick={() => { setStats(null); setDays(d) }}>{fa(d)} روز</button>
          ))}
          <button type="button" className="btn btn-outline btn-sm" onClick={onClose} aria-label="بستن"><FiX /></button>
        </div>
      }
      style={{ marginBottom: 16 }}
    >
      {error && <div className="alert alert-error">{error}</div>}
      {!stats ? <div className="muted">در حال بارگذاری...</div> : (
        <div style={{ display: 'grid', gap: 16 }}>
          <div className="muted" style={{ fontSize: 13 }}>{fa(total)} کلیک در {fa(days)} روز گذشته · از ابتدا: {fa(link.clicks)}</div>
          <Columns
            buckets={stats.daily}
            series={[{ key: 'clicks', color: 'var(--viz-started)' }]}
            axisEvery={Math.ceil(stats.daily.length / 8)}
            axisLabel={(b) => dayLabel(b.day)}
            readout={(b, rich) => rich ? <><strong>{dayLabel(b.day, { weekday: 'long', month: 'long', day: 'numeric' })}</strong> — <strong>{fa(b.clicks)}</strong> کلیک</> : `${dayLabel(b.day)}: ${fa(b.clicks)} کلیک`}
          />
          <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 16 }}>
            <div>
              <div className="muted" style={{ fontSize: 12, marginBottom: 8 }}>دستگاه</div>
              {stats.devices.length ? <HBars total={total} rows={stats.devices.map((d) => ({ key: d.device, label: DEVICE[d.device] || d.device || 'نامشخص', count: d.clicks }))} /> : <div className="empty">کلیکی نیست</div>}
            </div>
            <div>
              <div className="muted" style={{ fontSize: 12, marginBottom: 8 }}>از کجا آمده‌اند</div>
              {stats.referrers.length ? <HBars total={total} rows={stats.referrers.map((r) => ({ key: r.referrer || '-', label: r.referrer || 'مستقیم / اپلیکیشن', count: r.clicks }))} /> : <div className="empty">کلیکی نیست</div>}
            </div>
          </div>
        </div>
      )}
    </Panel>
  )
}

export default function AdminLinks() {
  const [links, setLinks] = useState(null)
  const [error, setError] = useState('')
  const [form, setForm] = useState(null)
  const [saving, setSaving] = useState(false)
  const [created, setCreated] = useState(null)
  const [statsFor, setStatsFor] = useState(null)
  const [q, setQ] = useState('')
  // Short links are handed out on kiawosch.com, whichever domain the admin is open on.
  const origin = SHORT_LINK_ORIGIN

  useEffect(() => {
    api.get('/links/admin').then(setLinks).catch((e) => setError(e.message))
  }, [])

  const shortUrl = (slug) => `${origin}/l/${slug}`

  async function save(e) {
    e.preventDefault()
    setSaving(true)
    setError('')
    try {
      const { id, slug, mode, ...fields } = form
      if (mode === 'site' && !fields.targetUrl.startsWith('/')) throw new Error('آدرس صفحه سایت باید با / شروع شود؛ برای سایت دیگر، «سایت دیگر» را انتخاب کنید.')
      if (mode === 'other' && (!fields.targetUrl || fields.targetUrl.startsWith('/'))) throw new Error('آدرس سایت دیگر را وارد کنید، مثل t.me/kiawosch؛ برای صفحه‌ای از همین سایت، «صفحه‌ای از سایت» را انتخاب کنید.')
      const link = id ? await api.put(`/links/admin/${id}`, fields) : await api.post('/links/admin', { ...fields, slug })
      setLinks((all) => (id ? all.map((l) => (l.id === id ? { ...l, ...link } : l)) : [link, ...(all || [])]))
      if (!id) setCreated(link)
      setForm(null)
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  async function toggle(link) {
    try {
      const updated = await api.put(`/links/admin/${link.id}`, { active: !link.active })
      setLinks((all) => all.map((l) => (l.id === link.id ? { ...l, ...updated } : l)))
    } catch (err) {
      setError(err.message)
    }
  }

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase()
    if (!needle) return links || []
    return (links || []).filter((l) => [l.slug, l.title, l.targetUrl, l.external, l.utmSource, l.utmMedium, l.utmCampaign, l.utmContent, l.utmDate].some((v) => (v || '').toLowerCase().includes(needle)))
  }, [links, q])

  return (
    <>
      <div className="row-between mb-2">
        <h2 style={{ fontSize: 24, fontWeight: 900 }}>لینک‌های کوتاه</h2>
        <div className="row" style={{ gap: 8 }}>
          <Link className="btn btn-outline btn-sm" href="/admin/reports?tab=links"><FiBarChart2 /> گزارش به تفکیک عنوان و لینک</Link>
          <button className="btn btn-gold btn-sm" onClick={() => { setCreated(null); setForm({ ...empty }) }}><FiPlus /> لینک کوتاه جدید</button>
        </div>
      </div>

      <div className="card mb-2" style={{ fontSize: 12.5, lineHeight: 1.9, background: 'var(--bg-2)', textAlign: 'start', padding: 14 }}>
        هر لینک کوتاه بازدیدکننده را با برچسب‌های UTM (و utm_date) به مقصد می‌برد؛ پس بازدیدهای بعدی او هم در «بازدید صفحات و کمپین‌ها» زیر همان کمپین و تاریخ دیده می‌شود.
        کلیک ربات‌های پیش‌نمایش لینک (تلگرام، واتساپ، اینستاگرام و…) شمرده نمی‌شود. لینک حذف نمی‌شود؛ غیرفعالش کنید تا به صفحه اصلی برود.
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {created && (
        <div className="card mb-2" style={{ textAlign: 'start', borderColor: 'var(--gold)' }}>
          <div style={{ fontWeight: 900, marginBottom: 8 }}><FiLink style={{ verticalAlign: -2 }} /> لینک کوتاه ساخته شد</div>
          <div className="row" style={{ gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <strong dir="ltr" style={{ fontSize: 18, color: 'var(--gold)' }}>{shortUrl(created.slug)}</strong>
            <CopyButton text={shortUrl(created.slug)} label="کپی لینک" />
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setCreated(null)} aria-label="بستن"><FiX /></button>
          </div>
          <div className="muted" dir="ltr" style={{ fontSize: 12, marginTop: 6, wordBreak: 'break-all', textAlign: 'left' }}>→ {created.destination}</div>
        </div>
      )}

      {form && <LinkForm form={form} setForm={setForm} onSave={save} onCancel={() => setForm(null)} saving={saving} origin={origin} />}

      {statsFor && <LinkStats key={statsFor.id} link={statsFor} onClose={() => setStatsFor(null)} />}

      <div className="row mb-2" style={{ gap: 8, alignItems: 'center' }}>
        <FiSearch className="muted" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="جستجو در کد، عنوان، مقصد یا UTM" style={{ maxWidth: 360 }} />
      </div>

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>لینک</th>
              <th>مقصد</th>
              <th>UTM</th>
              <th>کلیک</th>
              <th>۷ روز اخیر</th>
              <th>آخرین کلیک</th>
              <th>وضعیت</th>
              <th>عملیات</th>
            </tr>
          </thead>
          <tbody>
            {links === null && (
              <tr><td colSpan={8} style={{ textAlign: 'center', color: 'var(--muted)', padding: 30 }}>در حال بارگذاری...</td></tr>
            )}
            {shown.map((l) => (
              <tr key={l.id} style={l.active ? undefined : { opacity: 0.6 }}>
                <td style={{ textAlign: 'start' }}>
                  <strong dir="ltr" style={{ fontFamily: 'monospace', color: 'var(--gold)' }}>/l/{l.slug}</strong>
                  {l.title && <div className="muted" style={{ fontSize: 12 }}>{l.title}</div>}
                </td>
                <td dir="ltr" style={{ textAlign: 'left', maxWidth: 260, wordBreak: 'break-all', fontSize: 12 }}>
                  {l.external && <span className="badge" dir="rtl" style={{ fontSize: 10.5, marginInlineEnd: 4 }} title="سایت دیگر">{hostOf(l.targetUrl)}</span>}
                  {l.external && l.addUtm === false && <span className="badge badge-fail" dir="rtl" style={{ fontSize: 10.5, marginInlineEnd: 4 }}>بدون UTM</span>}
                  {l.targetUrl} <a href={l.destination} target="_blank" rel="noreferrer" className="muted" title={l.destination}><FiExternalLink style={{ verticalAlign: -2 }} /></a>
                </td>
                <td style={{ fontSize: 12 }}>
                  <div dir="ltr" style={{ whiteSpace: 'nowrap' }}>{[l.utmSource, l.utmMedium, l.utmCampaign].filter(Boolean).join(' / ') || '—'}</div>
                  {l.utmDate && <div className="muted" title={l.utmDate}>{utmDateLabel(l.utmDate)}</div>}
                  {l.utmContent && <div className="muted" dir="ltr">{l.utmContent}</div>}
                </td>
                <td><strong>{fa(l.clicks)}</strong></td>
                <td>{fa(l.recentClicks)}</td>
                <td style={{ whiteSpace: 'nowrap', fontSize: 12 }}>{l.lastClickAt ? new Date(l.lastClickAt).toLocaleString('fa-IR', { dateStyle: 'short', timeStyle: 'short' }) : '—'}</td>
                <td>
                  <button type="button" className={`badge ${l.active ? '' : 'badge-fail'}`} style={{ cursor: 'pointer', border: 0 }} onClick={() => toggle(l)} title={l.active ? 'غیرفعال کردن' : 'فعال کردن'}>
                    {l.active ? 'فعال' : 'غیرفعال'}
                  </button>
                </td>
                <td>
                  <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                    <CopyButton text={shortUrl(l.slug)} />
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => setStatsFor(l)} title="آمار کلیک‌ها"><FiBarChart2 /></button>
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => { setCreated(null); setForm({ ...empty, ...l, mode: l.external ? 'other' : 'site' }) }} title="ویرایش"><FiEdit2 /></button>
                  </div>
                </td>
              </tr>
            ))}
            {links && shown.length === 0 && (
              <tr><td colSpan={8} style={{ textAlign: 'center', color: 'var(--muted)', padding: 30 }}>{q ? 'لینکی با این جستجو نیست.' : 'هنوز لینک کوتاهی ساخته نشده است.'}</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  )
}
