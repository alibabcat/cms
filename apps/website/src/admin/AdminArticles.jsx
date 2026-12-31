'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { FiPlus, FiEdit2, FiTrash2, FiExternalLink, FiImage, FiUser, FiClock, FiTag, FiFileText } from 'react-icons/fi'
import { api } from '@/lib/api.js'
import { Pager, TableSearch, useTable } from './TableControls.jsx'
import './articles.css'

const fa = (n) => Number(n).toLocaleString('fa-IR')
const faDate = (d) => (d ? new Date(d).toLocaleDateString('fa-IR', { year: 'numeric', month: 'long', day: 'numeric' }) : '')

/** Saved with the old HTML text box: not on the site until it is opened and saved again. */
const isOld = (a) => !a.contentJson && !!a.content

const TABS = [
  { key: 'all', label: 'همه', test: () => true },
  { key: 'live', label: 'منتشر شده', test: (a) => a.published && !isOld(a) },
  { key: 'draft', label: 'پیش‌نویس', test: (a) => !a.published || isOld(a) },
]

function Status({ article }) {
  if (isOld(article)) return <span className="al-pill al-pill-old" title="با ویرایشگر قدیمی نوشته شده؛ تا ذخیره دوباره روی سایت نیست">نیاز به ذخیره</span>
  return article.published
    ? <span className="al-pill al-pill-live">منتشر شده</span>
    : <span className="al-pill al-pill-draft">پیش‌نویس</span>
}

/**
 * /admin/articles: every article, newest first, with tabs by status and a search. A row
 * opens the writing screen at /admin/articles/<id>; «مقاله جدید» opens /admin/articles/new.
 */
export default function AdminArticles() {
  const [articles, setArticles] = useState(null)
  const [error, setError] = useState('')
  const [tab, setTab] = useState('all')

  async function load() {
    setArticles(await api.get('/articles/admin/all'))
  }
  useEffect(() => {
    load().catch((e) => setError(e.message))
  }, [])

  const counts = useMemo(
    () => Object.fromEntries(TABS.map((t) => [t.key, (articles || []).filter(t.test).length])),
    [articles],
  )
  const shown = useMemo(() => (articles ? articles.filter(TABS.find((t) => t.key === tab).test) : null), [articles, tab])
  const table = useTable(shown, {
    text: (a) => [a.title, a.excerpt, a.author, a.tags, a.slug],
    resetKey: tab,
  })

  async function remove(article) {
    if (!confirm(`مقاله «${article.title}» برای همیشه حذف شود؟`)) return
    try {
      await api.del(`/articles/${article.id}`)
      await load()
    } catch (err) {
      setError(err.message)
    }
  }

  return (
    <>
      <div className="al-head">
        <div>
          <h2>مقالات</h2>
          <p>
            {articles ? `${fa(counts.all)} مقاله · ${fa(counts.live)} منتشر شده · ${fa(counts.draft)} پیش‌نویس` : 'در حال بارگذاری…'}
          </p>
        </div>
        <Link href="/admin/articles/new" className="btn btn-gold">
          <FiPlus /> مقاله جدید
        </Link>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      <div className="al-toolbar">
        <div className="al-tabs" role="tablist">
          {TABS.map((t) => (
            <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} className={tab === t.key ? 'is-on' : ''} onClick={() => setTab(t.key)}>
              {t.label} <small>{fa(counts[t.key] || 0)}</small>
            </button>
          ))}
        </div>
        <TableSearch table={table} placeholder="جستجو در عنوان، خلاصه، نویسنده یا برچسب" />
      </div>

      <div className="al-list">
        {table.rows.map((a) => (
          <div key={a.id} className="al-row">
            {a.cover ? <img className="al-thumb" src={a.cover} alt="" /> : <div className="al-thumb"><FiImage /></div>}
            <div className="al-main">
              {/* Its ::after covers the row, so the whole row opens the article. */}
              <Link href={`/admin/articles/${a.id}`} className="al-title">{a.title || 'بدون عنوان'}</Link>
              {a.excerpt && <div className="al-excerpt">{a.excerpt}</div>}
              <div className="al-meta">
                <span><FiUser /> {a.author || '—'}</span>
                <span title={`ساخته شده: ${faDate(a.createdAt)}`}><FiClock /> {faDate(a.updatedAt || a.createdAt)}</span>
                {a.tags && <span><FiTag /> {a.tags}</span>}
              </div>
            </div>
            <Status article={a} />
            <div className="al-actions">
              {a.published && !isOld(a) && (
                <a className="ae-icon-btn" href={`/articles/${a.slug}`} target="_blank" rel="noreferrer" title="مشاهده در سایت" aria-label="مشاهده در سایت">
                  <FiExternalLink />
                </a>
              )}
              <Link className="ae-icon-btn" href={`/admin/articles/${a.id}`} title="ویرایش" aria-label="ویرایش">
                <FiEdit2 />
              </Link>
              <button type="button" className="ae-icon-btn is-danger" title="حذف" aria-label="حذف" onClick={() => remove(a)}>
                <FiTrash2 />
              </button>
            </div>
          </div>
        ))}

        {articles && table.filtered.length === 0 && (
          <div className="al-empty">
            <FiFileText />
            {table.q || tab !== 'all' ? (
              <strong>مقاله‌ای پیدا نشد.</strong>
            ) : (
              <>
                <strong>هنوز مقاله‌ای ننوشته‌اید.</strong>
                <p style={{ marginBottom: 16 }}>اولین مقاله را بنویسید؛ تا وقتی منتشرش نکنید، پیش‌نویس می‌ماند.</p>
                <Link href="/admin/articles/new" className="btn btn-gold btn-sm"><FiPlus /> نوشتن اولین مقاله</Link>
              </>
            )}
          </div>
        )}
        {!articles && !error && <div className="al-empty">در حال بارگذاری…</div>}
      </div>
      <Pager table={table} />
    </>
  )
}
