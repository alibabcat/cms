'use client'

import { useEffect, useState } from 'react'
import { FiCheck, FiPlus, FiTrash2, FiArrowUp, FiArrowDown, FiCopy, FiExternalLink } from 'react-icons/fi'
import { Input } from '@/components/ui/input'

// /admin/links-page «صفحه لینک‌ها»: the links page at /<address> (e.g. /kia-links) (server lib/links-page.js),
// kept as one JSON value, `linksPage`. An empty address switches the page off.

const PREFIX = '/'
const blank = { title: '', url: '' }

function parse(value) {
  try {
    const v = JSON.parse(value || '{}')
    return { slug: v.slug || '', title: v.title || '', description: v.description || '', links: Array.isArray(v.links) ? v.links : [] }
  } catch {
    return { slug: '', title: '', description: '', links: [] }
  }
}

export default function LinksPageSettings({ value, onChange, onSubmit, saving }) {
  const page = parse(value)
  const set = (patch) => onChange(JSON.stringify({ ...page, ...patch }))
  const setLink = (i, patch) => set({ links: page.links.map((l, j) => (j === i ? { ...l, ...patch } : l)) })
  const move = (i, by) => {
    const links = [...page.links]
    const [row] = links.splice(i, 1)
    links.splice(i + by, 0, row)
    set({ links })
  }

  const [origin, setOrigin] = useState('')
  const [copied, setCopied] = useState(false)
  useEffect(() => setOrigin(window.location.origin), [])
  // The address as saved: the live page exists only once the form is stored.
  const [saved, setSaved] = useState(page.slug)
  useEffect(() => {
    if (!saving) setSaved(parse(value).slug)
  }, [saving]) // eslint-disable-line react-hooks/exhaustive-deps
  const pageUrl = saved ? `${origin}${PREFIX}${saved}` : ''

  return (
    <form onSubmit={onSubmit} className="card" style={{ maxWidth: 760, textAlign: 'right' }}>
      <h3 style={{ marginBottom: 8, fontSize: 17, color: 'var(--gold)' }}>صفحه لینک‌ها</h3>
      <p className="muted" style={{ fontSize: 13, lineHeight: 1.9, marginBottom: 18 }}>
        یک صفحه ساده با فهرست لینک‌ها؛ کنار هر لینک دکمه «کپی» است که عنوان و آدرس را با هم کپی می‌کند. هر کس آدرس صفحه را داشته باشد آن را می‌بیند،
        ولی گوگل و موتورهای جستجو آن را ایندکس نمی‌کنند. روی گوشی می‌شود آن را به صفحه اصلی اضافه کرد تا مثل یک برنامه باز شود. با خالی کردن آدرس، صفحه خاموش می‌شود.
      </p>

      <div className="field">
        <label htmlFor="lp-slug">آدرس صفحه</label>
        <div className="row" style={{ gap: 0, alignItems: 'stretch', direction: 'ltr' }}>
          <span className="muted" style={{ display: 'flex', alignItems: 'center', padding: '0 10px', border: '1px solid var(--border)', borderInlineEnd: 0, borderRadius: '8px 0 0 8px', background: 'var(--bg-2)', fontSize: 13, whiteSpace: 'nowrap' }}>
            {origin}{PREFIX}
          </span>
          <Input id="lp-slug" dir="ltr" value={page.slug} onChange={(e) => set({ slug: e.target.value })} placeholder="kia-links" style={{ borderRadius: '0 8px 8px 0' }} />
        </div>
        <small className="muted">حروف انگلیسی کوچک، عدد و خط تیره. آدرسی انتخاب کنید که حدس زدنش سخت باشد اگر نمی‌خواهید غریبه‌ها پیدایش کنند.</small>
      </div>

      {pageUrl && (
        <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 16, padding: '10px 12px', background: 'var(--bg-2)', borderRadius: 10 }}>
          <strong dir="ltr" style={{ color: 'var(--gold)', wordBreak: 'break-all' }}>{pageUrl}</strong>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => { navigator.clipboard?.writeText(pageUrl); setCopied(true); setTimeout(() => setCopied(false), 1800) }}>
            {copied ? <FiCheck /> : <FiCopy />} {copied ? 'کپی شد' : 'کپی آدرس'}
          </button>
          <a className="btn btn-outline btn-sm" href={pageUrl} target="_blank" rel="noreferrer"><FiExternalLink /> باز کردن</a>
        </div>
      )}

      <div className="field">
        <label htmlFor="lp-title">عنوان صفحه</label>
        <Input id="lp-title" value={page.title} onChange={(e) => set({ title: e.target.value })} placeholder="لینک‌های کیاوش" />
        <small className="muted">نام میانبر روی صفحه اصلی گوشی هم همین است.</small>
      </div>

      <div className="field">
        <label htmlFor="lp-desc">توضیح کوتاه (اختیاری)</label>
        <Input id="lp-desc" value={page.description} onChange={(e) => set({ description: e.target.value })} placeholder="برای ارسال به هنرجوها" />
      </div>

      <div className="field">
        <label>لینک‌ها ({page.links.length.toLocaleString('fa-IR')})</label>
        <div style={{ display: 'grid', gap: 8 }}>
          {page.links.map((l, i) => (
            <div key={i} className="row" style={{ gap: 6, alignItems: 'center', flexWrap: 'wrap', padding: 8, border: '1px solid var(--border)', borderRadius: 10 }}>
              <span className="muted" style={{ width: 22, textAlign: 'center', fontSize: 12 }}>{(i + 1).toLocaleString('fa-IR')}</span>
              <Input value={l.title} onChange={(e) => setLink(i, { title: e.target.value })} placeholder="عنوان، مثل کانال تلگرام" style={{ flex: '1 1 180px' }} aria-label={`عنوان لینک ${i + 1}`} />
              <Input dir="ltr" value={l.url} onChange={(e) => setLink(i, { url: e.target.value })} placeholder="https://t.me/kiawosch" style={{ flex: '2 1 240px' }} aria-label={`آدرس لینک ${i + 1}`} />
              <div className="row" style={{ gap: 4 }}>
                <button type="button" className="btn btn-outline btn-sm" disabled={i === 0} onClick={() => move(i, -1)} title="بالاتر"><FiArrowUp /></button>
                <button type="button" className="btn btn-outline btn-sm" disabled={i === page.links.length - 1} onClick={() => move(i, 1)} title="پایین‌تر"><FiArrowDown /></button>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => set({ links: page.links.filter((_, j) => j !== i) })} title="حذف"><FiTrash2 /></button>
              </div>
            </div>
          ))}
        </div>
        <button type="button" className="btn btn-outline btn-sm" style={{ marginTop: 10 }} onClick={() => set({ links: [...page.links, { ...blank }] })}>
          <FiPlus /> افزودن لینک
        </button>
        <small className="muted" style={{ display: 'block', marginTop: 6 }}>آدرس می‌تواند لینک سایت دیگر (t.me/…)، صفحه‌ای از همین سایت (/questionnaire)، tel: یا mailto: باشد.</small>
      </div>

      <button className="btn btn-gold" disabled={saving}>
        <FiCheck /> {saving ? 'در حال ذخیره...' : 'ذخیره صفحه لینک‌ها'}
      </button>
    </form>
  )
}
