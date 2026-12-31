'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import dynamic from 'next/dynamic'
import { useRouter } from 'next/navigation'
import {
  FiArrowRight, FiSidebar, FiExternalLink, FiImage, FiTrash2, FiX, FiCheck, FiUploadCloud,
} from 'react-icons/fi'
import { api } from '@/lib/api.js'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import './articles.css'

// The editor touches the DOM on load, so it only renders in the browser.
const ArticleEditor = dynamic(() => import('./editor/ArticleEditor.jsx'), {
  ssr: false,
  loading: () => <div className="ae-loading">در حال بارگذاری ویرایشگر…</div>,
})

const fa = (n) => Number(n).toLocaleString('fa-IR')
const faDate = (d) => (d ? new Date(d).toLocaleDateString('fa-IR', { year: 'numeric', month: 'long', day: 'numeric' }) : '')

/** A saved editor state (JSON text from the API) as an object, or null. */
function parseState(value) {
  if (!value) return null
  if (typeof value === 'object') return value
  try { return JSON.parse(value) } catch { return null }
}

/** The slug the server will store: what the URL preview shows. */
const cleanSlug = (s) => (s || '').trim().toLowerCase().replace(/[\s_]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '')
const SLUG_OK = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

// A new article starts as a draft: it reaches the site only when «انتشار» is pressed.
const EMPTY = {
  title: '', slug: '', excerpt: '', contentJson: null, content: '', cover: '', author: 'تیم کیاوش',
  tags: '', seoTitle: '', seoDescription: '', ogImage: '', published: false,
}

// The fields the server takes; the server keeps `content` (plain text) itself.
const FIELDS = ['title', 'slug', 'excerpt', 'cover', 'author', 'tags', 'seoTitle', 'seoDescription', 'ogImage', 'published', 'contentJson']
const snapshot = (a) => JSON.stringify(FIELDS.map((k) => (k === 'contentJson' ? parseState(a[k]) : a[k] ?? '')))

/** A textarea that grows with its text, for the title and the excerpt on the canvas. */
function AutoGrow({ className, value, onChange, placeholder, onEnter, ...rest }) {
  const ref = useRef(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [value])
  return (
    <textarea
      ref={ref}
      rows={1}
      className={className}
      value={value}
      placeholder={placeholder}
      onChange={onChange}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); onEnter?.() }
      }}
      {...rest}
    />
  )
}

/** Shown under an SEO field: length against what search results usually show. */
function Count({ value, max }) {
  const n = (value || '').length
  return <span className={`ae-count${n > max ? ' is-over' : ''}`}>{fa(n)} / {fa(max)}</span>
}

function Section({ title, children }) {
  return (
    <section className="ae-side-section">
      <h4>{title}</h4>
      {children}
    </section>
  )
}

/** An image picked, uploaded, and shown with a way to change or remove it. */
function ImageField({ value, onChange, onError, label }) {
  const input = useRef(null)
  const [busy, setBusy] = useState(false)
  async function pick(file) {
    setBusy(true)
    try { onChange((await api.upload(file)).url) } catch (e) { onError(e.message) } finally { setBusy(false) }
  }
  return (
    <div className="ae-image-field">
      {value ? (
        <div className="ae-image-preview">
          <img src={value} alt="" />
          <div className="ae-image-actions">
            <button type="button" className="ae-chip-btn" onClick={() => input.current?.click()}>تغییر</button>
            <button type="button" className="ae-chip-btn" onClick={() => onChange('')}>حذف</button>
          </div>
        </div>
      ) : (
        <button type="button" className="ae-image-empty" disabled={busy} onClick={() => input.current?.click()}>
          <FiUploadCloud /> {busy ? 'در حال بارگذاری…' : label}
        </button>
      )}
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) pick(file)
        }}
      />
    </div>
  )
}

/**
 * The writing screen at /admin/articles/new and /admin/articles/<id>: the whole window,
 * the text in a wide column in the middle and the article's settings in a panel on the
 * left, in the manner of Ghost's and Payload's editors. `id` is null for a new article.
 */
export default function ArticleEditPage({ id }) {
  const router = useRouter()
  const [article, setArticle] = useState(id ? null : { ...EMPTY })
  const [saved, setSaved] = useState(id ? null : snapshot(EMPTY))
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [saving, setSaving] = useState(false)
  const [words, setWords] = useState(0)
  const [sideOpen, setSideOpen] = useState(true)
  const [coverBusy, setCoverBusy] = useState(false)
  const coverInput = useRef(null)
  const slugInput = useRef(null)
  const editorRef = useRef(null)

  // On a narrow screen the settings start closed, over the text when opened.
  useEffect(() => {
    if (window.matchMedia('(max-width: 1000px)').matches) setSideOpen(false)
  }, [])

  useEffect(() => {
    if (!id) return
    let cancelled = false
    api.get(`/articles/admin/${id}`)
      .then((a) => {
        if (cancelled) return
        const loaded = { ...EMPTY, ...a, contentJson: parseState(a.contentJson) }
        setArticle(loaded)
        setSaved(snapshot(loaded))
      })
      .catch((e) => !cancelled && setError(e.message))
    return () => { cancelled = true }
  }, [id])

  const dirty = article && saved !== null && snapshot(article) !== saved

  // Leaving with unsaved changes asks first (closing the tab, reloading).
  useEffect(() => {
    if (!dirty) return
    const warn = (e) => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  // Functional updates: the editor and uploads change the article too, and a handler
  // holding an older copy would undo them.
  const setField = (key, value) => setArticle((cur) => (cur ? { ...cur, [key]: value } : cur))
  const set = (key) => (e) => setField(key, e.target.value)
  const onEditorChange = useCallback((json) => setArticle((cur) => (cur ? { ...cur, contentJson: json } : cur)), [])

  const save = useCallback(async (overrides = {}) => {
    if (!article || saving) return
    const next = { ...article, ...overrides }
    setError('')
    if (!next.title.trim()) return setError('عنوان مقاله را بنویسید.')
    if (!SLUG_OK.test(cleanSlug(next.slug))) {
      setSideOpen(true)
      setTimeout(() => slugInput.current?.focus(), 50)
      return setError('نامک (آدرس انگلیسی مقاله) را در تنظیمات بنویسید: حروف انگلیسی، عدد و خط تیره.')
    }
    setSaving(true)
    try {
      const body = Object.fromEntries(FIELDS.map((k) => [k, k === 'contentJson' ? parseState(next[k]) : next[k]]))
      body.slug = cleanSlug(next.slug)
      const res = next.id ? await api.put(`/articles/${next.id}`, body) : await api.post('/articles', body)
      const stored = { ...next, ...res, contentJson: next.contentJson }
      setArticle(stored)
      setSaved(snapshot(stored))
      setNotice(overrides.published === true ? 'مقاله منتشر شد' : overrides.published === false ? 'به پیش‌نویس برگشت' : 'ذخیره شد')
      // A new article gets its own address, so a reload opens it again. The URL changes
      // without a navigation, so the editor (its cursor and undo history) stays as it is.
      if (!next.id && res.id) window.history.replaceState(null, '', `/admin/articles/${res.id}`)
    } catch (e) {
      setError(e.message)
    } finally {
      setSaving(false)
    }
  }, [article, saving])

  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => setNotice(''), 2500)
    return () => clearTimeout(t)
  }, [notice])

  // Ctrl+S (⌘S) saves, as in every editor.
  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [save])

  async function remove() {
    if (!article?.id || !confirm('این مقاله برای همیشه حذف شود؟')) return
    try {
      await api.del(`/articles/${article.id}`)
      setSaved(snapshot(article))
      router.push('/admin/articles')
    } catch (e) {
      setError(e.message)
    }
  }

  async function uploadCover(file) {
    setCoverBusy(true)
    try { setField('cover', (await api.upload(file)).url) } catch (e) { setError(e.message) } finally { setCoverBusy(false) }
  }

  const back = (e) => {
    if (dirty && !confirm('تغییرات ذخیره نشده‌اند. بدون ذخیره خارج می‌شوید؟')) e.preventDefault()
  }

  if (!article) {
    return (
      <div className="ae-screen">
        <div className="ae-loading">{error || 'در حال بارگذاری مقاله…'}</div>
        {error && <Link href="/admin/articles" className="btn btn-outline btn-sm" style={{ margin: '0 auto' }}>بازگشت به مقالات</Link>}
      </div>
    )
  }

  const slug = cleanSlug(article.slug)
  const minutes = Math.max(1, Math.round(words / 200))
  const status = !article.id ? 'جدید' : article.published ? 'منتشر شده' : 'پیش‌نویس'
  const saveState = saving ? 'در حال ذخیره…' : notice || (dirty ? 'ذخیره نشده' : article.id ? 'همه تغییرات ذخیره شده' : '')
  const seoTitle = article.seoTitle || article.title || 'عنوان مقاله'
  const seoDesc = article.seoDescription || article.excerpt || 'توضیح کوتاه مقاله اینجا نمایش داده می‌شود.'
  const isOld = article.id && !article.contentJson && article.content

  return (
    <div className={`ae-screen${sideOpen ? ' side-open' : ''}`}>
      <header className="ae-topbar">
        <div className="ae-topbar-start">
          <Link href="/admin/articles" className="ae-back" onClick={back}>
            <FiArrowRight /> <span>مقالات</span>
          </Link>
          <span className={`ae-status ae-status-${article.published && article.id ? 'live' : 'draft'}`}>{status}</span>
          {saveState && <span className={`ae-savestate${dirty && !saving ? ' is-dirty' : ''}`}>{saveState}</span>}
        </div>
        <div className="ae-topbar-end">
          <span className="ae-stats">{fa(words)} واژه · {fa(minutes)} دقیقه مطالعه</span>
          {article.id && article.published && slug && (
            <a className="ae-icon-btn" href={`/articles/${slug}`} target="_blank" rel="noreferrer" title="مشاهده در سایت">
              <FiExternalLink />
            </a>
          )}
          {article.published && article.id ? (
            <button type="button" className="btn btn-gold btn-sm" disabled={saving} onClick={() => save()}>
              <FiCheck /> به‌روزرسانی
            </button>
          ) : (
            <>
              <button type="button" className="btn btn-outline btn-sm" disabled={saving} onClick={() => save()}>
                ذخیره پیش‌نویس
              </button>
              <button type="button" className="btn btn-gold btn-sm" disabled={saving} onClick={() => save({ published: true })}>
                انتشار
              </button>
            </>
          )}
          <button
            type="button"
            className={`ae-icon-btn${sideOpen ? ' is-on' : ''}`}
            onClick={() => setSideOpen((v) => !v)}
            title="تنظیمات مقاله"
            aria-label="تنظیمات مقاله"
            aria-expanded={sideOpen}
          >
            <FiSidebar />
          </button>
        </div>
      </header>

      {error && (
        <div className="ae-error" role="alert">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} aria-label="بستن"><FiX /></button>
        </div>
      )}

      <div className="ae-body">
        <main className="ae-canvas">
          <div className="ae-column">
            {article.cover ? (
              <div className="ae-cover">
                <img src={article.cover} alt="" />
                <div className="ae-cover-actions">
                  <button type="button" className="ae-chip-btn" onClick={() => coverInput.current?.click()}>تغییر کاور</button>
                  <button type="button" className="ae-chip-btn" onClick={() => setField('cover', '')}><FiTrash2 /></button>
                </div>
              </div>
            ) : (
              <button type="button" className="ae-add-cover" disabled={coverBusy} onClick={() => coverInput.current?.click()}>
                <FiImage /> {coverBusy ? 'در حال بارگذاری…' : 'افزودن تصویر کاور'}
              </button>
            )}
            <input
              ref={coverInput}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (file) uploadCover(file)
              }}
            />

            <AutoGrow
              className="ae-title"
              value={article.title}
              onChange={set('title')}
              placeholder="عنوان مقاله"
              aria-label="عنوان مقاله"
              autoFocus={!article.id}
              onEnter={() => editorRef.current?.querySelector('[contenteditable]')?.focus()}
            />
            <AutoGrow
              className="ae-excerpt"
              value={article.excerpt}
              onChange={set('excerpt')}
              placeholder="خلاصه‌ای کوتاه در یک یا دو خط (زیر عنوان و در فهرست مقالات دیده می‌شود)"
              aria-label="خلاصه مقاله"
              onEnter={() => editorRef.current?.querySelector('[contenteditable]')?.focus()}
            />

            {isOld && (
              <div className="ae-note">
                این مقاله با ویرایشگر قدیمی (HTML) نوشته شده و تا ذخیره در ویرایشگر جدید روی سایت نمایش داده نمی‌شود.
                متن آن در ویرایشگر زیر بارگذاری شده؛ بررسی و ذخیره کنید.
              </div>
            )}

            <div className="ae-writer" ref={editorRef}>
              <ArticleEditor
                initialJson={parseState(article.contentJson)}
                initialHtml={article.content || ''}
                onChange={onEditorChange}
                onError={setError}
                onWords={setWords}
                placeholder="نوشتن را شروع کنید… «## » تیتر، «- » فهرست، «> » نقل قول. تصویر را بچسبانید یا بکشید."
              />
            </div>
          </div>
        </main>

        {sideOpen && <div className="ae-side-backdrop" onClick={() => setSideOpen(false)} />}
        <aside className="ae-side" aria-label="تنظیمات مقاله" hidden={!sideOpen}>
          <div className="ae-side-head">
            <strong>تنظیمات مقاله</strong>
            <button type="button" className="ae-icon-btn" onClick={() => setSideOpen(false)} aria-label="بستن"><FiX /></button>
          </div>

          <Section title="وضعیت">
            <label className="ae-switch">
              <input
                type="checkbox"
                checked={article.published}
                onChange={(e) => (article.id ? save({ published: e.target.checked }) : setField('published', e.target.checked))}
                disabled={saving}
              />
              <span className="ae-switch-track" />
              <span>{article.published ? 'منتشر شده — روی سایت دیده می‌شود' : 'پیش‌نویس — فقط در پنل'}</span>
            </label>
            {article.id && (
              <dl className="ae-meta">
                <div><dt>ساخته شده</dt><dd>{faDate(article.createdAt)}</dd></div>
                <div><dt>آخرین ویرایش</dt><dd>{faDate(article.updatedAt)}</dd></div>
              </dl>
            )}
          </Section>

          <Section title="نشانی مقاله">
            <div className="field">
              <label htmlFor="ae-slug">نامک (انگلیسی) *</label>
              <Input
                id="ae-slug"
                ref={slugInput}
                dir="ltr"
                value={article.slug}
                onChange={set('slug')}
                placeholder="gold-stop-loss"
              />
              <small className={`ae-url${article.slug && !SLUG_OK.test(slug) ? ' is-bad' : ''}`} dir="ltr">
                kiawosch.com/articles/{slug || '…'}
              </small>
            </div>
          </Section>

          <Section title="نویسنده و برچسب‌ها">
            <div className="field">
              <label htmlFor="ae-author">نویسنده</label>
              <Input id="ae-author" value={article.author} onChange={set('author')} placeholder="تیم کیاوش" />
            </div>
            <div className="field">
              <label htmlFor="ae-tags">برچسب‌ها (با کاما جدا کنید)</label>
              <Input id="ae-tags" value={article.tags} onChange={set('tags')} placeholder="طلا, مدیریت ریسک" />
              {article.tags.trim() && (
                <div className="ae-tags">
                  {article.tags.split(/[,،]/).map((t) => t.trim()).filter(Boolean).map((t) => <span key={t}>{t}</span>)}
                </div>
              )}
            </div>
          </Section>

          <Section title="سئو و اشتراک‌گذاری">
            <div className="ae-serp" aria-label="پیش‌نمایش در گوگل">
              <small dir="ltr">kiawosch.com › articles › {slug || '…'}</small>
              <strong>{seoTitle}</strong>
              <p>{seoDesc}</p>
            </div>
            <div className="field">
              <div className="ae-label-row">
                <label htmlFor="ae-seo-title">عنوان در نتایج جستجو</label>
                <Count value={article.seoTitle} max={60} />
              </div>
              <Input id="ae-seo-title" value={article.seoTitle || ''} onChange={set('seoTitle')} placeholder={article.title || 'اگر خالی بماند، عنوان مقاله'} />
            </div>
            <div className="field">
              <div className="ae-label-row">
                <label htmlFor="ae-seo-desc">توضیح متا</label>
                <Count value={article.seoDescription} max={160} />
              </div>
              <Textarea
                id="ae-seo-desc"
                style={{ minHeight: 80 }}
                value={article.seoDescription || ''}
                onChange={set('seoDescription')}
                placeholder={article.excerpt || 'اگر خالی بماند، خلاصه مقاله'}
              />
            </div>
            <div className="field">
              <label>تصویر اشتراک‌گذاری (اگر خالی بماند، کاور)</label>
              <ImageField value={article.ogImage} onChange={(url) => setField('ogImage', url)} onError={setError} label="انتخاب تصویر" />
            </div>
          </Section>

          {article.id && (
            <Section title="حذف">
              <button type="button" className="btn btn-danger btn-sm" style={{ width: '100%' }} onClick={remove}>
                <FiTrash2 /> حذف این مقاله
              </button>
            </Section>
          )}
        </aside>
      </div>
    </div>
  )
}
