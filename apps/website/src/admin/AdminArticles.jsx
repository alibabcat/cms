'use client'

import { useEffect, useState } from 'react'
import dynamic from 'next/dynamic'
import { api } from '@/lib/api.js'
import { Pager, TableSearch, useTable } from './TableControls.jsx'
import { FiPlus, FiEdit2, FiTrash2, FiCheck, FiX } from 'react-icons/fi'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'

// The editor touches the DOM on load, so it only renders in the browser.
const ArticleEditor = dynamic(() => import('./editor/ArticleEditor.jsx'), {
  ssr: false,
  loading: () => <div className="muted-sub" style={{ padding: 16 }}>در حال بارگذاری ویرایشگر…</div>,
})

/** A saved editor state (JSON text from the API) as an object, or null. */
function parseState(value) {
  if (!value) return null
  if (typeof value === 'object') return value
  try { return JSON.parse(value) } catch { return null }
}

const empty = {
  title: '',
  slug: '',
  excerpt: '',
  contentJson: null,
  cover: '',
  author: 'تیم کیاوش',
  tags: '',
  published: true,
}

export default function AdminArticles() {
  const [articles, setArticles] = useState(null)
  const [editing, setEditing] = useState(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const table = useTable(articles, { text: (a) => [a.title, a.author, a.tags, a.slug, a.published ? 'منتشر شده' : 'پیش‌نویس'] })

  async function load() {
    setArticles(await api.get('/articles/admin/all'))
  }
  useEffect(() => {
    load().catch((e) => setError(e.message))
  }, [])

  const set = (key) => (e) =>
    setEditing({
      ...editing,
      [key]: e.target.type === 'checkbox' ? e.target.checked : e.target.value,
    })

  async function save(e) {
    e.preventDefault()
    setSaving(true)
    setError('')
    try {
      // Only the article's own fields; the server keeps `content` (plain text) itself.
      const { id, title, slug, excerpt, cover, author, tags, published, contentJson } = editing
      const body = { title, slug, excerpt, cover, author, tags, published, contentJson: parseState(contentJson) }
      if (id) await api.put(`/articles/${id}`, body)
      else await api.post('/articles', body)
      setEditing(null)
      await load()
    } catch (e) {
      setError(e.message)
    } finally {
      setSaving(false)
    }
  }

  async function remove(id) {
    if (!confirm('آیا از حذف این مقاله اطمینان دارید؟')) return
    await api.del(`/articles/${id}`)
    load()
  }

  return (
    <>
      <div className="row-between mb-2">
        <h2 style={{ fontSize: 24, fontWeight: 900 }}>مدیریت مقالات</h2>
        <button className="btn btn-gold btn-sm" onClick={() => setEditing({ ...empty })}>
          <FiPlus /> مقاله جدید
        </button>
      </div>
      {error && <div className="alert alert-error">{error}</div>}

      {editing && (
        <form onSubmit={save} className="card mb-2" style={{ textAlign: 'right' }}>
          <h3 style={{ marginBottom: 18, fontSize: 18 }}>
            {editing.id ? 'ویرایش مقاله' : 'افزودن مقاله جدید'}
          </h3>

          <div className="field">
            <label>عنوان مقاله *</label>
            <Input value={editing.title} onChange={set('title')} placeholder="مثلا: حد ضرر بهینه در معاملات طلا" required />
          </div>

          <div className="field-row">
            <div className="field">
              <label>نویسنده</label>
              <Input value={editing.author} onChange={set('author')} placeholder="تیم کیاوش" />
            </div>
            <div className="field">
              <label>برچسب‌ها (با کاما جدا کنید)</label>
              <Input value={editing.tags} onChange={set('tags')} placeholder="طلا, مدیریت ریسک, روانشناسی" />
            </div>
          </div>

          <div className="field">
            <label>تصویر کاور مقاله</label>
            <Input
              type="file"
              accept="image/*"
              onChange={async (e) => {
                if (e.target.files[0]) {
                  try {
                    const res = await api.upload(e.target.files[0])
                    setEditing({ ...editing, cover: res.url })
                  } catch (e) {
                    setError(e.message)
                  }
                }
              }}
            />
            {editing.cover && (
              <div style={{ marginTop: 10 }}>
                <img src={editing.cover} alt="" style={{ borderRadius: 8, maxHeight: 120, border: '1px solid var(--border)' }} />
              </div>
            )}
          </div>

          <div className="field">
            <label>خلاصه مقاله</label>
            <Textarea style={{ minHeight: 70 }} value={editing.excerpt} onChange={set('excerpt')} placeholder="توضیح کوتاه یک یا دو خطی..." />
          </div>

          <div className="field">
            <label>متن کامل مقاله</label>
            <ArticleEditor
              key={editing.id || 'new'}
              initialJson={parseState(editing.contentJson)}
              onChange={(json) => setEditing((e) => (e ? { ...e, contentJson: json } : e))}
              onError={setError}
            />
          </div>

          <Label htmlFor="article-published" className="row" style={{ gap: 8, fontSize: 14, marginBottom: 20, cursor: 'pointer' }}>
            <Checkbox
              id="article-published"
              checked={editing.published}
              onCheckedChange={(v) => setEditing({ ...editing, published: v === true })}
            />
            منتشر شده
          </Label>

          <div className="row">
            <button className="btn btn-gold" disabled={saving}>
              <FiCheck /> {saving ? 'در حال ذخیره...' : 'ذخیره مقاله'}
            </button>
            <button type="button" className="btn btn-outline" onClick={() => setEditing(null)}>
              <FiX /> انصراف
            </button>
          </div>
        </form>
      )}

      <TableSearch table={table} placeholder="جستجو در عنوان، نویسنده یا برچسب" style={{ marginBottom: 12 }} />

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>کاور</th>
              <th>عنوان</th>
              <th>نویسنده</th>
              <th>برچسب‌ها</th>
              <th>وضعیت</th>
              <th>عملیات</th>
            </tr>
          </thead>
          <tbody>
            {table.rows.map((a) => (
              <tr key={a.id}>
                <td style={{ width: 64 }}>
                  {a.cover ? (
                    <img src={a.cover} alt="" style={{ width: 48, height: 32, borderRadius: 6, objectFit: 'cover' }} />
                  ) : (
                    <div style={{ width: 48, height: 32, borderRadius: 6, background: 'var(--bg-2)', display: 'grid', placeItems: 'center', fontSize: 11, color: 'var(--muted)' }}>—</div>
                  )}
                </td>
                <td><strong>{a.title}</strong></td>
                <td>{a.author}</td>
                <td style={{ color: 'var(--muted)', fontSize: 12.5 }}>{a.tags || '—'}</td>
                <td>
                  {a.published ? (
                    <span className="badge">منتشر شده</span>
                  ) : (
                    <span className="badge badge-gold">پیش‌نویس</span>
                  )}
                </td>
                <td>
                  <div className="row">
                    <button className="btn btn-outline btn-sm" onClick={() => setEditing(a)}>
                      <FiEdit2 /> ویرایش
                    </button>
                    <button className="btn btn-danger btn-sm" onClick={() => remove(a.id)}>
                      <FiTrash2 /> حذف
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {articles && table.filtered.length === 0 && (
              <tr><td colSpan={6} style={{ textAlign: 'center', color: 'var(--muted)', padding: 30 }}>{table.q ? 'مقاله‌ای با این جستجو نیست.' : 'هنوز مقاله‌ای نوشته نشده است.'}</td></tr>
            )}
          </tbody>
        </table>
        <Pager table={table} />
      </div>
    </>
  )
}
