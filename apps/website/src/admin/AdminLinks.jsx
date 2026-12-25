'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { FiPlus, FiCopy, FiCheck, FiX, FiEdit2, FiBarChart2, FiLink, FiExternalLink, FiSearch, FiShuffle, FiTag } from 'react-icons/fi'
import { DateObject } from 'react-multi-date-picker'
import persian from 'react-date-object/calendars/persian'
import persian_fa from 'react-date-object/locales/persian_fa'
import { api } from '@/lib/api.js'
import { Pager, TableSearch, useTable } from './TableControls.jsx'
import { USER_PANEL_URL } from '@/lib/userPanel.js'
import { Input } from '@/components/ui/input'
import { ScrollArea } from '@/components/ui/scroll-area'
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
const MEDIUMS = ['story', 'post', 'reel', 'bio', 'direct', 'channel', 'group', 'ad', 'video', 'sms', 'newsletter', 'banner', 'qr']
// The mediums that fit a source, offered first under the medium field.
const MEDIUMS_BY_SOURCE = {
  instagram: ['story', 'post', 'reel', 'bio', 'direct', 'ad'],
  telegram: ['channel', 'group', 'direct', 'ad'],
  whatsapp: ['direct', 'group', 'channel'],
  eitaa: ['channel', 'group', 'direct'],
  bale: ['channel', 'group', 'direct'],
  rubika: ['channel', 'group', 'direct'],
  youtube: ['video', 'bio', 'ad'],
  aparat: ['video', 'bio', 'ad'],
  sms: ['sms'],
  email: ['newsletter'],
  google: ['ad'],
  print: ['banner', 'qr'],
}
const TARGETS = [['/questionnaire', 'پرسشنامه'], ['/', 'صفحه اصلی'], ['/courses', 'دوره‌ها'], ['/articles', 'مقالات'], ['/events', 'رویدادها'], ['/contact', 'تماس']]
/** The target a page belongs under: /courses/forex → /courses. */
const parentTarget = (target, subTargets) => Object.keys(subTargets).find((p) => target === p || target?.startsWith(`${p}/`)) || ''
/** A Latin-only, URL-friendly form of a word, for a campaign name; '' when nothing Latin is left. */
const slugish = (v) => String(v || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40)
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

// The server's alphabet (lib/short-links.js): no 0/o, 1/l/i, so a code read aloud is typed right.
const SLUG_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'
function randomSlug(taken, length = 6) {
  for (let attempt = 0; attempt < 20; attempt++) {
    const bytes = crypto.getRandomValues(new Uint32Array(length))
    const slug = Array.from(bytes, (n) => SLUG_ALPHABET[n % SLUG_ALPHABET.length]).join('')
    if (!taken.has(slug)) return slug
  }
  return ''
}

// The server keeps the same limits (lib/short-links.js cleanTags).
const MAX_TAGS = 10
const tidyTag = (tag) => String(tag).trim().replace(/\s+/g, ' ').slice(0, 30)
const sameTag = (a, b) => a.toLowerCase() === b.toLowerCase()
const byFa = (a, b) => a.localeCompare(b, 'fa')

const empty = { id: null, title: '', tags: [], targetUrl: '/questionnaire', slug: '', utmSource: '', utmMedium: '', utmCampaign: '', utmContent: '', utmTerm: '', utmDate: '', addUtm: true, active: true, mode: 'site' }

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

// Compact fields: the form holds a dozen of them, so the kit's 44px input is too tall here.
const SM = 'h-9 px-3 text-sm md:text-sm'

function Field({ label, children, hint }) {
  return (
    <div style={{ display: 'grid', gap: 4 }}>
      <Label style={{ fontSize: 12.5 }}>{label}</Label>
      {children}
      {hint && <span className="muted" style={{ fontSize: 11 }}>{hint}</span>}
    </div>
  )
}

/** One group of the form, under a small heading. */
function Section({ title, children }) {
  return (
    <section style={{ display: 'grid', gap: 10, paddingTop: 14, borderTop: '1px solid var(--border)' }}>
      <h4 style={{ fontSize: 13, fontWeight: 800, color: 'var(--muted)', margin: 0 }}>{title}</h4>
      {children}
    </section>
  )
}

/** A UTM parameter as one row: its name, then its value; the rows stack. */
function UtmRow({ label, param, children }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(110px, 150px) 1fr', gap: 10, alignItems: 'center' }}>
      <div style={{ fontSize: 12.5, lineHeight: 1.4 }}>
        {label}
        <div className="muted" dir="ltr" style={{ fontSize: 10.5, textAlign: 'end' }}>{param}</div>
      </div>
      {children}
    </div>
  )
}

/** Small one-click values under a UTM field; the one already typed is not offered again. */
function UtmChips({ values, current, onPick }) {
  const seen = new Set()
  const list = values.filter((v) => v && v !== current && !seen.has(v) && seen.add(v)).slice(0, 8)
  if (!list.length) return null
  return (
    <div className="row" style={{ gap: 4, flexWrap: 'wrap', gridColumn: '2', marginTop: -2 }} dir="ltr">
      {list.map((v) => (
        <button key={v} type="button" onClick={() => onPick(v)} className="btn btn-outline btn-sm" style={{ fontSize: 11, padding: '1px 8px', minHeight: 0, height: 22, borderRadius: 999 }}>{v}</button>
      ))}
    </div>
  )
}

function TagInput({ tags, onChange, known }) {
  const [draft, setDraft] = useState('')
  const add = (value) => {
    const tag = tidyTag(value)
    if (!tag || tags.length >= MAX_TAGS) return setDraft('')
    // An existing tag in another case is reused as it is spelled.
    const spelled = known.find((k) => sameTag(k, tag)) || tag
    if (!tags.some((t) => sameTag(t, spelled))) onChange([...tags, spelled])
    setDraft('')
  }
  const suggestions = known.filter((k) => !tags.some((t) => sameTag(t, k)))
  return (
    <div style={{ display: 'grid', gap: 6 }}>
      {tags.length > 0 && (
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          {tags.map((tag) => (
            <span key={tag} className="badge" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              {tag}
              <button type="button" onClick={() => onChange(tags.filter((t) => t !== tag))} aria-label={`حذف برچسب ${tag}`} style={{ border: 0, background: 'none', padding: 0, cursor: 'pointer', color: 'inherit', display: 'inline-flex' }}><FiX size={12} /></button>
            </span>
          ))}
        </div>
      )}
      <div className="row" style={{ gap: 6 }}>
        <Input
          className={SM}
          value={draft}
          onChange={(e) => {
            // Typing a comma (or picking from the list and adding one) closes the tag.
            const value = e.target.value
            if (/[,،]$/.test(value)) add(value.slice(0, -1))
            else setDraft(value)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') { e.preventDefault(); add(draft) }
            else if (e.key === 'Backspace' && !draft && tags.length) onChange(tags.slice(0, -1))
          }}
          onBlur={() => draft.trim() && add(draft)}
          list="link-tags"
          maxLength={30}
          disabled={tags.length >= MAX_TAGS}
          placeholder={tags.length >= MAX_TAGS ? `حداکثر ${fa(MAX_TAGS)} برچسب` : 'مثلاً: یلدا، اینستاگرام'}
        />
        <button type="button" className="btn btn-outline btn-sm" onClick={() => add(draft)} disabled={!draft.trim()}><FiPlus /> افزودن</button>
      </div>
      <datalist id="link-tags">{suggestions.map((t) => <option key={t} value={t} />)}</datalist>
    </div>
  )
}

function LinkForm({ form, setForm, onSave, onCancel, saving, origin, knownTags, takenSlugs, error, subTargets = {}, utmHistory = {} }) {
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value })
  const pick = (key) => (value) => setForm({ ...form, [key]: value })
  const external = form.mode === 'other'
  const parent = external ? '' : parentTarget(form.targetUrl, subTargets)
  const subs = parent ? subTargets[parent] || [] : []
  // UTM suggestions: what earlier links used first, then the usual values.
  const source = (form.utmSource || '').toLowerCase()
  const sourceSuggestions = [...(utmHistory.utmSource || []), ...SOURCES]
  const mediumSuggestions = [...(MEDIUMS_BY_SOURCE[source] || []), ...(utmHistory.utmMedium || []), ...(source ? [] : MEDIUMS)]
  const targetSlug = !external && parent && form.targetUrl !== parent ? slugish(form.targetUrl.slice(parent.length + 1)) : ''
  const campaignSuggestions = [targetSlug, ...(form.tags || []).map(slugish), ...(utmHistory.utmCampaign || [])]
  const contentSuggestions = [...(utmHistory.utmContent || []), form.utmMedium && `${slugish(form.utmMedium)}-1`]
  const finalUrl = preview(form)
  const utmOff = external && form.addUtm === false

  // Escape closes, as the backdrop does; the page behind does not scroll under the window.
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && !saving && onCancel()
    document.addEventListener('keydown', onKey)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
    }
  }, [onCancel, saving])

  return (
    <div className="liquid-modal-overlay">
      <div className="liquid-modal-backdrop" onClick={() => !saving && onCancel()} />
      <form
        onSubmit={onSave}
        className="liquid-glass-card link-modal"
        role="dialog"
        aria-modal="true"
        aria-label={form.id ? `ویرایش /l/${form.slug}` : 'لینک کوتاه جدید'}
        style={{ direction: 'rtl', textAlign: 'start', maxWidth: 620, padding: 0, display: 'flex', flexDirection: 'column', maxHeight: 'calc(100vh - 40px)', overflow: 'hidden' }}
      >
        <div className="row-between" style={{ padding: '14px 20px', borderBottom: '1px solid var(--border)', gap: 10, position: 'relative', zIndex: 3 }}>
          <strong style={{ fontSize: 16 }}>
            {form.id ? <>ویرایش <span dir="ltr" style={{ fontFamily: 'monospace', color: 'var(--gold)' }}>/l/{form.slug}</span></> : 'لینک کوتاه جدید'}
          </strong>
          <button type="button" onClick={onCancel} disabled={saving} className="btn-icon" style={{ width: 32, height: 32, fontSize: 15, borderRadius: 10 }} aria-label="بستن"><FiX /></button>
        </div>

        {/* The site's scrollbar (shadcn ScrollArea), not the browser's. Its viewport inherits this
            max height: the screen less the window's margin, header and footer. */}
        <ScrollArea style={{ flex: '1 1 auto', minHeight: 0, maxHeight: 'calc(100vh - 170px)', position: 'relative', zIndex: 3 }}>
        <div style={{ padding: '12px 20px 16px', display: 'grid', gap: 14 }}>
          <div style={{ display: 'grid', gap: 10 }}>
            <Field label="عنوان (برای خودتان)">
              <Input className={SM} value={form.title} onChange={set('title')} placeholder="مثلاً: استوری یلدا — پرسشنامه" autoFocus={!form.id} />
            </Field>
            <Field label="کد لینک" hint={form.id ? 'کد لینک ساخته‌شده عوض نمی‌شود.' : 'خالی بماند یا «تصادفی» را بزنید. فقط حروف کوچک انگلیسی، عدد و خط تیره.'}>
              <div className="row" style={{ gap: 6, alignItems: 'center', flexWrap: 'nowrap' }} dir="ltr">
                <span className="muted" style={{ fontSize: 12, whiteSpace: 'nowrap' }}>{origin.replace(/^https?:\/\//, '')}/l/</span>
                <Input className={`${SM} font-mono`} value={form.slug} onChange={set('slug')} disabled={Boolean(form.id)} placeholder="yalda" dir="ltr" />
                {!form.id && (
                  <button type="button" className="btn btn-outline btn-sm" style={{ whiteSpace: 'nowrap' }} onClick={() => setForm({ ...form, slug: randomSlug(takenSlugs) })} title="ساخت کد تصادفی">
                    <FiShuffle /> تصادفی
                  </button>
                )}
              </div>
            </Field>
            <Field label="برچسب‌ها" hint="فقط برای دسته‌بندی در همین صفحه؛ به آدرس اضافه نمی‌شوند. با Enter یا ویرگول جدا کنید.">
              <TagInput tags={form.tags || []} onChange={(tags) => setForm({ ...form, tags })} known={knownTags} />
            </Field>
          </div>

          <Section title="مقصد">
            <div className="row" style={{ gap: 6 }} role="tablist">
              <button type="button" role="tab" aria-selected={!external} className={`btn btn-sm ${!external ? 'btn-gold' : 'btn-outline'}`} onClick={() => external && setForm({ ...form, mode: 'site', targetUrl: '/questionnaire', addUtm: true })}>صفحه‌ای از سایت</button>
              <button type="button" role="tab" aria-selected={external} className={`btn btn-sm ${external ? 'btn-gold' : 'btn-outline'}`} onClick={() => !external && setForm({ ...form, mode: 'other', targetUrl: '' })}><FiExternalLink /> سایت دیگر</button>
            </div>
            <Input className={SM} value={form.targetUrl} onChange={set('targetUrl')} dir="ltr" required placeholder={external ? 'https://t.me/kiawosch' : '/questionnaire'} />
            <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
              {(external ? OTHER_SITES : TARGETS).map(([path, label]) => (
                <button key={path} type="button" className={`btn btn-sm ${form.targetUrl === path || parent === path ? 'btn-gold' : 'btn-outline'}`} style={{ fontSize: 12, padding: '4px 10px' }} onClick={() => setForm({ ...form, targetUrl: path })}>
                  {label}
                  {!external && subTargets[path]?.length > 0 && <span style={{ opacity: 0.7, fontSize: 10.5 }}> ({fa(subTargets[path].length)})</span>}
                </button>
              ))}
            </div>
            {subs.length > 0 && (
              // The pages under the picked target: a click picks one, a second click goes back to the list page.
              <div style={{ display: 'grid', gap: 6, padding: '8px 10px', borderRadius: 10, background: 'var(--bg-2)' }}>
                <span className="muted" style={{ fontSize: 11 }}>یک صفحه را انتخاب کنید؛ با کلیک دوباره به <span dir="ltr">{parent}</span> برمی‌گردد.</span>
                <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                  {subs.map(([path, label]) => {
                    const on = form.targetUrl === path
                    return (
                      <button key={path} type="button" aria-pressed={on} title={path} className={`btn btn-sm ${on ? 'btn-gold' : 'btn-outline'}`} style={{ fontSize: 11.5, padding: '3px 10px' }} onClick={() => setForm({ ...form, targetUrl: on ? parent : path })}>
                        {on && <FiCheck size={12} />} {label}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}
            <span className="muted" style={{ fontSize: 11 }}>
              {external
                ? 'آدرس سایت دیگر؛ بدون https:// هم قبول است (مثل t.me/kiawosch). کلیک همین‌جا شمرده می‌شود، اما بازدید از آن سایت در گزارش صفحات این سایت نمی‌آید.'
                : 'آدرسی از همین سایت، با / شروع می‌شود (مثل /questionnaire).'}
            </span>
          </Section>

          <Section title="برچسب‌های UTM">
            {external && (
              <Label className="row" style={{ gap: 8, fontSize: 12.5, cursor: 'pointer', alignItems: 'flex-start' }}>
                <Checkbox checked={form.addUtm !== false} onCheckedChange={(v) => setForm({ ...form, addUtm: v === true })} style={{ marginTop: 2 }} />
                <span>
                  به آدرس مقصد هم اضافه شود
                  <span className="muted" style={{ display: 'block', fontSize: 11 }}>اگر آن سایت با پارامتر اضافه خطا می‌دهد، خاموشش کنید؛ UTM همچنان روی همین لینک ثبت می‌ماند.</span>
                </span>
              </Label>
            )}
            <div style={{ display: 'grid', gap: 8, opacity: utmOff ? 0.6 : 1 }}>
              <UtmRow label="منبع" param="utm_source">
                <Input className={SM} value={form.utmSource} onChange={set('utmSource')} list="link-sources" dir="ltr" placeholder="instagram" />
                <UtmChips values={sourceSuggestions} current={source} onPick={pick('utmSource')} />
              </UtmRow>
              <UtmRow label="رسانه" param="utm_medium">
                <Input className={SM} value={form.utmMedium} onChange={set('utmMedium')} list="link-mediums" dir="ltr" placeholder="story" />
                <UtmChips values={mediumSuggestions} current={(form.utmMedium || '').toLowerCase()} onPick={pick('utmMedium')} />
              </UtmRow>
              <UtmRow label="کمپین" param="utm_campaign">
                <Input className={SM} value={form.utmCampaign} onChange={set('utmCampaign')} dir="ltr" placeholder="yalda" />
                <UtmChips values={campaignSuggestions} current={form.utmCampaign} onPick={pick('utmCampaign')} />
              </UtmRow>
              <UtmRow label="محتوا" param="utm_content">
                <Input className={SM} value={form.utmContent} onChange={set('utmContent')} dir="ltr" placeholder="video-1" />
                <UtmChips values={contentSuggestions} current={form.utmContent} onPick={pick('utmContent')} />
              </UtmRow>
              <UtmRow label="کلیدواژه" param="utm_term">
                <Input className={SM} value={form.utmTerm} onChange={set('utmTerm')} dir="ltr" />
              </UtmRow>
              <UtmRow label="تاریخ انتشار" param="utm_date">
                <div className="row" style={{ gap: 6, alignItems: 'center', flexWrap: 'nowrap' }}>
                  <JalaliDateInput
                    value={utmDateToField(form.utmDate)}
                    onChange={(v) => setForm({ ...form, utmDate: fieldToUtmDate(v) })}
                    startYear={new DateObject({ calendar: persian }).year}
                    maxDate={new DateObject({ calendar: persian, locale: persian_fa }).add(2, 'year')}
                    placeholder="۱۴۰۵/۰۹/۱۰"
                    className={`${SM} w-[140px]`}
                    portal
                  />
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => setForm({ ...form, utmDate: todayUtmDate() })}>امروز</button>
                  {form.utmDate && <button type="button" className="btn btn-outline btn-sm" onClick={() => setForm({ ...form, utmDate: '' })} aria-label="پاک کردن تاریخ"><FiX /></button>}
                </div>
              </UtmRow>
            </div>
            <datalist id="link-sources">{SOURCES.map((s) => <option key={s} value={s} />)}</datalist>
            <datalist id="link-mediums">{MEDIUMS.map((m) => <option key={m} value={m} />)}</datalist>

            {finalUrl && (
              <div style={{ fontSize: 12, background: 'var(--bg-2)', borderRadius: 10, padding: '8px 12px' }}>
                <span className="muted">مقصد نهایی: </span>
                <span dir="ltr" style={{ wordBreak: 'break-all' }}>{finalUrl}</span>
              </div>
            )}
          </Section>

          {form.id && (
            <Section title="وضعیت">
              <Label className="row" style={{ gap: 8, fontSize: 13, cursor: 'pointer' }}>
                <Checkbox checked={form.active} onCheckedChange={(v) => setForm({ ...form, active: v === true })} />
                لینک فعال است (لینک غیرفعال به صفحه اصلی می‌رود)
              </Label>
            </Section>
          )}
        </div>
        </ScrollArea>

        <div style={{ padding: '12px 20px', borderTop: '1px solid var(--border)', display: 'grid', gap: 8, position: 'relative', zIndex: 3 }}>
          {error && <div className="alert alert-error" style={{ margin: 0, fontSize: 13 }}>{error}</div>}
          <div className="row" style={{ gap: 8 }}>
            <button className="btn btn-gold btn-sm" disabled={saving}><FiCheck /> {saving ? 'در حال ذخیره...' : form.id ? 'ذخیره تغییرات' : 'ساخت لینک کوتاه'}</button>
            <button type="button" className="btn btn-outline btn-sm" onClick={onCancel} disabled={saving}><FiX /> انصراف</button>
          </div>
        </div>
      </form>
    </div>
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

export default function AdminLinks({ subTargets = {} }) {
  const [links, setLinks] = useState(null)
  const [error, setError] = useState('')
  const [form, setForm] = useState(null)
  const [saving, setSaving] = useState(false)
  const [created, setCreated] = useState(null)
  const [statsFor, setStatsFor] = useState(null)
  const [q, setQ] = useState('')
  const [tagFilter, setTagFilter] = useState('')
  const [sort, setSort] = useState('newest')
  // Short links are handed out on kiawosch.com, whichever domain the admin is open on.
  const origin = SHORT_LINK_ORIGIN

  useEffect(() => {
    api.get('/links/admin').then(setLinks).catch((e) => setError(e.message))
  }, [])

  const shortUrl = (slug) => `${origin}/l/${slug}`
  // Stable, so the window's Escape listener is not re-added on every keystroke.
  const closeForm = useCallback(() => { setForm(null); setError('') }, [])
  const openForm = (next) => { setCreated(null); setError(''); setForm(next) }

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

  /** Every tag in use, with how many links carry it, in Persian alphabetical order. */
  const tagCounts = useMemo(() => {
    const counts = new Map()
    for (const l of links || []) for (const t of l.tags || []) counts.set(t, (counts.get(t) || 0) + 1)
    return [...counts.entries()].sort(([a], [b]) => byFa(a, b))
  }, [links])
  const knownTags = useMemo(() => tagCounts.map(([t]) => t), [tagCounts])
  const takenSlugs = useMemo(() => new Set((links || []).map((l) => l.slug)), [links])
  // The UTM values earlier links used, most used first, offered under each field of the form.
  const utmHistory = useMemo(() => {
    const out = {}
    for (const key of ['utmSource', 'utmMedium', 'utmCampaign', 'utmContent']) {
      const counts = new Map()
      for (const l of links || []) if (l[key]) counts.set(l[key], (counts.get(l[key]) || 0) + 1)
      out[key] = [...counts].sort((a, b) => b[1] - a[1]).map(([v]) => v)
    }
    return out
  }, [links])

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase()
    let rows = links || []
    if (tagFilter === '__none') rows = rows.filter((l) => !l.tags?.length)
    else if (tagFilter) rows = rows.filter((l) => l.tags?.includes(tagFilter))
    if (needle) rows = rows.filter((l) => [l.slug, l.title, l.targetUrl, l.external, l.utmSource, l.utmMedium, l.utmCampaign, l.utmContent, l.utmDate, ...(l.tags || [])].some((v) => (v || '').toLowerCase().includes(needle)))
    if (sort === 'tags') {
      // By the tags in alphabetical order; links without a tag last, newest first within a tie.
      const key = (l) => [...(l.tags || [])].sort(byFa).join('\u0000')
      rows = [...rows].sort((a, b) => {
        const ka = key(a)
        const kb = key(b)
        if (!ka !== !kb) return ka ? -1 : 1
        return byFa(ka, kb) || new Date(b.createdAt) - new Date(a.createdAt)
      })
    } else if (sort === 'clicks') rows = [...rows].sort((a, b) => b.clicks - a.clicks)
    return rows
  }, [links, q, tagFilter, sort])
  // The screen searches, filters by tag and sorts on its own; this only pages it.
  const table = useTable(shown, { resetKey: `${q}|${tagFilter}|${sort}` })

  return (
    <>
      <div className="row-between mb-2">
        <h2 style={{ fontSize: 24, fontWeight: 900 }}>لینک‌های کوتاه</h2>
        <div className="row" style={{ gap: 8 }}>
          <Link className="btn btn-outline btn-sm" href="/admin/reports?tab=links"><FiBarChart2 /> گزارش به تفکیک عنوان و لینک</Link>
          <button className="btn btn-gold btn-sm" onClick={() => openForm({ ...empty })}><FiPlus /> لینک کوتاه جدید</button>
        </div>
      </div>

      <div className="card mb-2" style={{ fontSize: 12.5, lineHeight: 1.9, background: 'var(--bg-2)', textAlign: 'start', padding: 14 }}>
        هر لینک کوتاه بازدیدکننده را با برچسب‌های UTM (و utm_date) به مقصد می‌برد؛ پس بازدیدهای بعدی او هم در «بازدید صفحات و کمپین‌ها» زیر همان کمپین و تاریخ دیده می‌شود.
        کلیک ربات‌های پیش‌نمایش لینک (تلگرام، واتساپ، اینستاگرام و…) شمرده نمی‌شود. لینک حذف نمی‌شود؛ غیرفعالش کنید تا به صفحه اصلی برود.
      </div>

      {error && !form && <div className="alert alert-error">{error}</div>}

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

      {form && <LinkForm form={form} setForm={setForm} onSave={save} onCancel={closeForm} saving={saving} origin={origin} knownTags={knownTags} takenSlugs={takenSlugs} error={error} subTargets={subTargets} utmHistory={utmHistory} />}

      {statsFor && <LinkStats key={statsFor.id} link={statsFor} onClose={() => setStatsFor(null)} />}

      <div className="row mb-2" style={{ gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <FiSearch className="muted" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="جستجو در کد، عنوان، مقصد، UTM یا برچسب" style={{ maxWidth: 360 }} />
        <div className="row" style={{ gap: 6, marginInlineStart: 'auto', alignItems: 'center' }}>
          <span className="muted" style={{ fontSize: 12.5 }}>مرتب‌سازی:</span>
          {[['newest', 'جدیدترین'], ['tags', 'برچسب'], ['clicks', 'بیشترین کلیک']].map(([key, label]) => (
            <button key={key} type="button" className={`btn btn-sm ${sort === key ? 'btn-gold' : 'btn-outline'}`} onClick={() => setSort(key)}>{label}</button>
          ))}
        </div>
      </div>

      {tagCounts.length > 0 && (
        <div className="row mb-2" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <FiTag className="muted" />
          <button type="button" className={`btn btn-sm ${!tagFilter ? 'btn-gold' : 'btn-outline'}`} onClick={() => setTagFilter('')}>همه ({fa(links?.length)})</button>
          {tagCounts.map(([tag, count]) => (
            <button key={tag} type="button" className={`btn btn-sm ${tagFilter === tag ? 'btn-gold' : 'btn-outline'}`} onClick={() => setTagFilter(tagFilter === tag ? '' : tag)}>{tag} ({fa(count)})</button>
          ))}
          <button type="button" className={`btn btn-sm ${tagFilter === '__none' ? 'btn-gold' : 'btn-outline'}`} onClick={() => setTagFilter(tagFilter === '__none' ? '' : '__none')}>بدون برچسب</button>
        </div>
      )}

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
            {table.rows.map((l) => (
              <tr key={l.id} style={l.active ? undefined : { opacity: 0.6 }}>
                <td style={{ textAlign: 'start' }}>
                  <strong dir="ltr" style={{ fontFamily: 'monospace', color: 'var(--gold)' }}>/l/{l.slug}</strong>
                  {l.title && <div className="muted" style={{ fontSize: 12 }}>{l.title}</div>}
                  {l.tags?.length > 0 && (
                    <div className="row" style={{ gap: 4, flexWrap: 'wrap', marginTop: 4 }}>
                      {l.tags.map((tag) => (
                        <button key={tag} type="button" className="badge" style={{ fontSize: 10.5, cursor: 'pointer', border: 0 }} onClick={() => setTagFilter(tag)} title="فقط لینک‌های این برچسب">{tag}</button>
                      ))}
                    </div>
                  )}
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
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => openForm({ ...empty, ...l, tags: l.tags || [], mode: l.external ? 'other' : 'site' })} title="ویرایش"><FiEdit2 /></button>
                  </div>
                </td>
              </tr>
            ))}
            {links && shown.length === 0 && (
              <tr><td colSpan={8} style={{ textAlign: 'center', color: 'var(--muted)', padding: 30 }}>{q || tagFilter ? 'لینکی با این جستجو یا برچسب نیست.' : 'هنوز لینک کوتاهی ساخته نشده است.'}</td></tr>
            )}
          </tbody>
        </table>
        <Pager table={table} />
      </div>
    </>
  )
}
